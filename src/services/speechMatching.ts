// Spike P-19a (SCRUM-122): Turkish-aware normalization and fuzzy matching of recognized text.
// No imports on purpose, so spike/speech-eval can load it directly under Node.

/** Lowercase using Turkish rules (İ -> i, I -> ı), drop diacritics, ı -> i, remove punctuation. */
export function normalizeTurkish(input: string): string {
  return input
    .replace(/İ/g, 'i')
    .replace(/I/g, 'ı')
    .toLowerCase()
    .replace(/ı/g, 'i')
    .normalize('NFD')
    .replace(/[̀-ͯ]/g, '')
    .replace(/[^a-z0-9\s]/g, ' ')
    .replace(/\s+/g, ' ')
    .trim();
}

export function levenshtein(a: string, b: string): number {
  if (a === b) return 0;
  if (a.length === 0) return b.length;
  if (b.length === 0) return a.length;
  let prev = Array.from({ length: b.length + 1 }, (_, i) => i);
  for (let i = 1; i <= a.length; i += 1) {
    const curr = [i];
    for (let j = 1; j <= b.length; j += 1) {
      const cost = a[i - 1] === b[j - 1] ? 0 : 1;
      curr[j] = Math.min(prev[j] + 1, curr[j - 1] + 1, prev[j - 1] + cost);
    }
    prev = curr;
  }
  return prev[b.length];
}

/** Character error rate on normalized text. 0 is perfect; can exceed 1. */
export function characterErrorRate(expected: string, actual: string): number {
  const e = normalizeTurkish(expected);
  const a = normalizeTurkish(actual);
  if (e.length === 0) return a.length === 0 ? 0 : 1;
  return levenshtein(e, a) / e.length;
}

/** True when the normalized transcript contains the normalized expected name as a whole word sequence. */
export function containsName(transcript: string, name: string): boolean {
  const t = ` ${normalizeTurkish(transcript)} `;
  const n = normalizeTurkish(name);
  return n.length > 0 && t.includes(` ${n} `);
}

export type MatchCandidate = { id: string; name: string; aliases?: string[] };
export type MatchResult = { id: string; name: string; score: number; matchedText: string };

/**
 * Rank candidates for a transcript. Score is 1 - (edit distance / longest length) between a candidate
 * form and the best-aligned word window of the transcript, so 1 is exact and 0 is unrelated.
 */
export function rankMatches(transcript: string, candidates: MatchCandidate[]): MatchResult[] {
  const words = normalizeTurkish(transcript).split(' ').filter(Boolean);
  if (words.length === 0) return [];
  const results: MatchResult[] = [];
  for (const candidate of candidates) {
    let best: MatchResult | null = null;
    for (const form of [candidate.name, ...(candidate.aliases ?? [])]) {
      const target = normalizeTurkish(form);
      const size = target.split(' ').length;
      for (let n = Math.max(1, size - 1); n <= size + 1; n += 1) {
        for (let start = 0; start + n <= words.length; start += 1) {
          const window = words.slice(start, start + n).join(' ');
          const longest = Math.max(window.length, target.length);
          const score = 1 - levenshtein(window, target) / longest;
          if (!best || score > best.score) {
            best = { id: candidate.id, name: candidate.name, score, matchedText: window };
          }
        }
      }
    }
    if (best) results.push(best);
  }
  return results.sort((x, y) => y.score - x.score);
}

/** Below this score the PoC treats the result as "no match / uncertain". Tune from the study results. */
export const UNCERTAIN_THRESHOLD = 0.7;
