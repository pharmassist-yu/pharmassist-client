export const MIN_SEARCH_LETTER_COUNT = 2;
export const MAX_SEARCH_QUERY_LENGTH = 100;

export type SearchValidationErrorReason =
  'empty' | 'too-short' | 'too-long' | 'invalid-chars' | 'digits-only';

export type SearchValidationResult =
  | { valid: true; normalizedQuery: string }
  | { valid: false; reason: SearchValidationErrorReason; message: string };

const ALLOWED_QUERY_PATTERN = /^[a-zA-Z0-9çğıöşüÇĞİÖŞÜ\s./+\-(),%&]+$/;
const LETTER_CHAR_PATTERN = /[a-zA-ZçğıöşüÇĞİÖŞÜ]/g;
const DIGIT_CHAR_PATTERN = /[0-9]/;

export function normalizeSearchInput(raw: string): string {
  return raw.trim().replace(/\s+/g, ' ');
}

function countLetterChars(text: string): number {
  return (text.match(LETTER_CHAR_PATTERN) ?? []).length;
}

/**
 * Converts Turkish text into a lowercase, diacritic-folded form so searches like
 * "ibuprofen" / "İbuprofen" or "surup" / "Şurup" match reliably.
 */
export function toSearchableText(text: string): string {
  return normalizeSearchInput(text)
    .toLocaleLowerCase('tr-TR')
    .replace(/ı/g, 'i')
    .replace(/ğ/g, 'g')
    .replace(/ü/g, 'u')
    .replace(/ş/g, 's')
    .replace(/ö/g, 'o')
    .replace(/ç/g, 'c')
    .normalize('NFD')
    .replace(/[\u0300-\u036f]/g, '');
}

export function validateMedicationSearchQuery(raw: string): SearchValidationResult {
  const normalizedQuery = normalizeSearchInput(raw);

  if (normalizedQuery.length === 0) {
    return {
      valid: false,
      reason: 'empty',
      message: 'Aramak istediğiniz ilaç adını veya etken maddeyi girin.',
    };
  }

  if (!ALLOWED_QUERY_PATTERN.test(normalizedQuery)) {
    return {
      valid: false,
      reason: 'invalid-chars',
      message: 'Geçersiz karakter bulunuyor. Yalnızca harf, rakam ve temel işaretler kullanın.',
    };
  }

  if (normalizedQuery.length > MAX_SEARCH_QUERY_LENGTH) {
    return {
      valid: false,
      reason: 'too-long',
      message: `Arama metni en fazla ${MAX_SEARCH_QUERY_LENGTH} karakter olabilir.`,
    };
  }

  const letterCount = countLetterChars(normalizedQuery);

  if (letterCount === 0 && DIGIT_CHAR_PATTERN.test(normalizedQuery)) {
    return {
      valid: false,
      reason: 'digits-only',
      message: `Sadece rakamla arama yapılamaz. En az ${MIN_SEARCH_LETTER_COUNT} harf girin.`,
    };
  }

  if (letterCount < MIN_SEARCH_LETTER_COUNT) {
    return {
      valid: false,
      reason: 'too-short',
      message: `Arama yapmak için en az ${MIN_SEARCH_LETTER_COUNT} harf girin.`,
    };
  }

  return { valid: true, normalizedQuery };
}
