import React, { useEffect, useRef } from 'react';
import {
  AlertTriangle,
  Archive,
  CheckCircle2,
  CircleDashed,
  Clock,
  FileText,
  HelpCircle,
  History,
  Link2,
  PauseCircle,
  ShieldAlert,
  X,
  XCircle,
} from 'lucide-react';
import type {
  AIProposalStatus,
  DecisionStatus,
  DocumentVersionStatus,
  KnowledgeStatus,
  MemoryDatabase,
  OpenQuestionStatus,
  ProjectStatus,
  Provenance,
  Source,
} from '../domain/types';
import { SOURCE_KIND_LABELS } from '../domain/types';

export type AnyStatus =
  | AIProposalStatus
  | DecisionStatus
  | KnowledgeStatus
  | OpenQuestionStatus
  | DocumentVersionStatus
  | ProjectStatus;

export interface SourceInspectionTarget {
  sourceId: string | null;
  sourceChunkId?: string | null;
  quote?: string | null;
  charStart?: number | null;
  charEnd?: number | null;
  sourcePurged?: boolean;
}

const STATUS_CONFIG: Record<
  AnyStatus,
  { label: string; className: string; icon: React.ComponentType<{ className?: string }> }
> = {
  Accepted: {
    label: 'Acceptée',
    className: 'text-emerald-700 dark:text-emerald-400',
    icon: CheckCircle2,
  },
  Validated: {
    label: 'Validée',
    className: 'text-emerald-700 dark:text-emerald-400',
    icon: CheckCircle2,
  },
  Confirmed: {
    label: 'Confirmée',
    className: 'text-emerald-700 dark:text-emerald-400',
    icon: CheckCircle2,
  },
  Active: {
    label: 'Actif',
    className: 'text-emerald-700 dark:text-emerald-400',
    icon: CheckCircle2,
  },
  Answered: {
    label: 'Résolue',
    className: 'text-emerald-700 dark:text-emerald-400',
    icon: CheckCircle2,
  },
  Proposed: {
    label: 'Proposée',
    className: 'text-amber-700 dark:text-amber-400',
    icon: CircleDashed,
  },
  Draft: {
    label: 'Brouillon',
    className: 'text-amber-700 dark:text-amber-400',
    icon: CircleDashed,
  },
  Open: {
    label: 'Ouverte',
    className: 'text-amber-700 dark:text-amber-400',
    icon: HelpCircle,
  },
  Paused: {
    label: 'En pause',
    className: 'text-amber-700 dark:text-amber-400',
    icon: PauseCircle,
  },
  Deferred: {
    label: 'Différée',
    className: 'text-zinc-500 dark:text-zinc-400',
    icon: Clock,
  },
  Superseded: {
    label: 'Remplacée',
    className: 'text-zinc-500 dark:text-zinc-400',
    icon: History,
  },
  Historical: {
    label: 'Historique',
    className: 'text-zinc-500 dark:text-zinc-400',
    icon: History,
  },
  Archived: {
    label: 'Archivée',
    className: 'text-zinc-500 dark:text-zinc-400',
    icon: Archive,
  },
  Rejected: {
    label: 'Rejetée',
    className: 'text-rose-700 dark:text-rose-400',
    icon: XCircle,
  },
  Dismissed: {
    label: 'Écartée',
    className: 'text-zinc-500 dark:text-zinc-400',
    icon: XCircle,
  },
};

export function StatusText({
  status,
  className = '',
}: {
  status: AnyStatus;
  className?: string;
}) {
  const cfg = STATUS_CONFIG[status];
  const Icon = cfg.icon;
  return (
    <span className={`inline-flex items-center gap-1.5 text-xs font-medium ${cfg.className} ${className}`}>
      <Icon className="h-3.5 w-3.5 shrink-0" />
      <span>{cfg.label}</span>
    </span>
  );
}

export function formatShortDate(iso: string): string {
  try {
    return new Date(iso).toLocaleDateString('fr-FR', {
      day: '2-digit',
      month: 'short',
      year: 'numeric',
    });
  } catch {
    return iso;
  }
}

export function formatDateTime(iso: string): string {
  try {
    return new Date(iso).toLocaleString('fr-FR', {
      day: '2-digit',
      month: 'short',
      year: 'numeric',
      hour: '2-digit',
      minute: '2-digit',
    });
  } catch {
    return iso;
  }
}

export function formatBytes(bytes: number): string {
  if (bytes < 1024) return `${bytes} o`;
  if (bytes < 1024 * 1024) return `${(bytes / 1024).toFixed(1)} Ko`;
  return `${(bytes / (1024 * 1024)).toFixed(2)} Mo`;
}

export function ProvenanceList({
  db,
  targetType,
  targetId,
  onInspectSource,
}: {
  db: MemoryDatabase;
  targetType: Provenance['target_type'];
  targetId: string;
  onInspectSource: (target: SourceInspectionTarget) => void;
}) {
  const items = db.provenances.filter(
    (p) => !p.deleted_at && p.target_type === targetType && p.target_id === targetId,
  );
  if (items.length === 0) return null;

  return (
    <div className="mt-2.5 flex flex-col gap-1.5 border-t border-zinc-100 pt-2.5 dark:border-zinc-800/80">
      {items.map((prov) => {
        if (prov.source_purged || !prov.source_id) {
          return (
            <button
              key={prov.id}
              type="button"
              onClick={() => onInspectSource({ sourceId: null, sourcePurged: true })}
              className="group flex items-start gap-2 text-left text-xs text-zinc-500 transition-colors hover:text-zinc-800 dark:text-zinc-400 dark:hover:text-zinc-200"
            >
              <ShieldAlert className="mt-0.5 h-3.5 w-3.5 shrink-0 text-amber-600 dark:text-amber-400" />
              <span>Source purgée définitivement — traçabilité conservée sans le contenu source</span>
            </button>
          );
        }
        const src = db.sources.find((s) => s.id === prov.source_id);
        if (!src) return null;
        return (
          <button
            key={prov.id}
            type="button"
            onClick={() =>
              onInspectSource({
                sourceId: src.id,
                sourceChunkId: prov.source_chunk_id,
                quote: prov.quote,
                charStart: prov.char_start,
                charEnd: prov.char_end,
              })
            }
            className="group flex items-start gap-2 text-left text-xs text-zinc-600 transition-colors hover:text-indigo-700 dark:text-zinc-400 dark:hover:text-indigo-300"
          >
            <Link2 className="mt-0.5 h-3.5 w-3.5 shrink-0 text-zinc-400 group-hover:text-indigo-600 dark:group-hover:text-indigo-400" />
            <span className="min-w-0 leading-relaxed">
              <span className="font-medium text-zinc-800 group-hover:text-indigo-700 dark:text-zinc-200 dark:group-hover:text-indigo-300">
                {src.title}
              </span>
              {prov.quote && (
                <span className="ml-1.5 italic text-zinc-500 dark:text-zinc-400">
                  « {prov.quote.length > 130 ? `${prov.quote.slice(0, 130)}…` : prov.quote} »
                </span>
              )}
              {prov.extraction_method === 'ai' && (
                <span className="ml-1.5 font-mono text-[11px] text-zinc-400 dark:text-zinc-500">
                  · extrait IA{prov.model ? ` (${prov.model})` : ''}
                </span>
              )}
            </span>
          </button>
        );
      })}
    </div>
  );
}

export function SourceViewerDrawer({
  db,
  target,
  onClose,
}: {
  db: MemoryDatabase;
  target: SourceInspectionTarget | null;
  onClose: () => void;
}) {
  const highlightRef = useRef<HTMLElement | null>(null);

  useEffect(() => {
    if (!target) return;
    const onKeyDown = (e: KeyboardEvent) => {
      if (e.key === 'Escape') onClose();
    };
    window.addEventListener('keydown', onKeyDown);
    return () => window.removeEventListener('keydown', onKeyDown);
  }, [target, onClose]);

  useEffect(() => {
    if (highlightRef.current) {
      highlightRef.current.scrollIntoView({ behavior: 'smooth', block: 'center' });
    }
  }, [target]);

  if (!target) return null;

  const source: Source | undefined = target.sourceId
    ? db.sources.find((s) => s.id === target.sourceId)
    : undefined;

  const renderHighlightedText = (text: string) => {
    if (!target.quote) return text;
    const chunk = target.sourceChunkId
      ? db.source_chunks.find((c) => c.id === target.sourceChunkId)
      : undefined;

    let globalStart = -1;
    let globalEnd = -1;

    if (chunk && target.charStart !== null && target.charStart !== undefined && target.charEnd !== null && target.charEnd !== undefined) {
      globalStart = chunk.char_start + target.charStart;
      globalEnd = chunk.char_start + target.charEnd;
      if (globalStart < 0 || globalEnd > text.length || globalEnd <= globalStart) {
        globalStart = -1;
      }
    }

    if (globalStart === -1) {
      const idx = text.indexOf(target.quote);
      if (idx !== -1) {
        globalStart = idx;
        globalEnd = idx + target.quote.length;
      }
    }

    if (globalStart === -1) return text;

    return (
      <>
        {text.slice(0, globalStart)}
        <mark
          ref={highlightRef}
          className="rounded-xs bg-amber-200/80 px-0.5 text-zinc-950 dark:bg-amber-500/30 dark:text-zinc-50"
        >
          {text.slice(globalStart, globalEnd)}
        </mark>
        {text.slice(globalEnd)}
      </>
    );
  };

  const linkedProjectNames = source
    ? db.project_sources
        .filter((ps) => ps.source_id === source.id && !ps.deleted_at)
        .map((ps) => db.projects.find((p) => p.id === ps.project_id)?.name)
        .filter(Boolean)
    : [];

  return (
    <div className="fixed inset-0 z-50 flex justify-end bg-zinc-950/35 backdrop-blur-[1px]" onClick={onClose}>
      <aside
        className="flex h-full w-full max-w-2xl flex-col border-l border-zinc-200 bg-white shadow-xl dark:border-zinc-800 dark:bg-zinc-900"
        onClick={(e) => e.stopPropagation()}
        aria-label="Inspecteur de source"
      >
        <div className="flex items-start justify-between gap-4 border-b border-zinc-200 px-6 py-4 dark:border-zinc-800">
          <div className="min-w-0">
            <div className="flex items-center gap-2 text-xs font-medium text-zinc-500 dark:text-zinc-400">
              <FileText className="h-3.5 w-3.5" />
              <span>Preuve & Source originale</span>
              {source && (
                <>
                  <span>·</span>
                  <span>{SOURCE_KIND_LABELS[source.kind]}</span>
                  <span>·</span>
                  <span className="font-mono tabular-nums">{formatBytes(source.byte_size)}</span>
                </>
              )}
            </div>
            <h2 className="mt-1 truncate font-display text-base font-semibold text-zinc-950 dark:text-zinc-50">
              {target.sourcePurged ? 'Source purgée' : source ? source.title : 'Source introuvable'}
            </h2>
            {source && (
              <p className="mt-1 text-xs text-zinc-500 dark:text-zinc-400">
                Capturée le {formatDateTime(source.captured_at)}
                {linkedProjectNames.length > 0 && ` · Projets : ${linkedProjectNames.join(', ')}`}
              </p>
            )}
          </div>
          <button
            type="button"
            onClick={onClose}
            className="rounded-md p-1.5 text-zinc-500 transition-colors hover:bg-zinc-100 hover:text-zinc-900 dark:text-zinc-400 dark:hover:bg-zinc-800 dark:hover:text-zinc-100"
            aria-label="Fermer"
          >
            <X className="h-4 w-4" />
          </button>
        </div>

        <div className="flex-1 overflow-y-auto px-6 py-5">
          {target.sourcePurged || !source ? (
            <div className="rounded-lg border border-amber-200 bg-amber-50/50 p-5 dark:border-amber-800/60 dark:bg-amber-950/20">
              <div className="flex items-start gap-3">
                <AlertTriangle className="mt-0.5 h-5 w-5 shrink-0 text-amber-600 dark:text-amber-400" />
                <div>
                  <h3 className="text-sm font-semibold text-zinc-950 dark:text-zinc-50">
                    Contenu source purgé définitivement
                  </h3>
                  <p className="mt-1.5 text-sm leading-relaxed text-zinc-600 dark:text-zinc-300">
                    Cette source a été supprimée définitivement à la demande de l’utilisateur (nettoyage de secret ou confidentialité). La décision ou connaissance issue de cette source reste disponible dans la mémoire validée.
                  </p>
                </div>
              </div>
            </div>
          ) : (
            <>
              {target.quote && (
                <div className="mb-5 rounded-md border border-zinc-200 bg-zinc-50 p-3.5 dark:border-zinc-800 dark:bg-zinc-950">
                  <div className="flex items-center justify-between text-xs text-zinc-500 dark:text-zinc-400">
                    <span className="font-medium text-zinc-700 dark:text-zinc-300">Extrait vérifié</span>
                    {target.charStart !== null && target.charStart !== undefined && target.charEnd !== null && target.charEnd !== undefined && (
                      <span className="font-mono tabular-nums">
                        caractères {target.charStart}–{target.charEnd}
                      </span>
                    )}
                  </div>
                  <p className="mt-1.5 text-sm italic leading-relaxed text-zinc-800 dark:text-zinc-200">
                    « {target.quote} »
                  </p>
                </div>
              )}

              <div className="text-xs font-medium uppercase tracking-wider text-zinc-500 dark:text-zinc-400">
                Contenu brut immuable
              </div>
              <pre className="mt-2 whitespace-pre-wrap break-words rounded-md border border-zinc-200 bg-zinc-50/70 p-4 font-mono text-xs leading-6 text-zinc-800 dark:border-zinc-800 dark:bg-zinc-950/70 dark:text-zinc-200">
                {renderHighlightedText(source.original_content)}
              </pre>
            </>
          )}
        </div>
      </aside>
    </div>
  );
}
