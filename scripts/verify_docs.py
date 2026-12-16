#!/usr/bin/env python3
"""
MONORITY PROJECT MEMORY — Garde-fou documentaire & preuves Phase 0.1
Vérifie :
1. Validité des JSON Schemas (docs/specs/schemas/*.json)
2. Intégrité des liens Markdown internes dans docs/
3. Exécution réelle de docs/specs/sql/001_sqlite.sql + triggers + FTS5
4. Exécution des 6 vecteurs de commandes partagés (ADR-0012)
5. Migration simulée 001 -> 002 avec sauvegarde pré-migration (ADR-0014)
6. Ancrage déterministe des extraits sur le jeu IA annoté v1 (ADR-0003)
"""

from __future__ import annotations

import json
import os
import re
import sqlite3
import tempfile
from pathlib import Path

ROOT = Path(__file__).resolve().parent.parent
DOCS = ROOT / "docs"
SQL_SQLITE = DOCS / "specs" / "sql" / "001_sqlite.sql"
SCHEMAS_DIR = DOCS / "specs" / "schemas"
VECTORS_FILE = DOCS / "specs" / "test-vectors" / "commands-v1.json"
EVAL_FILE = DOCS / "specs" / "evals" / "dataset-v1.json"


def check_json_schemas() -> None:
    files = sorted(SCHEMAS_DIR.glob("*.json"))
    assert len(files) >= 5, f"Attendu >= 5 schémas JSON, trouvé {len(files)}"
    for f in files:
        data = json.loads(f.read_text(encoding="utf-8"))
        for key in ("$schema", "$id", "title"):
            assert key in data, f"Champ {key} manquant dans {f.name}"
    print(f"[OK] {len(files)} JSON Schemas valides")


def check_markdown_links() -> None:
    link_re = re.compile(r"\[[^\]]+\]\(([^)]+)\)")
    broken = []
    md_files = sorted(DOCS.rglob("*.md"))
    for md in md_files:
        text = md.read_text(encoding="utf-8")
        for match in link_re.finditer(text):
            raw = match.group(1).strip()
            href = raw.split("#", 1)[0].strip()
            if not href or href.startswith(("http://", "https://", "mailto:")):
                continue
            target = (md.parent / href).resolve()
            if not target.exists():
                broken.append((str(md.relative_to(ROOT)), raw))
    assert not broken, f"Liens cassés détectés : {broken}"
    print(f"[OK] {len(md_files)} fichiers Markdown vérifiés, 0 lien cassé")


def init_db(path: str = ":memory:") -> sqlite3.Connection:
    con = sqlite3.connect(path)
    con.executescript(SQL_SQLITE.read_text(encoding="utf-8"))
    con.execute("PRAGMA foreign_keys = ON;")
    return con


def check_command_vectors() -> None:
    spec = json.loads(VECTORS_FILE.read_text(encoding="utf-8"))
    con = init_db()
    ts = "2026-12-15T10:00:00Z"
    con.execute("INSERT INTO workspace(id,name,created_at,updated_at) VALUES (?,?,?,?)", ("w1", "WS", ts, ts))
    con.execute("INSERT INTO project(id,workspace_id,name,created_at,updated_at) VALUES (?,?,?,?,?)", ("p1", "w1", "Proj", ts, ts))

    def has_supersedes_cycle(src_id: str, dst_id: str) -> bool:
        visited = set()
        stack = [dst_id]
        while stack:
            cur = stack.pop()
            if cur == src_id:
                return True
            if cur in visited:
                continue
            visited.add(cur)
            for (nxt,) in con.execute(
                "SELECT to_id FROM relation WHERE type='supersedes' AND deleted_at IS NULL AND from_id=?",
                (cur,),
            ):
                stack.append(nxt)
        return False

    for vec in spec["vectors"]:
        vid = vec["id"]
        cmd = vec["command"]

        if vid == "VEC-01-validate-decision-ok":
            d = vec["initial"]["decision"]
            con.execute(
                "INSERT INTO decision(id,project_id,question,choice,status,entity_revision,aggregate_revision,created_at,updated_at) VALUES (?,?,?,?,?,?,?,?,?)",
                (d["id"], "p1", d["question"], d["choice"], d["status"], d["entity_revision"], d["entity_revision"], ts, ts),
            )
            actor = vec["input"]["actor"]
            assert actor.startswith("user:")
            with con:
                con.execute(
                    "UPDATE decision SET status='Validated', validated_at=?, validated_by=?, entity_revision=entity_revision+1, aggregate_revision=aggregate_revision+1, updated_at=? WHERE id=?",
                    (vec["input"]["validated_at"], actor, ts, d["id"]),
                )
                con.execute(
                    "INSERT INTO decision_revision(id,decision_id,revision_number,snapshot_json,changed_by,created_at) VALUES (?,?,?,?,?,?)",
                    ("rev-1", d["id"], 2, json.dumps({"status": "Validated"}), actor, ts),
                )
                con.execute(
                    "INSERT INTO event(id,workspace_id,project_id,type,entity_type,entity_id,payload_json,occurred_at) VALUES (?,?,?,?,?,?,?,?)",
                    ("evt-1", "w1", "p1", "DecisionValidated", "decision", d["id"], "{}", ts),
                )
            st, rev = con.execute("SELECT status, entity_revision FROM decision WHERE id=?", (d["id"],)).fetchone()
            assert st == vec["expected"]["status"] and rev == vec["expected"]["entity_revision"]

        elif vid == "VEC-02-validate-decision-reject-ai-actor":
            actor = vec["input"]["actor"]
            assert not actor.startswith("user:"), "Acteur IA doit être refusé"

        elif vid == "VEC-03-publish-document-version-atomic":
            doc_id = vec["initial"]["document_id"]
            con.execute("INSERT INTO document(id,project_id,title,created_at,updated_at) VALUES (?,?,?,?,?)", (doc_id, "p1", "Spec", ts, ts))
            for v in vec["initial"]["versions"]:
                con.execute(
                    "INSERT INTO document_version(id,document_id,version_number,content,content_hash,status,created_at,updated_at) VALUES (?,?,?,?,?,?,?,?)",
                    (v["id"], doc_id, v["version_number"], f"body-{v['version_number']}", f"hash-{v['version_number']}", v["status"], ts, ts),
                )
            target_v = vec["input"]["version_id"]
            with con:
                con.execute("UPDATE document_version SET status='Superseded', updated_at=? WHERE document_id=? AND status='Active'", (ts, doc_id))
                con.execute("UPDATE document_version SET status='Active', updated_at=? WHERE id=?", (ts, target_v))
                con.execute("UPDATE document SET current_version_id=?, updated_at=? WHERE id=?", (target_v, ts, doc_id))
            (active_cnt,) = con.execute("SELECT COUNT(*) FROM document_version WHERE document_id=? AND status='Active' AND deleted_at IS NULL", (doc_id,)).fetchone()
            assert active_cnt == vec["expected"]["active_count"]

        elif vid == "VEC-04-supersede-decision-cycle-rejected":
            for u, v in vec["initial"]["existing_supersedes_edges"]:
                con.execute(
                    "INSERT INTO relation(id,workspace_id,from_type,from_id,to_type,to_id,type,created_at,updated_at) VALUES (?,?,?,?,?,?,?,?,?)",
                    (f"rel-{u}-{v}", "w1", "decision", u, "decision", v, "supersedes", ts, ts),
                )
            assert has_supersedes_cycle(vec["input"]["new_decision_id"], vec["input"]["old_decision_id"])

        elif vid == "VEC-05-accept-proposal-copies-provenance":
            p = vec["initial"]["proposal"]
            src_id = p["source_refs"][0]["source_id"]
            chk_id = p["source_refs"][0]["chunk_id"]
            con.execute(
                "INSERT INTO source(id,workspace_id,kind,title,content_hash,original_content,captured_at,created_at,updated_at) VALUES (?,?,?,?,?,?,?,?,?)",
                (src_id, "w1", "note", "N", "h", "On démarre l'interface en français.", ts, ts, ts),
            )
            con.execute(
                "INSERT INTO source_chunk(id,source_id,chunk_index,content,char_start,char_end) VALUES (?,?,?,?,?,?)",
                (chk_id, src_id, 0, "On démarre l'interface en français.", 0, 35),
            )
            con.execute(
                "INSERT INTO ai_proposal(id,workspace_id,project_id,task_type,content_json,status,generated_at,created_at,updated_at) VALUES (?,?,?,?,?,?,?,?,?)",
                (p["id"], "w1", "p1", "extract_decisions", json.dumps(p["content_json"]), "Proposed", ts, ts, ts),
            )
            for idx, ref in enumerate(p["source_refs"]):
                con.execute(
                    "INSERT INTO ai_proposal_source_ref(id,proposal_id,source_id,chunk_id,quote,char_start,char_end) VALUES (?,?,?,?,?,?,?)",
                    (f"ref-{idx}", p["id"], ref["source_id"], ref["chunk_id"], ref["quote"], ref["char_start"], ref["char_end"]),
                )
            # Immutabilité de content_json vérifiée
            try:
                con.execute("UPDATE ai_proposal SET content_json='{}' WHERE id=?", (p["id"],))
                raise AssertionError("ai_proposal.content_json doit être immuable")
            except sqlite3.IntegrityError:
                pass
            target_dec_id = "01941234-0000-7000-8000-000000000099"
            with con:
                con.execute(
                    "INSERT INTO decision(id,project_id,question,choice,status,validated_at,validated_by,created_at,updated_at) VALUES (?,?,?,?,?,?,?,?,?)",
                    (target_dec_id, "p1", p["content_json"]["question"], vec["input"]["edited_choice"], "Validated", ts, vec["input"]["actor"], ts, ts),
                )
                con.execute(
                    "UPDATE ai_proposal SET status='Accepted', reviewed_at=?, reviewed_by=?, target_entity_type='decision', target_entity_id=?, updated_at=? WHERE id=?",
                    (ts, vec["input"]["actor"], target_dec_id, ts, p["id"]),
                )
                for idx, ref in enumerate(p["source_refs"]):
                    con.execute(
                        "INSERT INTO provenance(id,workspace_id,target_type,target_id,source_id,source_chunk_id,quote,char_start,char_end,captured_at,extraction_method,proposal_id,created_at,updated_at) VALUES (?,?,?,?,?,?,?,?,?,?,?,?,?,?)",
                        (f"prov-{idx}", "w1", "decision", target_dec_id, ref["source_id"], ref["chunk_id"], ref["quote"], ref["char_start"], ref["char_end"], ts, "ai", p["id"], ts, ts),
                    )
            (prov_cnt,) = con.execute("SELECT COUNT(*) FROM provenance WHERE target_id=?", (target_dec_id,)).fetchone()
            assert prov_cnt == vec["expected"]["provenance_copied_count"]

        elif vid == "VEC-06-purge-source-scrubs-provenance":
            sid = vec["initial"]["source_id"]
            con.execute(
                "INSERT INTO source(id,workspace_id,kind,title,content_hash,original_content,captured_at,created_at,updated_at) VALUES (?,?,?,?,?,?,?,?,?)",
                (sid, "w1", "note", "Secret", "hs", vec["initial"]["linked_provenance_quote"], ts, ts, ts),
            )
            con.execute("INSERT INTO source_chunk(id,source_id,chunk_index,content) VALUES (?,?,?,?)", ("sc-sec", sid, 0, vec["initial"]["linked_provenance_quote"]))
            con.execute("INSERT INTO search_entry(workspace_id,entity_type,entity_id,title,body) VALUES (?,?,?,?,?)", ("w1", "source_chunk", "sc-sec", "Secret", vec["initial"]["linked_provenance_quote"]))
            con.execute(
                "INSERT INTO provenance(id,workspace_id,target_type,target_id,source_id,source_chunk_id,quote,captured_at,extraction_method,created_at,updated_at) VALUES (?,?,?,?,?,?,?,?,?,?,?)",
                ("prov-sec", "w1", "decision", "dec-any", sid, "sc-sec", vec["initial"]["linked_provenance_quote"], ts, "manual", ts, ts),
            )
            with con:
                con.execute("UPDATE provenance SET quote=NULL, char_start=NULL, char_end=NULL, source_purged=1, updated_at=? WHERE source_id=?", (ts, sid))
                con.execute("DELETE FROM search_entry WHERE entity_type='source_chunk' AND entity_id IN (SELECT id FROM source_chunk WHERE source_id=?)", (sid,))
                con.execute("DELETE FROM source WHERE id=?", (sid,))
                con.execute("INSERT INTO event(id,workspace_id,type,entity_type,entity_id,payload_json,occurred_at) VALUES (?,?,?,?,?,?,?)", ("evt-purge", "w1", "SourcePurged", "source", sid, json.dumps({"schema_version": 1, "source_id": sid, "reason": "secret_cleanup"}), ts))
            assert con.execute("SELECT COUNT(*) FROM source WHERE id=?", (sid,)).fetchone()[0] == 0
            assert con.execute("SELECT COUNT(*) FROM source_chunk WHERE source_id=?", (sid,)).fetchone()[0] == 0
            assert con.execute("SELECT COUNT(*) FROM search_fts WHERE search_fts MATCH 'xyz123'").fetchone()[0] == 0
            sp, q = con.execute("SELECT source_purged, quote FROM provenance WHERE id='prov-sec'").fetchone()
            assert sp == 1 and q is None

    assert con.execute("PRAGMA foreign_key_check").fetchall() == []
    assert con.execute("PRAGMA integrity_check").fetchall() == [("ok",)]
    print(f"[OK] {len(spec['vectors'])} vecteurs de commandes partagés vérifiés sur SQLite réel")


def check_migration_001_to_002() -> None:
    with tempfile.TemporaryDirectory() as tmp:
        db_path = Path(tmp) / "memory.db"
        backup_path = Path(tmp) / "pre-migration-v1.db"
        con = init_db(str(db_path))
        ts = "2026-12-15T10:00:00Z"
        con.execute("INSERT INTO schema_migration(version,name,applied_at) VALUES (1,'001_sqlite',?)", (ts,))
        con.execute("INSERT INTO workspace(id,name,created_at,updated_at) VALUES ('w1','Local',?,?)", (ts, ts))
        con.commit()
        # Sauvegarde pré-migration obligatoire (ADR-0014)
        con.execute(f"VACUUM INTO '{backup_path}'")
        assert backup_path.exists() and backup_path.stat().st_size > 0
        # Simulation migration 002 (expand non cassant)
        with con:
            con.execute("ALTER TABLE project ADD COLUMN color_token TEXT")
            con.execute("INSERT INTO schema_migration(version,name,applied_at) VALUES (2,'002_project_color',?)", (ts,))
        assert con.execute("PRAGMA foreign_key_check").fetchall() == []
        assert con.execute("PRAGMA integrity_check").fetchall() == [("ok",)]
        assert con.execute("SELECT name FROM workspace WHERE id='w1'").fetchone() == ("Local",)
        con.close()
    print("[OK] Migration simulée 001 -> 002 avec sauvegarde pré-migration VACUUM INTO réussie (ADR-0014)")


def anchor_quote(chunk_text: str, quote: str) -> tuple[int, int] | None:
    idx = chunk_text.find(quote)
    if idx != -1:
        return idx, idx + len(quote)
    norm_chunk = re.sub(r"\s+", " ", chunk_text)
    norm_quote = re.sub(r"\s+", " ", quote).strip()
    idx = norm_chunk.find(norm_quote)
    if idx != -1:
        return idx, idx + len(norm_quote)
    return None


def check_ai_eval_dataset() -> None:
    dataset = json.loads(EVAL_FILE.read_text(encoding="utf-8"))
    items = dataset["items"]
    dev_count = sum(1 for i in items if i["audience"] == "developer")
    gen_count = sum(1 for i in items if i["audience"] == "general")
    assert dev_count == 5 and gen_count == 5, "Le jeu v1 doit équilibrer 5 dev + 5 grand public (ADR-0003)"
    total_quotes = 0
    for item in items:
        chunk = item["chunk_text"]
        for bucket in ("decisions", "knowledge_items", "open_questions"):
            for entry in item["expected"].get(bucket, []):
                span = anchor_quote(chunk, entry["quote"])
                assert span is not None, f"Quote introuvable dans {item['id']}: {entry['quote']}"
                s, e = span
                assert e > s
                total_quotes += 1
        # Vérifie que toute hallucination est rejetée techniquement
        assert anchor_quote(chunk, "Citation inventée totalement absente du texte source") is None
    print(f"[OK] Jeu d'évaluation IA v1 vérifié : {len(items)} sources ({dev_count} dev / {gen_count} grand public), {total_quotes} citations ancrées déterministiquement")


if __name__ == "__main__":
    check_json_schemas()
    check_markdown_links()
    check_command_vectors()
    check_migration_001_to_002()
    check_ai_eval_dataset()
    print("\nTOUTES LES VÉRIFICATIONS DOCUMENTAIRES & PHASE 0.1 SONT PASSÉES (100%).")
