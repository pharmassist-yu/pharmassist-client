// Spike P-19a (SCRUM-122): vocabulary for the Turkish speech recognition feasibility study.
// Names come from samples/sample_documents.csv in pharmassist-data (S01-S16) and their active ingredients.
// Local, hard-coded list only. This is not the backend medication search.

export type VocabularyEntry = {
  id: string;
  /** Canonical name shown to the user. */
  name: string;
  kind: 'brand' | 'ingredient' | 'decoy';
  /** Other spoken or written forms that count as a correct hit (Turkish and foreign readings). */
  aliases?: string[];
};

export const SPEECH_VOCABULARY: VocabularyEntry[] = [
  { id: 'parol', name: 'Parol', kind: 'brand' },
  { id: 'parol-plus', name: 'Parol Plus', kind: 'brand' },
  { id: 'parol-k', name: 'Parol-K', kind: 'brand', aliases: ['parol ka', 'parol k'] },
  { id: 'augmentin', name: 'Augmentin', kind: 'brand', aliases: ['ogmentin', 'augmentin bid'] },
  { id: 'pedifen', name: 'Pedifen', kind: 'brand', aliases: ['pedifen cold flu'] },
  { id: 'abilify', name: 'Abilify', kind: 'brand', aliases: ['abilifay', 'abilifi'] },
  { id: 'klacid', name: 'Klacid', kind: 'brand', aliases: ['klasid', 'klakid'] },
  { id: 'parasetamol', name: 'Parasetamol', kind: 'ingredient' },
  { id: 'ibuprofen', name: 'İbuprofen', kind: 'ingredient' },
  { id: 'amoksisilin', name: 'Amoksisilin', kind: 'ingredient' },
  { id: 'klavulanik-asit', name: 'Klavulanik asit', kind: 'ingredient' },
  { id: 'klaritromisin', name: 'Klaritromisin', kind: 'ingredient' },
  { id: 'aripiprazol', name: 'Aripiprazol', kind: 'ingredient' },
  { id: 'psodoefedrin', name: 'Psödoefedrin', kind: 'ingredient' },
  { id: 'klorfeniramin', name: 'Klorfeniramin', kind: 'ingredient' },
];

/**
 * Names that are NOT in the sample dataset. They test the "no match / uncertain" path.
 * Keep them out of the match list given to the matcher.
 */
export const DECOY_NAMES: string[] = ['Majezik', 'Nurofen', 'Arveles', 'Cipralex'];

/** Short phrases for `contextualStrings` (iOS/Android hint). Brands and ingredients only. */
export const CONTEXTUAL_STRINGS: string[] = SPEECH_VOCABULARY.flatMap((entry) => [
  entry.name,
  ...(entry.aliases ?? []),
]);
