// Pairs the documents a model found in a file with the documents that really are in it, and scores each pair.
// A predicted document counts as the true one when their real pages overlap by at least half (Jaccard); noise pages
// (cover, blank, terms) belong to no document and are ignored on both sides. Pure functions, shared with the command line later.
import { scoreDoc, type DocScore, type ExpectedDoc, type ModelReply } from './score';

export interface TruthDoc extends ExpectedDoc { page_range: [number, number] }
export interface PredictedDoc { pages: number[]; output: ModelReply | null; error?: string }
export interface DocOutcome {
  truth_index: number;
  /** index into the predicted list, or null when no predicted document matched (a missed document) */
  predicted_index: number | null;
  score: DocScore | null;
  required_fields: number;
}
export interface AlignResult {
  docs: DocOutcome[];
  truth_docs: number;
  matched: number;
  missed: number;
  /** predicted documents that match no true document: junk transactions a user would have to delete */
  extra: number;
  noise_only: number;
  failed: number;
}

const range = (r: [number, number]) => Array.from({ length: r[1] - r[0] + 1 }, (_, i) => r[0] + i);
const jaccard = (a: number[], b: number[]) => { const A = new Set(a); const i = b.filter(x => A.has(x)).length; return i / (A.size + b.length - i); };
export const requiredFieldCount = (d: ExpectedDoc) => d.fields.filter(f => !f.optional && f.key !== 'period').length;

export function alignDocuments(truth: TruthDoc[], predicted: PredictedDoc[], noisePages: number[] = []): AlignResult {
  const noise = new Set(noisePages);
  const real = predicted.map(p => p.pages.filter(x => !noise.has(x)));
  const pairs: { ti: number; pi: number; j: number }[] = [];
  truth.forEach((d, ti) => real.forEach((pages, pi) => { if (!pages.length) return; const j = jaccard(range(d.page_range), pages); if (j >= 0.5) pairs.push({ ti, pi, j }); }));
  pairs.sort((a, b) => b.j - a.j);
  const usedT = new Set<number>(); const usedP = new Set<number>(); const match = new Map<number, number>();
  for (const p of pairs) if (!usedT.has(p.ti) && !usedP.has(p.pi)) { usedT.add(p.ti); usedP.add(p.pi); match.set(p.ti, p.pi); }
  const docs: DocOutcome[] = truth.map((d, ti) => {
    const pi = match.get(ti) ?? null; const out = pi === null ? null : predicted[pi].output;
    return { truth_index: ti, predicted_index: pi, score: out ? scoreDoc(d, out) : null, required_fields: requiredFieldCount(d) };
  });
  return {
    docs, truth_docs: truth.length, matched: match.size, missed: truth.length - match.size,
    extra: real.filter((pages, pi) => pages.length > 0 && !usedP.has(pi)).length,
    noise_only: real.filter(pages => pages.length === 0).length,
    failed: predicted.filter((p, pi) => real[pi].length > 0 && !p.output).length,
  };
}
