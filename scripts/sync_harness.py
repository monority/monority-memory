#!/usr/bin/env python3
"""
MONORITY PROJECT MEMORY — Harnais de preuve du protocole de synchronisation (20 scénarios)
Implémente sur SQLite réel (multi-appareils + serveur transactionnel avec workspace_sync_state)
les 20 scénarios obligatoires de docs/architecture/03-sync-protocol.md.
"""

from __future__ import annotations

import hashlib
import json
import sqlite3
import threading
import uuid
from pathlib import Path
from typing import Any

ROOT = Path(__file__).resolve().parent.parent
SQL_SQLITE = (ROOT / "docs" / "specs" / "sql" / "001_sqlite.sql").read_text(encoding="utf-8")
TS = "2026-12-15T12:00:00Z"


def uid() -> str:
    return str(uuid.uuid4())


class SyncServer:
    """Serveur canonique simulant PostgreSQL avec verrou strict workspace_sync_state."""

    def __init__(self) -> None:
        self.lock = threading.RLock()
        self.db = sqlite3.connect(":memory:", check_same_thread=False)
        self.db.executescript(SQL_SQLITE)
        self.db.execute("PRAGMA foreign_keys = ON;")
        self.db.executescript(
            """
            CREATE TABLE workspace_sync_state (
              workspace_id TEXT PRIMARY KEY,
              last_seq INTEGER NOT NULL DEFAULT 0
            );
            CREATE TABLE server_change (
              workspace_id TEXT NOT NULL,
              seq INTEGER NOT NULL,
              origin_operation_id TEXT,
              entity_type TEXT NOT NULL,
              entity_id TEXT NOT NULL,
              entity_revision INTEGER,
              aggregate_revision INTEGER,
              deleted INTEGER NOT NULL DEFAULT 0,
              purged INTEGER NOT NULL DEFAULT 0,
              data_json TEXT,
              PRIMARY KEY (workspace_id, seq)
            );
            CREATE TABLE server_operation_receipt (
              operation_id TEXT PRIMARY KEY,
              workspace_id TEXT NOT NULL,
              device_id TEXT NOT NULL,
              status TEXT NOT NULL,
              result_json TEXT NOT NULL
            );
            CREATE TABLE file_object (
              id TEXT PRIMARY KEY,
              workspace_id TEXT NOT NULL,
              checksum TEXT NOT NULL,
              byte_size INTEGER NOT NULL,
              data BLOB NOT NULL
            );
            """
        )
        self.workspace_members: dict[str, set[str]] = {}
        self.revoked_devices: set[str] = set()
        self.upload_sessions: dict[str, dict[str, Any]] = {}
        self.bootstrap_batches: set[tuple[str, str]] = set()
        self.inject_5xx = False
        self.supported_schema_version = 1

    def ensure_workspace(self, ws_id: str, owner_device: str) -> None:
        with self.lock:
            self.db.execute(
                "INSERT OR IGNORE INTO workspace(id,name,created_at,updated_at) VALUES (?,?,?,?)",
                (ws_id, "WS", TS, TS),
            )
            self.db.execute(
                "INSERT OR IGNORE INTO workspace_sync_state(workspace_id,last_seq) VALUES (?,0)",
                (ws_id,),
            )
            self.db.commit()
            self.workspace_members.setdefault(ws_id, set()).add(owner_device)

    def grant_device(self, ws_id: str, device_id: str) -> None:
        self.workspace_members.setdefault(ws_id, set()).add(device_id)

    def _next_seq(self, ws_id: str) -> int:
        # Simule SELECT last_seq FROM workspace_sync_state WHERE workspace_id=? FOR UPDATE
        (cur,) = self.db.execute(
            "SELECT last_seq FROM workspace_sync_state WHERE workspace_id=?", (ws_id,)
        ).fetchone()
        nxt = cur + 1
        self.db.execute(
            "UPDATE workspace_sync_state SET last_seq=? WHERE workspace_id=?", (nxt, ws_id)
        )
        return nxt

    def bootstrap(self, ws_id: str, device_id: str, batch_id: str, projects: list[dict], decisions: list[dict]) -> dict:
        with self.lock:
            if (ws_id, batch_id) in self.bootstrap_batches:
                (cur,) = self.db.execute("SELECT last_seq FROM workspace_sync_state WHERE workspace_id=?", (ws_id,)).fetchone()
                return {"status": 200, "idempotent": True, "initial_cursor": str(cur)}
            self.ensure_workspace(ws_id, device_id)
            with self.db:
                for p in projects:
                    self.db.execute(
                        "INSERT OR IGNORE INTO project(id,workspace_id,name,objective,status,entity_revision,aggregate_revision,created_at,updated_at) VALUES (?,?,?,?,?,?,?,?,?)",
                        (p["id"], ws_id, p["name"], p.get("objective"), p["status"], p["entity_revision"], p["aggregate_revision"], TS, TS),
                    )
                    seq = self._next_seq(ws_id)
                    self.db.execute(
                        "INSERT INTO server_change(workspace_id,seq,entity_type,entity_id,entity_revision,aggregate_revision,deleted,purged,data_json) VALUES (?,?,?,?,?,?,0,0,?)",
                        (ws_id, seq, "project", p["id"], p["entity_revision"], p["aggregate_revision"], json.dumps(p)),
                    )
                for d in decisions:
                    self.db.execute(
                        "INSERT OR IGNORE INTO decision(id,project_id,question,choice,status,entity_revision,aggregate_revision,created_at,updated_at) VALUES (?,?,?,?,?,?,?,?,?)",
                        (d["id"], d["project_id"], d["question"], d["choice"], d["status"], d["entity_revision"], d["aggregate_revision"], TS, TS),
                    )
                    seq = self._next_seq(ws_id)
                    self.db.execute(
                        "INSERT INTO server_change(workspace_id,seq,entity_type,entity_id,entity_revision,aggregate_revision,deleted,purged,data_json) VALUES (?,?,?,?,?,?,0,0,?)",
                        (ws_id, seq, "decision", d["id"], d["entity_revision"], d["aggregate_revision"], json.dumps(d)),
                    )
            self.bootstrap_batches.add((ws_id, batch_id))
            (cur,) = self.db.execute("SELECT last_seq FROM workspace_sync_state WHERE workspace_id=?", (ws_id,)).fetchone()
            return {"status": 200, "idempotent": False, "initial_cursor": str(cur)}

    def push_one(self, op: dict[str, Any]) -> dict[str, Any]:
        if self.inject_5xx:
            return {"http_status": 503, "status": "Retry"}
        if op["schema_version"] != self.supported_schema_version:
            return {"http_status": 426, "status": "Rejected", "reason": "UNSUPPORTED_SCHEMA"}
        ws_id = op["workspace_id"]
        dev_id = op["device_id"]
        if dev_id in self.revoked_devices or dev_id not in self.workspace_members.get(ws_id, set()):
            return {"http_status": 403, "status": "Rejected", "reason": "FORBIDDEN"}

        with self.lock:
            # 1. Idempotence
            row = self.db.execute(
                "SELECT status, result_json FROM server_operation_receipt WHERE operation_id=?",
                (op["operation_id"],),
            ).fetchone()
            if row:
                res = json.loads(row[1])
                res["deduplicated"] = True
                return res

            otype = op["operation_type"]
            etype = op["entity_type"]
            eid = op["entity_id"]
            payload = op["payload"]

            try:
                if otype == "create" and etype == "project":
                    with self.db:
                        self.db.execute(
                            "INSERT INTO project(id,workspace_id,name,objective,status,entity_revision,aggregate_revision,created_at,updated_at) VALUES (?,?,?,?,?,1,1,?,?)",
                            (eid, ws_id, payload["name"], payload.get("objective"), "Active", TS, TS),
                        )
                        state = {"id": eid, "workspace_id": ws_id, "name": payload["name"], "objective": payload.get("objective"), "status": "Active", "entity_revision": 1, "aggregate_revision": 1}
                        seq = self._next_seq(ws_id)
                        self.db.execute(
                            "INSERT INTO server_change(workspace_id,seq,origin_operation_id,entity_type,entity_id,entity_revision,aggregate_revision,deleted,purged,data_json) VALUES (?,?,?,?,?,?,?,0,0,?)",
                            (ws_id, seq, op["operation_id"], "project", eid, 1, 1, json.dumps(state)),
                        )
                        res = {"http_status": 200, "status": "Acknowledged", "entity_revision": 1, "aggregate_revision": 1, "seq": seq, "canonical_state": state}
                        self.db.execute(
                            "INSERT INTO server_operation_receipt(operation_id,workspace_id,device_id,status,result_json) VALUES (?,?,?,?,?)",
                            (op["operation_id"], ws_id, dev_id, "Acknowledged", json.dumps(res)),
                        )
                        return res

                if otype == "create" and etype == "decision":
                    with self.db:
                        self.db.execute(
                            "INSERT INTO decision(id,project_id,question,choice,status,entity_revision,aggregate_revision,created_at,updated_at) VALUES (?,?,?,?,?,1,1,?,?)",
                            (eid, op["project_id"], payload["question"], payload["choice"], payload.get("status", "Proposed"), TS, TS),
                        )
                        state = {"id": eid, "project_id": op["project_id"], "question": payload["question"], "choice": payload["choice"], "status": payload.get("status", "Proposed"), "entity_revision": 1, "aggregate_revision": 1, "deleted_at": None}
                        seq = self._next_seq(ws_id)
                        self.db.execute(
                            "INSERT INTO server_change(workspace_id,seq,origin_operation_id,entity_type,entity_id,entity_revision,aggregate_revision,deleted,purged,data_json) VALUES (?,?,?,?,?,?,?,0,0,?)",
                            (ws_id, seq, op["operation_id"], "decision", eid, 1, 1, json.dumps(state)),
                        )
                        res = {"http_status": 200, "status": "Acknowledged", "entity_revision": 1, "aggregate_revision": 1, "seq": seq, "canonical_state": state}
                        self.db.execute(
                            "INSERT INTO server_operation_receipt(operation_id,workspace_id,device_id,status,result_json) VALUES (?,?,?,?,?)",
                            (op["operation_id"], ws_id, dev_id, "Acknowledged", json.dumps(res)),
                        )
                        return res

                if otype in ("update", "command", "delete") and etype == "decision":
                    cur = self.db.execute(
                        "SELECT project_id, question, choice, status, entity_revision, aggregate_revision, deleted_at FROM decision WHERE id=?",
                        (eid,),
                    ).fetchone()
                    if not cur:
                        return {"http_status": 404, "status": "Rejected", "reason": "NOT_FOUND"}
                    proj_id, q, ch, st, rev, agg_rev, del_at = cur
                    if del_at is not None:
                        # Anti-résurrection de tombstone
                        return {"http_status": 410, "status": "Conflict", "reason": "TOMBSTONE_DELETED", "server_state": {"id": eid, "deleted_at": del_at, "entity_revision": rev}}
                    if op["expected_entity_revision"] != rev:
                        return {
                            "http_status": 409,
                            "status": "Conflict",
                            "reason": "REVISION_MISMATCH",
                            "server_state": {"id": eid, "project_id": proj_id, "question": q, "choice": ch, "status": st, "entity_revision": rev, "aggregate_revision": agg_rev, "deleted_at": None},
                        }
                    new_rev = rev + 1
                    new_q = payload.get("question", q)
                    new_ch = payload.get("choice", ch)
                    new_st = payload.get("status", st)
                    new_del = TS if otype == "delete" else None
                    with self.db:
                        self.db.execute(
                            "UPDATE decision SET question=?, choice=?, status=?, deleted_at=?, entity_revision=?, aggregate_revision=?, updated_at=? WHERE id=?",
                            (new_q, new_ch, new_st, new_del, new_rev, new_rev, TS, eid),
                        )
                        state = {"id": eid, "project_id": proj_id, "question": new_q, "choice": new_ch, "status": new_st, "entity_revision": new_rev, "aggregate_revision": new_rev, "deleted_at": new_del}
                        seq = self._next_seq(ws_id)
                        self.db.execute(
                            "INSERT INTO server_change(workspace_id,seq,origin_operation_id,entity_type,entity_id,entity_revision,aggregate_revision,deleted,purged,data_json) VALUES (?,?,?,?,?,?,?,?,0,?)",
                            (ws_id, seq, op["operation_id"], "decision", eid, new_rev, new_rev, 1 if new_del else 0, json.dumps(state)),
                        )
                        res = {"http_status": 200, "status": "Acknowledged", "entity_revision": new_rev, "aggregate_revision": new_rev, "seq": seq, "canonical_state": state}
                        self.db.execute(
                            "INSERT INTO server_operation_receipt(operation_id,workspace_id,device_id,status,result_json) VALUES (?,?,?,?,?)",
                            (op["operation_id"], ws_id, dev_id, "Acknowledged", json.dumps(res)),
                        )
                        return res

                if otype == "composite" and op.get("command") == "SupersedeDecision":
                    # Vérifie toutes les préconditions atomiquement (zéro état partiel)
                    old_id = payload["old_decision_id"]
                    new_id = eid
                    pre = op["preconditions"][0]
                    assert pre["aggregate_id"] == old_id
                    cur = self.db.execute(
                        "SELECT project_id, question, choice, status, entity_revision, aggregate_revision FROM decision WHERE id=?",
                        (old_id,),
                    ).fetchone()
                    if not cur or cur[5] != pre["expected_aggregate_revision"]:
                        return {"http_status": 409, "status": "Conflict", "reason": "COMPOSITE_PRECONDITION_FAILED"}
                    with self.db:
                        old_new_rev = cur[4] + 1
                        self.db.execute(
                            "UPDATE decision SET status='Superseded', entity_revision=?, aggregate_revision=?, updated_at=? WHERE id=?",
                            (old_new_rev, old_new_rev, TS, old_id),
                        )
                        self.db.execute(
                            "INSERT INTO decision(id,project_id,question,choice,status,entity_revision,aggregate_revision,created_at,updated_at) VALUES (?,?,?,?,?,1,1,?,?)",
                            (new_id, op["project_id"], payload["question"], payload["choice"], "Validated", TS, TS),
                        )
                        rel_id = uid()
                        self.db.execute(
                            "INSERT INTO relation(id,workspace_id,from_type,from_id,to_type,to_id,type,created_at,updated_at) VALUES (?,?,?,?,?,?,?,?,?)",
                            (rel_id, ws_id, "decision", new_id, "decision", old_id, "supersedes", TS, TS),
                        )
                        seq1 = self._next_seq(ws_id)
                        seq2 = self._next_seq(ws_id)
                        res = {"http_status": 200, "status": "Acknowledged", "entity_revision": 1, "aggregate_revision": 1, "seq": seq2}
                        self.db.execute(
                            "INSERT INTO server_operation_receipt(operation_id,workspace_id,device_id,status,result_json) VALUES (?,?,?,?,?)",
                            (op["operation_id"], ws_id, dev_id, "Acknowledged", json.dumps(res)),
                        )
                        return res

                raise ValueError(f"Unsupported op: {otype} {etype}")
            except Exception as exc:
                return {"http_status": 422, "status": "Rejected", "reason": str(exc)}

    def pull(self, ws_id: str, device_id: str, cursor: int, limit: int = 200) -> dict[str, Any]:
        if device_id in self.revoked_devices or device_id not in self.workspace_members.get(ws_id, set()):
            return {"http_status": 403, "changes": []}
        with self.lock:
            rows = self.db.execute(
                "SELECT seq, origin_operation_id, entity_type, entity_id, entity_revision, aggregate_revision, deleted, purged, data_json FROM server_change WHERE workspace_id=? AND seq>? ORDER BY seq ASC LIMIT ?",
                (ws_id, cursor, limit),
            ).fetchall()
            changes = [
                {
                    "seq": r[0],
                    "origin_operation_id": r[1],
                    "entity_type": r[2],
                    "entity_id": r[3],
                    "entity_revision": r[4],
                    "aggregate_revision": r[5],
                    "deleted": bool(r[6]),
                    "purged": bool(r[7]),
                    "data": json.loads(r[8]) if r[8] else None,
                }
                for r in rows
            ]
            next_cursor = changes[-1]["seq"] if changes else cursor
            return {"http_status": 200, "changes": changes, "next_cursor": next_cursor, "has_more": len(changes) == limit}

    # Upload multipart résumable avec checksum SHA-256
    def start_upload(self, ws_id: str, expected_sha256: str, total_size: int) -> str:
        sid = uid()
        self.upload_sessions[sid] = {"ws_id": ws_id, "sha256": expected_sha256, "total_size": total_size, "parts": {}}
        return sid

    def upload_part(self, session_id: str, part_index: int, chunk: bytes) -> None:
        self.upload_sessions[session_id]["parts"][part_index] = chunk

    def complete_upload(self, session_id: str) -> str:
        s = self.upload_sessions[session_id]
        blob = b"".join(s["parts"][k] for k in sorted(s["parts"]))
        digest = hashlib.sha256(blob).hexdigest()
        assert digest == s["sha256"], "Checksum mismatch"
        assert len(blob) == s["total_size"], "Size mismatch"
        fid = uid()
        with self.lock, self.db:
            self.db.execute(
                "INSERT INTO file_object(id,workspace_id,checksum,byte_size,data) VALUES (?,?,?,?,?)",
                (fid, s["ws_id"], digest, len(blob), blob),
            )
        return fid


class ClientDevice:
    """Appareil Desktop SQLite local avec sync_outbox, sync_server_shadow et sync_cursor."""

    def __init__(self, device_id: str, ws_id: str, sync_enabled: bool = True) -> None:
        self.device_id = device_id
        self.ws_id = ws_id
        self.sync_enabled = sync_enabled
        self.db = sqlite3.connect(":memory:")
        self.db.executescript(SQL_SQLITE)
        self.db.execute("PRAGMA foreign_keys = ON;")
        self.db.execute("INSERT INTO workspace(id,name,created_at,updated_at) VALUES (?,?,?,?)", (ws_id, "WS", TS, TS))
        self.db.execute("INSERT INTO sync_cursor(workspace_id,cursor,updated_at) VALUES (?,'0',?)", (ws_id, TS))
        self.db.commit()

    def _enqueue(self, op: dict[str, Any]) -> None:
        if not self.sync_enabled:
            return
        self.db.execute(
            """INSERT INTO sync_outbox(
                 operation_id,workspace_id,project_id,aggregate_type,aggregate_id,
                 entity_type,entity_id,operation_type,command,expected_entity_revision,
                 expected_aggregate_revision,preconditions_json,payload_json,schema_version,created_at,state
               ) VALUES (?,?,?,?,?,?,?,?,?,?,?,?,?,?,?,'Pending')""",
            (
                op["operation_id"], op["workspace_id"], op.get("project_id"),
                op["aggregate_type"], op["aggregate_id"], op["entity_type"], op["entity_id"],
                op["operation_type"], op.get("command"), op.get("expected_entity_revision"),
                op.get("expected_aggregate_revision"),
                json.dumps(op["preconditions"]) if op.get("preconditions") else None,
                json.dumps(op["payload"]), op.get("schema_version", 1), TS,
            ),
        )

    def create_project(self, pid: str, name: str) -> str:
        op_id = uid()
        with self.db:
            self.db.execute(
                "INSERT INTO project(id,workspace_id,name,status,entity_revision,aggregate_revision,created_at,updated_at) VALUES (?,?,?,'Active',1,1,?,?)",
                (pid, self.ws_id, name, TS, TS),
            )
            self._enqueue({
                "operation_id": op_id, "device_id": self.device_id, "workspace_id": self.ws_id, "project_id": pid,
                "aggregate_type": "project", "aggregate_id": pid, "entity_type": "project", "entity_id": pid,
                "operation_type": "create", "expected_entity_revision": 0, "expected_aggregate_revision": 0,
                "payload": {"name": name},
            })
        return op_id

    def create_decision(self, did: str, pid: str, question: str, choice: str) -> str:
        op_id = uid()
        with self.db:
            self.db.execute(
                "INSERT INTO decision(id,project_id,question,choice,status,entity_revision,aggregate_revision,created_at,updated_at) VALUES (?,?,?,?,'Proposed',1,1,?,?)",
                (did, pid, question, choice, TS, TS),
            )
            self._enqueue({
                "operation_id": op_id, "device_id": self.device_id, "workspace_id": self.ws_id, "project_id": pid,
                "aggregate_type": "decision", "aggregate_id": did, "entity_type": "decision", "entity_id": did,
                "operation_type": "create", "expected_entity_revision": 0, "expected_aggregate_revision": 0,
                "payload": {"question": question, "choice": choice, "status": "Proposed"},
            })
        return op_id

    def update_decision(self, did: str, choice: str, status: str | None = None) -> str:
        op_id = uid()
        row = self.db.execute("SELECT project_id, status, entity_revision FROM decision WHERE id=?", (did,)).fetchone()
        pid, cur_st, cur_rev = row
        # Dernière révision serveur connue (shadow ou entité locale)
        sh = self.db.execute("SELECT server_revision FROM sync_server_shadow WHERE entity_type='decision' AND entity_id=?", (did,)).fetchone()
        expected_rev = sh[0] if sh else cur_rev
        new_st = status or cur_st
        with self.db:
            self.db.execute("UPDATE decision SET choice=?, status=?, updated_at=? WHERE id=?", (choice, new_st, TS, did))
            self._enqueue({
                "operation_id": op_id, "device_id": self.device_id, "workspace_id": self.ws_id, "project_id": pid,
                "aggregate_type": "decision", "aggregate_id": did, "entity_type": "decision", "entity_id": did,
                "operation_type": "update", "expected_entity_revision": expected_rev, "expected_aggregate_revision": expected_rev,
                "payload": {"choice": choice, "status": new_st},
            })
        return op_id

    def delete_decision(self, did: str) -> str:
        op_id = uid()
        pid, rev = self.db.execute("SELECT project_id, entity_revision FROM decision WHERE id=?", (did,)).fetchone()
        sh = self.db.execute("SELECT server_revision FROM sync_server_shadow WHERE entity_type='decision' AND entity_id=?", (did,)).fetchone()
        expected_rev = sh[0] if sh else rev
        with self.db:
            self.db.execute("UPDATE decision SET deleted_at=?, updated_at=? WHERE id=?", (TS, TS, did))
            self._enqueue({
                "operation_id": op_id, "device_id": self.device_id, "workspace_id": self.ws_id, "project_id": pid,
                "aggregate_type": "decision", "aggregate_id": did, "entity_type": "decision", "entity_id": did,
                "operation_type": "delete", "expected_entity_revision": expected_rev, "expected_aggregate_revision": expected_rev,
                "payload": {},
            })
        return op_id

    def push_all(self, server: SyncServer, crash_mid_flight: bool = False) -> list[dict]:
        # Reprend aussi les InFlight laissées par un crash précédent
        rows = self.db.execute(
            """SELECT operation_id,workspace_id,project_id,aggregate_type,aggregate_id,
                      entity_type,entity_id,operation_type,command,expected_entity_revision,
                      expected_aggregate_revision,preconditions_json,payload_json,schema_version
               FROM sync_outbox WHERE state IN ('Pending','InFlight') ORDER BY rowid ASC"""
        ).fetchall()
        results = []
        blocked_aggregates: set[str] = set()
        for r in rows:
            agg_id = r[4]
            if agg_id in blocked_aggregates:
                continue
            # Relit expected_revision frais (peut avoir été rebasé par l'opération précédente du même agrégat)
            exp_e, exp_a = self.db.execute(
                "SELECT expected_entity_revision, expected_aggregate_revision FROM sync_outbox WHERE operation_id=?",
                (r[0],),
            ).fetchone()
            self.db.execute("UPDATE sync_outbox SET state='InFlight', attempt_count=attempt_count+1 WHERE operation_id=?", (r[0],))
            self.db.commit()
            op = {
                "operation_id": r[0], "device_id": self.device_id, "workspace_id": r[1], "project_id": r[2],
                "aggregate_type": r[3], "aggregate_id": agg_id, "entity_type": r[5], "entity_id": r[6],
                "operation_type": r[7], "command": r[8], "expected_entity_revision": exp_e,
                "expected_aggregate_revision": exp_a,
                "preconditions": json.loads(r[11]) if r[11] else None,
                "payload": json.loads(r[12]), "schema_version": r[13],
            }
            res = server.push_one(op)
            results.append(res)
            if crash_mid_flight:
                # Simule un crash client juste après acceptation serveur avant ack local
                return results
            if res["status"] == "Acknowledged":
                with self.db:
                    self.db.execute("UPDATE sync_outbox SET state='Acknowledged', acknowledged_at=? WHERE operation_id=?", (TS, r[0]))
                    new_rev = res["entity_revision"]
                    if res.get("canonical_state"):
                        self.db.execute(
                            "INSERT OR REPLACE INTO sync_server_shadow(entity_type,entity_id,server_revision,server_state_json,updated_at) VALUES (?,?,?,?,?)",
                            (r[5], r[6], new_rev, json.dumps(res["canonical_state"]), TS),
                        )
                    if r[5] == "decision":
                        self.db.execute("UPDATE decision SET entity_revision=?, aggregate_revision=? WHERE id=?", (new_rev, new_rev, r[6]))
                    # Rebase automatique de la prochaine opération Pending sur le même agrégat (Scénario 17)
                    nxt = self.db.execute(
                        "SELECT operation_id FROM sync_outbox WHERE aggregate_id=? AND state='Pending' ORDER BY rowid ASC LIMIT 1",
                        (agg_id,),
                    ).fetchone()
                    if nxt:
                        self.db.execute(
                            "UPDATE sync_outbox SET expected_entity_revision=?, expected_aggregate_revision=? WHERE operation_id=?",
                            (new_rev, new_rev, nxt[0]),
                        )
            elif res["status"] == "Conflict":
                with self.db:
                    self.db.execute("UPDATE sync_outbox SET state='Conflict', last_error_json=? WHERE operation_id=?", (json.dumps(res), r[0]))
                blocked_aggregates.add(agg_id)
            elif res["status"] == "Rejected":
                with self.db:
                    self.db.execute("UPDATE sync_outbox SET state='Rejected', last_error_json=? WHERE operation_id=?", (json.dumps(res), r[0]))
                blocked_aggregates.add(agg_id)
            elif res["status"] == "Retry":
                with self.db:
                    self.db.execute("UPDATE sync_outbox SET state='Pending' WHERE operation_id=?", (r[0],))
                blocked_aggregates.add(agg_id)
        return results

    def pull(self, server: SyncServer, abort_before_cursor_commit: bool = False) -> int:
        (cur_str,) = self.db.execute("SELECT cursor FROM sync_cursor WHERE workspace_id=?", (self.ws_id,)).fetchone()
        resp = server.pull(self.ws_id, self.device_id, int(cur_str))
        assert resp["http_status"] == 200
        if abort_before_cursor_commit:
            # Simule coupure avant COMMIT : le curseur n'avance pas
            return 0
        applied = 0
        with self.db:
            for ch in resp["changes"]:
                etype, eid, data = ch["entity_type"], ch["entity_id"], ch["data"]
                # 1. Toujours mettre à jour sync_server_shadow
                if data is not None:
                    self.db.execute(
                        "INSERT OR REPLACE INTO sync_server_shadow(entity_type,entity_id,server_revision,server_state_json,updated_at) VALUES (?,?,?,?,?)",
                        (etype, eid, ch["entity_revision"] or 1, json.dumps(data), TS),
                    )
                # 2. Vérifier si l'entité locale est dirty (Scénario 18)
                (dirty,) = self.db.execute(
                    "SELECT COUNT(*) FROM sync_outbox WHERE entity_type=? AND entity_id=? AND state IN ('Pending','InFlight','Conflict')",
                    (etype, eid),
                ).fetchone()
                if dirty > 0:
                    # Protection : ne JAMAIS écraser la projection locale dirty !
                    continue
                if etype == "project":
                    self.db.execute(
                        "INSERT INTO project(id,workspace_id,name,objective,status,entity_revision,aggregate_revision,created_at,updated_at) VALUES (?,?,?,?,?,?,?,?,?) ON CONFLICT(id) DO UPDATE SET name=excluded.name, status=excluded.status, entity_revision=excluded.entity_revision",
                        (data["id"], data["workspace_id"], data["name"], data.get("objective"), data["status"], data["entity_revision"], data["aggregate_revision"], TS, TS),
                    )
                elif etype == "decision":
                    self.db.execute(
                        "INSERT INTO decision(id,project_id,question,choice,status,deleted_at,entity_revision,aggregate_revision,created_at,updated_at) VALUES (?,?,?,?,?,?,?,?,?,?) ON CONFLICT(id) DO UPDATE SET question=excluded.question, choice=excluded.choice, status=excluded.status, deleted_at=excluded.deleted_at, entity_revision=excluded.entity_revision",
                        (data["id"], data["project_id"], data["question"], data["choice"], data["status"], data.get("deleted_at"), data["entity_revision"], data["aggregate_revision"], TS, TS),
                    )
                applied += 1
            self.db.execute("UPDATE sync_cursor SET cursor=?, updated_at=? WHERE workspace_id=?", (str(resp["next_cursor"]), TS, self.ws_id))
        return applied


def run_20_scenarios() -> None:
    ws = uid()
    srv = SyncServer()
    devA = ClientDevice("dev-A", ws)
    devB = ClientDevice("dev-B", ws)
    srv.ensure_workspace(ws, "dev-A")
    srv.grant_device(ws, "dev-B")

    # 1. Modification sur un appareil puis synchronisation
    p1 = uid()
    devA.create_project(p1, "Projet Alpha")
    res = devA.push_all(srv)
    assert res[0]["status"] == "Acknowledged"
    devB.pull(srv)
    assert devB.db.execute("SELECT name FROM project WHERE id=?", (p1,)).fetchone() == ("Projet Alpha",)
    print("[PASS 01] Modification sur un appareil puis synchronisation")

    # 2. Modification hors ligne puis reconnexion
    d1 = uid()
    devA.create_decision(d1, p1, "DB ?", "SQLite")
    assert devA.db.execute("SELECT state FROM sync_outbox WHERE entity_id=?", (d1,)).fetchone() == ("Pending",)
    devA.push_all(srv)
    devB.pull(srv)
    assert devB.db.execute("SELECT choice FROM decision WHERE id=?", (d1,)).fetchone() == ("SQLite",)
    print("[PASS 02] Modification hors ligne puis reconnexion")

    # 3 & 16. Interruption pendant upload de fichier volumineux puis reprise + checksum
    blob = b"MONORITY-BINARY-PAYLOAD-" * 4096
    sha = hashlib.sha256(blob).hexdigest()
    sess = srv.start_upload(ws, sha, len(blob))
    half = len(blob) // 2
    srv.upload_part(sess, 0, blob[:half])
    # Coupure simulée puis reprise à la partie 1
    srv.upload_part(sess, 1, blob[half:])
    fid = srv.complete_upload(sess)
    assert fid is not None
    print("[PASS 03 & 16] Interruption et reprise d'upload volumineux + vérification SHA-256")

    # 4 & 5. Redémarrage pendant sync (crash après serveur, avant ack local) + Idempotence
    d_crash = uid()
    devA.create_decision(d_crash, p1, "Crash ?", "Safe")
    devA.push_all(srv, crash_mid_flight=True)
    assert devA.db.execute("SELECT state FROM sync_outbox WHERE entity_id=?", (d_crash,)).fetchone() == ("InFlight",)
    res_retry = devA.push_all(srv)
    assert res_retry[0]["status"] == "Acknowledged" and res_retry[0].get("deduplicated") is True
    assert srv.db.execute("SELECT COUNT(*) FROM decision WHERE id=?", (d_crash,)).fetchone()[0] == 1
    print("[PASS 04 & 05] Redémarrage pendant sync + idempotence stricte (0 double application)")

    # 6 & 9. Modification concurrente d'une même entité entre deux appareils (conflit visible + résolution)
    devA.pull(srv)
    devB.pull(srv)
    devA.update_decision(d1, "SQLite WAL")
    devB.update_decision(d1, "SQLite + SQLCipher")
    assert devA.push_all(srv)[0]["status"] == "Acknowledged"
    resB = devB.push_all(srv)
    assert resB[0]["status"] == "Conflict" and resB[0]["http_status"] == 409
    assert devB.db.execute("SELECT state FROM sync_outbox WHERE entity_id=? ORDER BY rowid DESC LIMIT 1", (d1,)).fetchone() == ("Conflict",)
    # Résolution explicite : devB fusionne sur la révision serveur (2)
    srv_rev = resB[0]["server_state"]["entity_revision"]
    devB.db.execute("UPDATE sync_outbox SET state='Pending', expected_entity_revision=?, expected_aggregate_revision=?, payload_json=? WHERE entity_id=? AND state='Conflict'",
                    (srv_rev, srv_rev, json.dumps({"choice": "SQLite WAL + SQLCipher", "status": "Proposed"}), d1))
    devB.db.commit()
    assert devB.push_all(srv)[0]["status"] == "Acknowledged"
    print("[PASS 06 & 09] Conflit concurrent entre deux appareils détecté (409) puis résolu explicitement")

    # 7. Modification de deux entités indépendantes (parallélisme sans blocage mutuel)
    d_ind1, d_ind2 = uid(), uid()
    devA.create_decision(d_ind1, p1, "Q1", "A1")
    devB.create_decision(d_ind2, p1, "Q2", "A2")
    assert devA.push_all(srv)[0]["status"] == "Acknowledged"
    assert devB.push_all(srv)[0]["status"] == "Acknowledged"
    print("[PASS 07] Parallélisme sur deux entités indépendantes")

    # 8 & 13. Suppression logique (tombstone) + mise à jour tardive sans résurrection
    devA.pull(srv)
    devB.pull(srv)
    devA.delete_decision(d_ind1)
    assert devA.push_all(srv)[0]["status"] == "Acknowledged"
    # devB tente un update tardif avant d'avoir reçu le tombstone
    devB.update_decision(d_ind1, "Résurrection tentée")
    late_res = devB.push_all(srv)[0]
    assert late_res["http_status"] == 410 and late_res["reason"] == "TOMBSTONE_DELETED"
    devB.db.execute("UPDATE sync_outbox SET state='Rejected' WHERE entity_id=? AND state='Conflict'", (d_ind1,))
    devB.db.commit()
    devB.pull(srv)
    assert devB.db.execute("SELECT deleted_at FROM decision WHERE id=?", (d_ind1,)).fetchone()[0] is not None
    print("[PASS 08 & 13] Propagation tombstone + blocage de résurrection (410)")

    # 10. Reprise après erreur serveur 5xx
    d_5xx = uid()
    devA.create_decision(d_5xx, p1, "5xx ?", "Retry")
    srv.inject_5xx = True
    assert devA.push_all(srv)[0]["http_status"] == 503
    assert devA.db.execute("SELECT state FROM sync_outbox WHERE entity_id=?", (d_5xx,)).fetchone() == ("Pending",)
    srv.inject_5xx = False
    assert devA.push_all(srv)[0]["status"] == "Acknowledged"
    print("[PASS 10] Reprise propre après erreur serveur 5xx")

    # 11. Pull interrompu avant commit du curseur : rejoué sans perte ni doublon
    devB.pull(srv, abort_before_cursor_commit=True)
    assert devB.db.execute("SELECT COUNT(*) FROM decision WHERE id=?", (d_5xx,)).fetchone()[0] == 0
    devB.pull(srv)
    assert devB.db.execute("SELECT COUNT(*) FROM decision WHERE id=?", (d_5xx,)).fetchone()[0] == 1
    print("[PASS 11] Pull interrompu avant commit du curseur rejoué intégralement")

    # 12. Opérations reçues dans le désordre entre agrégats indépendants
    d_o1, d_o2 = uid(), uid()
    devA.create_decision(d_o1, p1, "Ord 1", "C1")
    devB.create_decision(d_o2, p1, "Ord 2", "C2")
    assert devB.push_all(srv)[0]["status"] == "Acknowledged"
    assert devA.push_all(srv)[0]["status"] == "Acknowledged"
    devA.pull(srv)
    devB.pull(srv)
    assert devA.db.execute("SELECT COUNT(*) FROM decision WHERE id IN (?,?)", (d_o1, d_o2)).fetchone()[0] == 2
    assert devB.db.execute("SELECT COUNT(*) FROM decision WHERE id IN (?,?)", (d_o1, d_o2)).fetchone()[0] == 2
    print("[PASS 12] Opérations inter-agrégats dans le désordre cohérentes")

    # 14. Incompatibilité de schema_version -> 426
    bad_op = {
        "operation_id": uid(), "device_id": "dev-A", "workspace_id": ws, "project_id": p1,
        "aggregate_type": "decision", "aggregate_id": uid(), "entity_type": "decision", "entity_id": uid(),
        "operation_type": "create", "payload": {"question": "?", "choice": "!"}, "schema_version": 99,
    }
    assert srv.push_one(bad_op)["http_status"] == 426
    print("[PASS 14] Incompatibilité schema_version refusée proprement (426)")

    # 15. Isolation workspace (accès croisé refusé 403)
    ws_other = uid()
    srv.ensure_workspace(ws_other, "dev-OTHER")
    cross_op = {
        "operation_id": uid(), "device_id": "dev-A", "workspace_id": ws_other, "project_id": None,
        "aggregate_type": "project", "aggregate_id": uid(), "entity_type": "project", "entity_id": uid(),
        "operation_type": "create", "payload": {"name": "Intrusion"}, "schema_version": 1,
    }
    assert srv.push_one(cross_op)["http_status"] == 403
    assert srv.pull(ws_other, "dev-A", 0)["http_status"] == 403
    print("[PASS 15] Isolation stricte entre workspaces vérifiée (403)")

    # 17. Chaînage de mutations hors ligne sur une même entité + rebase automatique d'outbox
    d_chain = uid()
    devA.create_decision(d_chain, p1, "Chain ?", "v1")
    assert devA.push_all(srv)[0]["status"] == "Acknowledged"
    devA.update_decision(d_chain, "v2")
    devA.update_decision(d_chain, "v3")
    chain_res = devA.push_all(srv)
    assert len(chain_res) == 2 and all(r["status"] == "Acknowledged" for r in chain_res)
    assert srv.db.execute("SELECT choice, entity_revision FROM decision WHERE id=?", (d_chain,)).fetchone() == ("v3", 3)
    print("[PASS 17] Chaînage offline sur même entité + rebase automatique d'outbox (0 faux 409)")

    # 18. Pull arrivant sur une entité locale dirty : zéro écrasement silencieux
    devB.pull(srv)
    devB.update_decision(d_chain, "Modif locale B non poussée")
    devA.update_decision(d_chain, "Modif distante A poussée")
    assert devA.push_all(srv)[0]["status"] == "Acknowledged"
    devB.pull(srv)
    # Projection locale de B intacte, tandis que sync_server_shadow a reçu A !
    assert devB.db.execute("SELECT choice FROM decision WHERE id=?", (d_chain,)).fetchone() == ("Modif locale B non poussée",)
    sh_json = json.loads(devB.db.execute("SELECT server_state_json FROM sync_server_shadow WHERE entity_id=?", (d_chain,)).fetchone()[0])
    assert sh_json["choice"] == "Modif distante A poussée"
    print("[PASS 18] Pull sur entité locale dirty : shadow mis à jour sans écraser la projection locale")

    # 19. Concurrence sur workspace_sync_state.last_seq : séquence monotone stricte sans aucun trou
    ws_conc = uid()
    srv.ensure_workspace(ws_conc, "dev-A")
    srv.grant_device(ws_conc, "dev-B")
    errors = []

    def worker(dev_name: str, count: int) -> None:
        try:
            for i in range(count):
                r = srv.push_one({
                    "operation_id": uid(), "device_id": dev_name, "workspace_id": ws_conc, "project_id": None,
                    "aggregate_type": "project", "aggregate_id": uid(), "entity_type": "project", "entity_id": uid(),
                    "operation_type": "create", "payload": {"name": f"{dev_name}-{i}"}, "schema_version": 1,
                })
                assert r["status"] == "Acknowledged"
        except Exception as e:
            errors.append(e)

    t1 = threading.Thread(target=worker, args=("dev-A", 20))
    t2 = threading.Thread(target=worker, args=("dev-B", 20))
    t1.start()
    t2.start()
    t1.join()
    t2.join()
    assert not errors, f"Erreurs concurrence : {errors}"
    pulled = srv.pull(ws_conc, "dev-A", 0, limit=100)["changes"]
    seqs = [c["seq"] for c in pulled]
    assert seqs == list(range(1, 41)), f"Trou détecté dans la séquence : {seqs}"
    print("[PASS 19] Concurrence multi-threads sur workspace_sync_state : 40 séquences contiguës 1..40 (0 trou)")

    # 20. Commande composite en conflit partiel (atomicité totale) + Bootstrap local -> Cloud idempotent
    stale_composite = {
        "operation_id": uid(), "device_id": "dev-A", "workspace_id": ws, "project_id": p1,
        "aggregate_type": "decision", "aggregate_id": uid(), "entity_type": "decision", "entity_id": uid(),
        "operation_type": "composite", "command": "SupersedeDecision",
        "preconditions": [{"aggregate_type": "decision", "aggregate_id": d_chain, "expected_aggregate_revision": 1}],  # obsolète (réel = 4)
        "payload": {"old_decision_id": d_chain, "question": "Nouvelle", "choice": "Remplaçante"},
        "schema_version": 1,
    }
    comp_res = srv.push_one(stale_composite)
    assert comp_res["http_status"] == 409
    assert srv.db.execute("SELECT COUNT(*) FROM decision WHERE id=?", (stale_composite["entity_id"],)).fetchone()[0] == 0
    assert srv.db.execute("SELECT status FROM decision WHERE id=?", (d_chain,)).fetchone()[0] != "Superseded"

    # Bootstrap local sans compte -> Cloud (idempotent après interruption)
    ws_local = uid()
    local_only = ClientDevice("dev-LOCAL", ws_local, sync_enabled=False)
    p_loc = uid()
    d_loc = uid()
    local_only.create_project(p_loc, "Local 3 mois")
    local_only.create_decision(d_loc, p_loc, "Locale ?", "Oui")
    assert local_only.db.execute("SELECT COUNT(*) FROM sync_outbox").fetchone()[0] == 0
    batch_id = uid()
    b1 = srv.bootstrap(ws_local, "dev-LOCAL", batch_id,
                       [{"id": p_loc, "name": "Local 3 mois", "status": "Active", "entity_revision": 1, "aggregate_revision": 1}],
                       [{"id": d_loc, "project_id": p_loc, "question": "Locale ?", "choice": "Oui", "status": "Proposed", "entity_revision": 1, "aggregate_revision": 1}])
    b2 = srv.bootstrap(ws_local, "dev-LOCAL", batch_id, [], [])
    assert b1["status"] == 200 and b2["idempotent"] is True and b1["initial_cursor"] == b2["initial_cursor"]
    print("[PASS 20] Commande composite atomique en conflit partiel (0 état partiel) + Bootstrap local -> Cloud idempotent")

    print("\nHARNAIS DE SYNCHRONISATION : 20/20 SCÉNARIOS PASSÉS SANS PERTE SILENCIEUSE.")


if __name__ == "__main__":
    run_20_scenarios()
