import type { SyntheticPatientRecord } from '@/types/professionalPreview';

export const MASKED_TCKN_REGEX = /^\d{3}\*{6}\d{2}$/;
const ISO_DATE_REGEX = /^(\d{4})-(\d{2})-(\d{2})$/;
const PLAIN_TCKN_REGEX = /^\d{11}$/;

const TURKISH_CHAR_MAP: Record<string, string> = {
  ç: 'c',
  ğ: 'g',
  ı: 'i',
  i: 'i',
  ö: 'o',
  ş: 's',
  ü: 'u',
};

export const MIN_PREVIEW_ALPHANUMERIC_LENGTH = 2;
export const MAX_PREVIEW_SEARCH_LENGTH = 60;
const ALLOWED_SEARCH_CHARS_REGEX = /^[a-zA-ZçÇğĞıİöÖşŞüÜ0-9\s*-]+$/;
const ALPHANUMERIC_CHAR_REGEX = /[a-zA-ZçÇğĞıİöÖşŞüÜ0-9]/g;

export type PreviewSearchValidationResult =
  | { readonly valid: true; readonly normalizedQuery: string }
  | {
      readonly valid: false;
      readonly reason: 'invalid-chars' | 'too-long' | 'too-short';
      readonly message: string;
    };

export function validateProfessionalPreviewSearchQuery(
  rawQuery: string,
): PreviewSearchValidationResult {
  const trimmed = rawQuery.trim().normalize('NFC');
  if (trimmed.length === 0) {
    return { valid: true, normalizedQuery: '' };
  }

  if (!ALLOWED_SEARCH_CHARS_REGEX.test(trimmed)) {
    return {
      valid: false,
      reason: 'invalid-chars',
      message:
        'Yalnızca harf, rakam, boşluk, tire (-) ve maskeli TCKN için yıldız (*) kullanabilirsiniz.',
    };
  }

  if (trimmed.length > MAX_PREVIEW_SEARCH_LENGTH) {
    return {
      valid: false,
      reason: 'too-long',
      message: `Arama metni en fazla ${MAX_PREVIEW_SEARCH_LENGTH} karakter olabilir.`,
    };
  }

  const alphanumericMatches = trimmed.match(ALPHANUMERIC_CHAR_REGEX);
  const alphanumericCount = alphanumericMatches ? alphanumericMatches.length : 0;
  if (alphanumericCount < MIN_PREVIEW_ALPHANUMERIC_LENGTH) {
    return {
      valid: false,
      reason: 'too-short',
      message: `Arama yapmak için en az ${MIN_PREVIEW_ALPHANUMERIC_LENGTH} harf veya rakam girin.`,
    };
  }

  return { valid: true, normalizedQuery: trimmed };
}

export function isValidMaskedTckn(value: string): boolean {
  return MASKED_TCKN_REGEX.test(value);
}

export function isPlainTcknQuery(rawQuery: string): boolean {
  const compact = rawQuery.replace(/[\s-]/g, '');
  return PLAIN_TCKN_REGEX.test(compact);
}

export function normalizeTurkishSearchText(input: string): string {
  return input
    .trim()
    .toLocaleLowerCase('tr-TR')
    .replace(/\u0307/g, '')
    .replace(/[çğıiöşü]/g, (char) => TURKISH_CHAR_MAP[char] ?? char)
    .replace(/\s+/g, ' ');
}

export function parseIsoCalendarDate(
  dateOfBirth: string,
): { year: number; month: number; day: number } | null {
  const match = ISO_DATE_REGEX.exec(dateOfBirth.trim());
  if (!match) {
    return null;
  }

  const year = Number(match[1]);
  const month = Number(match[2]);
  const day = Number(match[3]);

  if (month < 1 || month > 12 || day < 1 || day > 31) {
    return null;
  }

  const candidate = new Date(Date.UTC(year, month - 1, day));
  if (
    candidate.getUTCFullYear() !== year ||
    candidate.getUTCMonth() !== month - 1 ||
    candidate.getUTCDate() !== day
  ) {
    return null;
  }

  return { year, month, day };
}

export function calculateAge(dateOfBirth: string, referenceDate: Date = new Date()): number | null {
  const parsed = parseIsoCalendarDate(dateOfBirth);
  if (!parsed) {
    return null;
  }

  const refYear = referenceDate.getFullYear();
  const refMonth = referenceDate.getMonth() + 1;
  const refDay = referenceDate.getDate();

  let age = refYear - parsed.year;
  if (refMonth < parsed.month || (refMonth === parsed.month && refDay < parsed.day)) {
    age -= 1;
  }

  return age >= 0 ? age : null;
}

export function formatTurkishDate(dateOfBirth: string): string {
  const parsed = parseIsoCalendarDate(dateOfBirth);
  if (!parsed) {
    return 'Geçersiz tarih';
  }

  const day = String(parsed.day).padStart(2, '0');
  const month = String(parsed.month).padStart(2, '0');
  return `${day}.${month}.${parsed.year}`;
}

export function getInitials(fullName: string): string {
  const parts = fullName.trim().split(/\s+/).filter(Boolean);
  if (parts.length === 0) {
    return '?';
  }
  if (parts.length === 1) {
    return parts[0].slice(0, 2).toLocaleUpperCase('tr-TR');
  }
  return `${parts[0][0]}${parts[parts.length - 1][0]}`.toLocaleUpperCase('tr-TR');
}

export function listActiveSyntheticPatients(
  records: readonly SyntheticPatientRecord[],
): SyntheticPatientRecord[] {
  return records.filter((record) => record.status === 'active');
}

export function getActiveSyntheticPatientById(
  id: string,
  records: readonly SyntheticPatientRecord[],
): SyntheticPatientRecord | null {
  const trimmedId = id.trim();
  if (!trimmedId) {
    return null;
  }

  const found = records.find((record) => record.id === trimmedId && record.status === 'active');
  return found ?? null;
}

export function searchActiveSyntheticPatients(
  rawQuery: string,
  records: readonly SyntheticPatientRecord[],
): SyntheticPatientRecord[] {
  const activePatients = listActiveSyntheticPatients(records);
  const trimmed = rawQuery.trim();

  if (!trimmed) {
    return activePatients;
  }

  if (isPlainTcknQuery(trimmed)) {
    return [];
  }

  const compactQuery = trimmed.replace(/\s+/g, '');
  const normalizedQuery = normalizeTurkishSearchText(trimmed);
  const queryTokens = normalizedQuery.split(' ').filter(Boolean);

  return activePatients.filter((patient) => {
    const normalizedName = normalizeTurkishSearchText(patient.fullName);
    const matchesAllNameTokens =
      queryTokens.length > 0 && queryTokens.every((token) => normalizedName.includes(token));

    const matchesVisibleMaskedTckn = patient.maskedTckn.includes(compactQuery);

    return matchesAllNameTokens || matchesVisibleMaskedTckn;
  });
}
