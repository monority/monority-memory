import { nowIso } from '../invariants';
import type { DomainResult, ExportV1, MemoryDatabase } from '../types';
import { KNOWLEDGE_CATEGORY_LABELS } from '../types';

export function exportWorkspaceJson(db: MemoryDatabase): ExportV1 {
  return {
    format: 'monority-memory-export',
    schema_version: 1,
    exported_at: nowIso(),
    ...db,
  };
}

export function importWorkspaceJson(rawJson: string): DomainResult<MemoryDatabase> {
  try {
    const parsed = JSON.parse(rawJson) as Partial<ExportV1>;
    if (parsed.format !== 'monority-memory-export' || parsed.schema_version !== 1) {
      return {
        ok: false,
        error: {
          code: 'IMPORT_REJECTED',
          message: 'Format non reconnu : export Monority Project Memory v1 attendu.',
        },
      };
    }
    const requiredArrays: Array<keyof MemoryDatabase> = [
      'projects',
      'milestones',
      'sources',
      'project_sources',
      'source_chunks',
      'documents',
      'document_versions',
      'decisions',
      'decision_revisions',
      'knowledge_items',
      'knowledge_item_revisions',
      'open_questions',
      'provenances',
      'relations',
      'events',
      'snapshots',
      'import_jobs',
    ];
    if (!parsed.workspace || !parsed.workspace.id || !parsed.workspace.name) {
      return {
        ok: false,
        error: { code: 'IMPORT_REJECTED', message: 'Workspace manquant dans l’export.' },
      };
    }
    for (const key of requiredArrays) {
      if (!Array.isArray(parsed[key])) {
        return {
          ok: false,
          error: { code: 'IMPORT_REJECTED', message: `Champ requis manquant ou invalide : ${key}.` },
        };
      }
    }
    const restored: MemoryDatabase = {
      workspace: parsed.workspace,
      projects: parsed.projects!,
      milestones: parsed.milestones!,
      sources: parsed.sources!,
      project_sources: parsed.project_sources!,
      source_chunks: parsed.source_chunks!,
      documents: parsed.documents!,
      document_versions: parsed.document_versions!,
      decisions: parsed.decisions!,
      decision_revisions: parsed.decision_revisions!,
      knowledge_items: parsed.knowledge_items!,
      knowledge_item_revisions: parsed.knowledge_item_revisions!,
      open_questions: parsed.open_questions!,
      provenances: parsed.provenances!,
      relations: parsed.relations!,
      events: parsed.events!,
      snapshots: parsed.snapshots!,
      import_jobs: parsed.import_jobs!,
      ai_proposals: Array.isArray(parsed.ai_proposals) ? parsed.ai_proposals : [],
      ai_proposal_source_refs: Array.isArray(parsed.ai_proposal_source_refs)
        ? parsed.ai_proposal_source_refs
        : [],
    };
    return { ok: true, data: restored };
  } catch {
    return {
      ok: false,
      error: {
        code: 'IMPORT_REJECTED',
        message: 'Le fichier JSON d’export est corrompu ou illisible.',
      },
    };
  }
}

export function exportProjectMarkdown(db: MemoryDatabase, projectId: string): string {
  const project = db.projects.find((p) => p.id === projectId);
  if (!project) return '';
  const decisions = db.decisions.filter((d) => d.project_id === projectId && !d.deleted_at);
  const knowledge = db.knowledge_items.filter((k) => k.project_id === projectId && !k.deleted_at);
  const questions = db.open_questions.filter((q) => q.project_id === projectId && !q.deleted_at);
  const docs = db.documents.filter((d) => d.project_id === projectId && !d.deleted_at);

  const lines: string[] = [
    `# ${project.name}`,
    '',
    `- **Statut :** ${project.status}`,
    `- **Phase :** ${project.phase ?? 'Non définie'}`,
    `- **Objectif :** ${project.objective ?? 'Non renseigné'}`,
    `- **Exporté le :** ${new Date().toLocaleDateString('fr-FR')}`,
    '',
  ];
  if (project.description) {
    lines.push('## Description', '', project.description, '');
  }
  lines.push('## Décisions', '');
  if (decisions.length === 0) {
    lines.push('_Aucune décision enregistrée._', '');
  } else {
    for (const d of decisions) {
      lines.push(`### ${d.question} (${d.status})`, '');
      lines.push(`- **Choix retenu :** ${d.choice}`);
      if (d.reasoning) lines.push(`- **Raisonnement :** ${d.reasoning}`);
      if (d.alternatives.length > 0) lines.push(`- **Alternatives :** ${d.alternatives.join(' ; ')}`);
      if (d.consequences.length > 0) lines.push(`- **Conséquences :** ${d.consequences.join(' ; ')}`);
      lines.push('');
    }
  }
  lines.push('## Connaissances', '');
  for (const k of knowledge) {
    lines.push(`- **[${KNOWLEDGE_CATEGORY_LABELS[k.category]} · ${k.status}] ${k.title}** — ${k.body}`);
  }
  lines.push('', '## Questions ouvertes', '');
  for (const q of questions) {
    lines.push(`- [${q.status === 'Answered' ? 'x' : ' '}] ${q.question}`);
  }
  lines.push('', '## Documents de référence', '');
  for (const doc of docs) {
    const active = db.document_versions.find((v) => v.id === doc.current_version_id);
    if (active) {
      lines.push(`### ${doc.title} (v${active.version_number})`, '', active.content, '');
    }
  }
  return lines.join('\n');
}
