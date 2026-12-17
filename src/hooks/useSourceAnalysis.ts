import { useCallback, useState } from 'react';
import { cmdRecordAIProposals } from '../domain/store';
import type { AIProposalContent, AIProposalTaskType, MemoryDatabase, Source } from '../domain/types';
import { requestSourceExtraction } from '../services/aiClient';

interface UseSourceAnalysisOptions {
  db: MemoryDatabase;
  onUpdateDb: (next: MemoryDatabase) => void;
  onOpenProposals: () => void;
  onNotify: (message: string, tone?: 'info' | 'error') => void;
}

export function useSourceAnalysis({
  db,
  onUpdateDb,
  onOpenProposals,
  onNotify,
}: UseSourceAnalysisOptions) {
  const [analyzingSourceId, setAnalyzingSourceId] = useState<string | null>(null);

  const analyzeSource = useCallback(
    async (source: Source, targetProjectId: string | null) => {
      setAnalyzingSourceId(source.id);
      try {
        const result = await requestSourceExtraction(db, source, targetProjectId);
        const items: Array<{
          task_type: AIProposalTaskType;
          content: AIProposalContent;
          source_refs: Array<{ source_id: string; chunk_id: string; quote: string }>;
        }> = [];

        for (const cand of result.candidates) {
          const refs = cand.source_refs.map((r) => ({
            source_id: r.source_id,
            chunk_id: r.chunk_id,
            quote: r.quote,
          }));

          if (cand.kind === 'decision') {
            items.push({
              task_type: 'extract_decision',
              content: {
                kind: 'decision',
                question: cand.question,
                context: cand.context,
                choice: cand.choice,
                reasoning: cand.reasoning,
                alternatives: cand.alternatives,
                consequences: cand.consequences,
              },
              source_refs: refs,
            });
          } else if (cand.kind === 'knowledge_item') {
            items.push({
              task_type: 'extract_knowledge',
              content: {
                kind: 'knowledge_item',
                category: cand.category,
                title: cand.title,
                body: cand.body,
              },
              source_refs: refs,
            });
          } else if (cand.kind === 'open_question') {
            items.push({
              task_type: 'extract_open_question',
              content: {
                kind: 'open_question',
                question: cand.question,
                context: cand.context,
              },
              source_refs: refs,
            });
          }
        }

        if (!targetProjectId && result.suggested_projects.length > 0) {
          items.push({
            task_type: 'classify_source',
            content: {
              kind: 'classification',
              source_id: source.id,
              suggested_projects: result.suggested_projects,
            },
            source_refs: [],
          });
        }

        const defaultProjectForProposals =
          targetProjectId ?? result.suggested_projects[0]?.project_id ?? null;

        const rec = cmdRecordAIProposals(db, {
          source_id: source.id,
          project_id: defaultProjectForProposals,
          provider: result.provider,
          model: result.model,
          prompt_version: result.prompt_version,
          generated_at: result.generated_at,
          items,
        });

        if (!rec.ok) {
          onNotify(rec.error.message, 'error');
          return;
        }

        onUpdateDb(rec.data.db);
        const totalRejected = result.rejected_unanchored_count + rec.data.rejected_unanchored;
        if (rec.data.proposals.length === 0) {
          onNotify(
            totalRejected > 0
              ? `Aucune proposition retenue (${totalRejected} extrait(s) non vérifiable(s) écarté(s)).`
              : 'Aucun élément structuré détecté dans cette source.',
          );
        } else {
          onNotify(
            `${rec.data.proposals.length} proposition(s) sourcée(s) prête(s) à valider${
              totalRejected > 0 ? ` (${totalRejected} non ancrée(s) écartée(s))` : ''
            }.`,
          );
          onOpenProposals();
        }
      } catch (err) {
        onNotify(
          err instanceof Error ? err.message : 'Erreur lors de l’analyse IA.',
          'error',
        );
      } finally {
        setAnalyzingSourceId(null);
      }
    },
    [db, onUpdateDb, onOpenProposals, onNotify],
  );

  return {
    analyzingSourceId,
    analyzeSource,
  };
}
