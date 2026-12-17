import React, { useEffect, useRef } from 'react';
import {
  AlertTriangle,
  Archive,
  CheckCircle2,
  CircleDashed,
  Clock,
  HelpCircle,
  History,
  Link2,
  PauseCircle,
  ShieldAlert,
  XCircle,
} from 'lucide-react';
import { Button } from '@monority/ui/button';
import { Callout } from '@monority/ui/callout';
import { Card } from '@monority/ui/card';
import { Divider } from '@monority/ui/divider';
import { Sheet } from '@monority/ui/sheet';
import { Stack } from '@monority/ui/stack';
import { Text } from '@monority/ui/text';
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

type StatusTone = 'success' | 'warning' | 'muted' | 'danger';

const STATUS_CONFIG: Record<
  AnyStatus,
  { label: string; tone: StatusTone; icon: React.ComponentType<{ className?: string }> }
> = {
  Accepted: { label: 'Acceptée', tone: 'success', icon: CheckCircle2 },
  Validated: { label: 'Validée', tone: 'success', icon: CheckCircle2 },
  Confirmed: { label: 'Confirmée', tone: 'success', icon: CheckCircle2 },
  Active: { label: 'Actif', tone: 'success', icon: CheckCircle2 },
  Answered: { label: 'Résolue', tone: 'success', icon: CheckCircle2 },
  Proposed: { label: 'Proposée', tone: 'warning', icon: CircleDashed },
  Draft: { label: 'Brouillon', tone: 'warning', icon: CircleDashed },
  Open: { label: 'Ouverte', tone: 'warning', icon: HelpCircle },
  Paused: { label: 'En pause', tone: 'warning', icon: PauseCircle },
  Deferred: { label: 'Différée', tone: 'muted', icon: Clock },
  Superseded: { label: 'Remplacée', tone: 'muted', icon: History },
  Historical: { label: 'Historique', tone: 'muted', icon: History },
  Archived: { label: 'Archivée', tone: 'muted', icon: Archive },
  Rejected: { label: 'Rejetée', tone: 'danger', icon: XCircle },
  Dismissed: { label: 'Écartée', tone: 'muted', icon: XCircle },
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
    <Text
      as="span"
      size="xs"
      tone={cfg.tone}
      className={`inline-flex items-center gap-1.5 font-medium ${className}`}
    >
      <Icon className="h-3.5 w-3.5 shrink-0" />
      <span>{cfg.label}</span>
    </Text>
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
    <Stack gap="xs" className="mt-2.5 pt-2.5 border-t border-[var(--mr-border-subtle)]">
      {items.map((prov) => {
        if (prov.source_purged || !prov.source_id) {
          return (
            <Button
              key={prov.id}
              type="button"
              variant="ghost"
              size="sm"
              onClick={() => onInspectSource({ sourceId: null, sourcePurged: true })}
              iconLeading={<ShieldAlert className="h-3.5 w-3.5 shrink-0" />}
              className="h-auto justify-start px-1 py-0.5 text-left font-normal whitespace-normal"
            >
              <Text as="span" size="xs" tone="muted">
                Source purgée définitivement — traçabilité conservée sans le contenu source
              </Text>
            </Button>
          );
        }
        const src = db.sources.find((s) => s.id === prov.source_id);
        if (!src) return null;
        return (
          <Button
            key={prov.id}
            type="button"
            variant="ghost"
            size="sm"
            onClick={() =>
              onInspectSource({
                sourceId: src.id,
                sourceChunkId: prov.source_chunk_id,
                quote: prov.quote,
                charStart: prov.char_start,
                charEnd: prov.char_end,
              })
            }
            iconLeading={<Link2 className="h-3.5 w-3.5 shrink-0" />}
            className="h-auto justify-start px-1 py-0.5 text-left font-normal whitespace-normal"
          >
            <span className="min-w-0 leading-relaxed text-xs">
              <Text.Strong as="span" size="xs">
                {src.title}
              </Text.Strong>
              {prov.quote && (
                <Text as="span" size="xs" tone="muted" className="ml-1.5 italic">
                  « {prov.quote.length > 130 ? `${prov.quote.slice(0, 130)}…` : prov.quote} »
                </Text>
              )}
              {prov.extraction_method === 'ai' && (
                <Text as="span" size="xs" tone="muted" className="ml-1.5 font-mono">
                  · extrait IA{prov.model ? ` (${prov.model})` : ''}
                </Text>
              )}
            </span>
          </Button>
        );
      })}
    </Stack>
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

    if (
      chunk &&
      target.charStart !== null &&
      target.charStart !== undefined &&
      target.charEnd !== null &&
      target.charEnd !== undefined
    ) {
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
          className="rounded-xs bg-[var(--mr-warning-subtle)] px-0.5 text-[var(--mr-text-primary)]"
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

  const title = target.sourcePurged
    ? 'Source purgée'
    : source
      ? source.title
      : 'Source introuvable';

  const description = source
    ? `${SOURCE_KIND_LABELS[source.kind]} · ${formatBytes(source.byte_size)} · Capturée le ${formatDateTime(source.captured_at)}${
        linkedProjectNames.length > 0 ? ` · Projets : ${linkedProjectNames.join(', ')}` : ''
      }`
    : 'Preuve & Source originale';

  return (
    <Sheet
      open
      side="right"
      title={title}
      description={description}
      closeLabel="Fermer l’inspecteur"
      onClose={onClose}
      onOpenChange={(open) => {
        if (!open) onClose();
      }}
    >
      <Stack gap="md">
        {target.sourcePurged || !source ? (
          <Callout
            tone="warning"
            variant="sunken"
            icon={<AlertTriangle className="h-4 w-4" />}
            title="Contenu source purgé définitivement"
            description="Cette source a été supprimée définitivement à la demande de l’utilisateur (nettoyage de secret ou confidentialité). La décision ou connaissance issue de cette source reste disponible dans la mémoire validée."
          />
        ) : (
          <>
            {target.quote && (
              <Card padding="md" variant="sunken">
                <Stack gap="xs">
                  <Stack direction="horizontal" align="center" justify="between" gap="sm">
                    <Text size="xs" tone="strong">
                      Extrait vérifié
                    </Text>
                    {target.charStart !== null &&
                      target.charStart !== undefined &&
                      target.charEnd !== null &&
                      target.charEnd !== undefined && (
                        <Text size="xs" tone="muted" className="font-mono tabular-nums">
                          caractères {target.charStart}–{target.charEnd}
                        </Text>
                      )}
                  </Stack>
                  <Text size="sm" className="italic">
                    « {target.quote} »
                  </Text>
                </Stack>
              </Card>
            )}

            <Divider />

            <Stack gap="xs">
              <Text size="xs" tone="muted">
                Contenu brut immuable
              </Text>
              <Card variant="outline" padding="md" className="bg-[var(--mr-bg-sunken)]">
                <pre className="whitespace-pre-wrap break-words font-mono text-xs leading-6 text-[var(--mr-text-primary)]">
                  {renderHighlightedText(source.original_content)}
                </pre>
              </Card>
            </Stack>
          </>
        )}
      </Stack>
    </Sheet>
  );
}
