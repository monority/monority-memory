import React, { useRef, useState } from 'react';
import {
  AlertTriangle,
  Check,
  Eye,
  FolderGit2,
  Loader2,
  Plus,
  Sparkles,
  Trash2,
  Upload,
  X,
} from 'lucide-react';
import { Button } from '@monority/ui/button';
import { Callout } from '@monority/ui/callout';
import { Card } from '@monority/ui/card';
import { Checkbox } from '@monority/ui/checkbox';
import { EmptyState } from '@monority/ui/empty-state';
import { IconButton } from '@monority/ui/icon-button';
import { Input } from '@monority/ui/input';
import { Modal } from '@monority/ui/modal';
import { Select } from '@monority/ui/select';
import { Text } from '@monority/ui/text';
import { Textarea } from '@monority/ui/textarea';
import { Title } from '@monority/ui/title';
import {
  cmdImportSource,
  cmdPurgeSource,
  cmdToggleSourceProjectLink,
} from '../domain/store';
import type { MemoryDatabase, Project, Source, SourceKind } from '../domain/types';
import { SOURCE_KIND_LABELS } from '../domain/types';
import type { SourceInspectionTarget } from './StatusText';
import { formatBytes, formatDateTime } from './StatusText';

export function SourcesView({
  db,
  project,
  aiEnabled,
  analyzingSourceId,
  onAnalyzeSource,
  onDbChange,
  onInspectSource,
  onNotify,
}: {
  db: MemoryDatabase;
  project: Project;
  aiEnabled: boolean;
  analyzingSourceId: string | null;
  onAnalyzeSource: (source: Source, targetProjectId: string | null) => Promise<void>;
  onDbChange: (db: MemoryDatabase) => void;
  onInspectSource: (target: SourceInspectionTarget) => void;
  onNotify: (msg: string, tone?: 'info' | 'error') => void;
}) {
  const [showImport, setShowImport] = useState(false);
  const [title, setTitle] = useState('');
  const [kind, setKind] = useState<SourceKind>('text');
  const [content, setContent] = useState('');
  const [fileName, setFileName] = useState<string | null>(null);
  const fileInputRef = useRef<HTMLInputElement | null>(null);

  const [purgeTarget, setPurgeTarget] = useState<Source | null>(null);
  const [purgeReason, setPurgeReason] = useState<'user_request' | 'secret_cleanup' | 'gdpr'>('user_request');

  const isArchived = project.status === 'Archived';
  const activeProjects = db.projects.filter((p) => !p.deleted_at);

  const linkedSources = db.project_sources
    .filter((ps) => ps.project_id === project.id && !ps.deleted_at)
    .map((ps) => db.sources.find((s) => s.id === ps.source_id && !s.deleted_at))
    .filter((s): s is Source => Boolean(s));

  const handleFileChange = (e: React.ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    if (!file) return;
    const reader = new FileReader();
    reader.onload = () => {
      const text = typeof reader.result === 'string' ? reader.result : '';
      setContent(text);
      setFileName(file.name);
      if (!title.trim()) setTitle(file.name.replace(/\.(md|txt|json)$/i, ''));
      setKind('file');
    };
    reader.readAsText(file);
  };

  const handleImport = (e: React.FormEvent) => {
    e.preventDefault();
    const res = cmdImportSource(db, {
      title: title.trim() || fileName || 'Source importée',
      kind,
      content,
      file_name: fileName,
      project_ids: [project.id],
    });
    if (!res.ok) {
      onNotify(res.error.message, 'error');
      return;
    }
    onDbChange(res.data.db);
    setTitle('');
    setContent('');
    setFileName(null);
    setShowImport(false);
    if (res.data.duplicateOf) {
      onNotify(
        `Source importée (doublon détecté avec « ${res.data.duplicateOf.title} »).`,
      );
    } else {
      onNotify(
        `Source importée et découpée en ${res.data.importJob.result_json?.chunk_count ?? 1} bloc(s).`,
      );
    }
  };

  const handleToggleProject = (sourceId: string, projectId: string, currentlyLinked: boolean) => {
    const res = cmdToggleSourceProjectLink(db, {
      source_id: sourceId,
      project_id: projectId,
      linked: !currentlyLinked,
    });
    if (!res.ok) {
      onNotify(res.error.message, 'error');
      return;
    }
    onDbChange(res.data);
  };

  const handleConfirmPurge = () => {
    if (!purgeTarget) return;
    const res = cmdPurgeSource(db, { source_id: purgeTarget.id, reason: purgeReason });
    if (!res.ok) {
      onNotify(res.error.message, 'error');
      return;
    }
    onDbChange(res.data);
    setPurgeTarget(null);
    onNotify('Source purgée définitivement. Les décisions validées restent intactes.');
  };

  return (
    <div className="space-y-6">
      <div className="flex flex-wrap items-center justify-between gap-4">
        <Text size="xs" tone="muted">
          {linkedSources.length} source{linkedSources.length > 1 ? 's' : ''} rattachée
          {linkedSources.length > 1 ? 's' : ''} à ce projet · contenu original conservé sans modification
        </Text>
        {!isArchived && (
          <Button
            type="button"
            size="sm"
            variant="primary"
            onClick={() => setShowImport((v) => !v)}
            iconLeading={<Plus className="h-3.5 w-3.5" />}
          >
            Importer une source
          </Button>
        )}
      </div>

      {showImport && !isArchived && (
        <Card padding="md">
          <form onSubmit={handleImport} className="space-y-4">
            <div className="flex flex-wrap items-center justify-between gap-3">
              <Title as="h2" size="sm">
                Importer un texte ou un fichier dans « {project.name} »
              </Title>
              <div className="flex items-center gap-2">
                <Input
                  ref={fileInputRef}
                  type="file"
                  accept=".md,.txt,.json,text/plain,text/markdown,application/json"
                  onChange={handleFileChange}
                  className="hidden"
                />
                <Button
                  type="button"
                  size="sm"
                  variant="outline"
                  onClick={() => fileInputRef.current?.click()}
                  iconLeading={<Upload className="h-3.5 w-3.5" />}
                >
                  Choisir un fichier (.md, .txt, .json)
                </Button>
                <IconButton label="Fermer le formulaire" size="sm" onClick={() => setShowImport(false)}>
                  <X className="h-4 w-4" />
                </IconButton>
              </div>
            </div>

            <div className="grid gap-3 sm:grid-cols-3">
              <div className="sm:col-span-2">
                <Input
                  size="sm"
                  value={title}
                  onChange={(e) => setTitle(e.target.value)}
                  placeholder="Titre de la source"
                />
              </div>
              <Select
                size="sm"
                value={kind}
                onChange={(e) => setKind(e.target.value as SourceKind)}
                options={Object.entries(SOURCE_KIND_LABELS).map(([k, label]) => ({
                  value: k,
                  label,
                }))}
              />
            </div>

            <Textarea
              size="sm"
              rows={5}
              required
              value={content}
              onChange={(e) => setContent(e.target.value)}
              placeholder="Collez le contenu brut (max 5 Mo, UTF-8)…"
              className="font-mono text-xs"
            />

            <div className="flex flex-wrap items-center justify-between gap-3">
              <Text size="xs" tone="muted">
                {fileName ? `Fichier prêt : ${fileName}` : 'Validation UTF-8 et anti-binaire appliquée à l’import.'}
              </Text>
              <Button
                type="submit"
                size="sm"
                variant="primary"
                iconLeading={<Check className="h-3.5 w-3.5" />}
              >
                Importer et indexer
              </Button>
            </div>
          </form>
        </Card>
      )}

      {linkedSources.length === 0 ? (
        <EmptyState
          variant="card"
          title="Aucune source rattachée à ce projet"
          description="Importez un fichier ou rattachez une source depuis la boîte de réception."
        />
      ) : (
        <div className="space-y-3">
          {linkedSources.map((src) => {
            const chunksCount = db.source_chunks.filter((c) => c.source_id === src.id).length;
            const provCount = db.provenances.filter(
              (p) => !p.deleted_at && p.source_id === src.id,
            ).length;
            const linkedIds = new Set(
              db.project_sources
                .filter((ps) => ps.source_id === src.id && !ps.deleted_at)
                .map((ps) => ps.project_id),
            );

            return (
              <Card key={src.id} padding="md">
                <div className="flex flex-wrap items-start justify-between gap-4">
                  <div className="min-w-0 flex-1">
                    <div className="flex flex-wrap items-center gap-2 text-xs text-[var(--mr-text-secondary)]">
                      <span>{SOURCE_KIND_LABELS[src.kind]}</span>
                      <span>·</span>
                      <span className="font-mono tabular-nums">{formatBytes(src.byte_size)}</span>
                      <span>·</span>
                      <span className="font-mono tabular-nums">{chunksCount} bloc(s)</span>
                      <span>·</span>
                      <span className="font-mono tabular-nums">{provCount} citation(s)</span>
                      <span>·</span>
                      <span>{formatDateTime(src.captured_at)}</span>
                    </div>
                    <Title as="h3" size="sm" className="mt-1 text-base font-semibold text-[var(--mr-text-primary)]">
                      {src.title}
                    </Title>
                    <Text
                      as="p"
                      size="xs"
                      tone="muted"
                      className="mt-1.5 line-clamp-2 whitespace-pre-line leading-relaxed"
                    >
                      {src.original_content}
                    </Text>
                  </div>

                  <div className="flex shrink-0 flex-wrap items-center gap-2">
                    <Button
                      type="button"
                      size="sm"
                      variant="outline"
                      onClick={() => onInspectSource({ sourceId: src.id })}
                      iconLeading={<Eye className="h-3.5 w-3.5" />}
                    >
                      Consulter
                    </Button>
                    {!isArchived && aiEnabled && (
                      <Button
                        type="button"
                        size="sm"
                        variant="primary"
                        disabled={analyzingSourceId !== null}
                        onClick={() => void onAnalyzeSource(src, project.id)}
                        iconLeading={
                          analyzingSourceId === src.id ? (
                            <Loader2 className="h-3.5 w-3.5 animate-spin" />
                          ) : (
                            <Sparkles className="h-3.5 w-3.5" />
                          )
                        }
                      >
                        {analyzingSourceId === src.id ? 'Analyse…' : 'Analyser avec l’IA'}
                      </Button>
                    )}
                    {!isArchived && (
                      <Button
                        type="button"
                        size="sm"
                        variant="outline"
                        tone="danger"
                        onClick={() => setPurgeTarget(src)}
                        iconLeading={<Trash2 className="h-3.5 w-3.5" />}
                      >
                        Purger
                      </Button>
                    )}
                  </div>
                </div>

                {/* Multi-project assignment bar */}
                {activeProjects.length > 1 && !isArchived && (
                  <div className="mt-3.5 flex flex-wrap items-center gap-4 pt-3 text-xs border-t border-[var(--mr-border-subtle)]">
                    <span className="inline-flex items-center gap-1 text-[var(--mr-text-secondary)]">
                      <FolderGit2 className="h-3.5 w-3.5" />
                      Projets liés :
                    </span>
                    {activeProjects.map((p) => {
                      const checked = linkedIds.has(p.id);
                      return (
                        <Checkbox
                          key={p.id}
                          size="sm"
                          label={p.name}
                          checked={checked}
                          onChange={() => handleToggleProject(src.id, p.id, checked)}
                        />
                      );
                    })}
                  </div>
                )}
              </Card>
            );
          })}
        </div>
      )}

      {/* Physical Purge Confirmation Dialog */}
      <Modal
        open={Boolean(purgeTarget)}
        onOpenChange={(open) => {
          if (!open) setPurgeTarget(null);
        }}
        title="Purger définitivement cette source ?"
        footer={
          <>
            <Button type="button" size="sm" variant="ghost" onClick={() => setPurgeTarget(null)}>
              Annuler
            </Button>
            <Button
              type="button"
              size="sm"
              variant="danger"
              onClick={handleConfirmPurge}
            >
              Purger définitivement
            </Button>
          </>
        }
      >
        {purgeTarget && (
          <div className="space-y-4">
            <Callout
              tone="danger"
              size="sm"
              icon={<AlertTriangle className="h-4 w-4" />}
              description={
                <>
                  Le texte complet de <strong>« {purgeTarget.title} »</strong> et ses extraits cités seront effacés définitivement de l’espace local (action irréversible). Vos décisions validées resteront conservées avec la mention « Source purgée ».
                </>
              }
            />
            <Select
              label="Motif de purge"
              size="sm"
              value={purgeReason}
              onChange={(e) =>
                setPurgeReason(e.target.value as 'user_request' | 'secret_cleanup' | 'gdpr')
              }
              options={[
                { value: 'user_request', label: 'Demande utilisateur' },
                { value: 'secret_cleanup', label: 'Nettoyage d’un secret / mot de passe' },
                { value: 'gdpr', label: 'Confidentialité / RGPD' },
              ]}
            />
          </div>
        )}
      </Modal>
    </div>
  );
}
