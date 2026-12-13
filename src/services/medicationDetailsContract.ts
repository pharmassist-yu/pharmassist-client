import type {
  MedicationTag,
  MedicationTagIcon,
  MedicationTagTone,
} from '@/services/medicationSearch';

export type VerificationStatus = 'verified' | 'unverified' | 'missing';
export type SourceVerificationStatus = Exclude<VerificationStatus, 'missing'>;

export interface MedicationFieldVerification {
  name: VerificationStatus;
  pharmaceuticalForm: VerificationStatus;
  routeOfAdministration: VerificationStatus;
}

export interface MedicationActiveIngredient {
  name: string;
  strength: string | null;
  verificationStatus: VerificationStatus;
}

export interface MedicationDosageInfo {
  commonDose: string | null;
  frequency: string | null;
  maxDailyDose: string | null;
}

export interface MedicationSourceReference {
  id: string;
  title: string;
  publisher?: string;
  documentType: string;
  referenceCode?: string;
  lastUpdated?: string;
  url?: string;
  verificationStatus: SourceVerificationStatus;
}

export interface MedicationDetails {
  id: string;
  name: string;
  verificationStatus: VerificationStatus;
  fieldVerification: MedicationFieldVerification;
  activeIngredients: MedicationActiveIngredient[];
  pharmaceuticalForm: string | null;
  routeOfAdministration: string | null;
  overview: string | null;
  dosage: MedicationDosageInfo | null;
  commonSideEffects: string[] | null;
  precautions: string[] | null;
  tags: MedicationTag[];
  sources: MedicationSourceReference[];
}

export class MedicationDetailsContractError extends Error {
  constructor(message: string) {
    super(message);
    this.name = 'MedicationDetailsContractError';
  }
}

type UnknownRecord = Record<string, unknown>;

const MEDICATION_ID_PATTERN = /^[1-9][0-9]{0,17}$/;
const VALID_TAG_TONES = new Set<MedicationTagTone>(['primary', 'success', 'neutral']);
const VALID_TAG_ICONS = new Set<MedicationTagIcon>([
  'pill',
  'thermometer',
  'shield-outline',
  'heart-outline',
  'water-outline',
  'leaf',
]);

export function isValidMedicationId(rawId: string): boolean {
  return MEDICATION_ID_PATTERN.test(rawId.trim());
}

export function getSafeSourceUrl(rawUrl?: string): string | null {
  if (!rawUrl) {
    return null;
  }

  try {
    const parsed = new URL(rawUrl.trim());
    if (parsed.protocol === 'https:' || parsed.protocol === 'http:') {
      return parsed.toString();
    }
    return null;
  } catch {
    return null;
  }
}

function isPlainObject(value: unknown): value is UnknownRecord {
  return typeof value === 'object' && value !== null && !Array.isArray(value);
}

function fail(message: string): never {
  throw new MedicationDetailsContractError(message);
}

function readRequiredString(value: unknown, fieldName: string): string {
  if (typeof value !== 'string') {
    fail(`Field "${fieldName}" must be a non-empty string.`);
  }
  const trimmed = value.trim();
  if (trimmed.length === 0) {
    fail(`Field "${fieldName}" must not be empty.`);
  }
  return trimmed;
}

function readRequiredIdentifier(value: unknown, fieldName: string): string {
  if (typeof value === 'string') {
    const trimmed = value.trim();
    if (trimmed.length > 0) {
      return trimmed;
    }
  }
  if (typeof value === 'number' && Number.isSafeInteger(value) && value >= 0) {
    return String(value);
  }
  fail(`Field "${fieldName}" must be a non-empty identifier.`);
}

function readNullableString(value: unknown, fieldName: string): string | null {
  if (value === null || value === undefined) {
    return null;
  }
  if (typeof value !== 'string') {
    fail(`Nullable field "${fieldName}" must be a string or null.`);
  }
  const trimmed = value.trim();
  return trimmed.length > 0 ? trimmed : null;
}

function readOptionalString(value: unknown, fieldName: string): string | undefined {
  const normalized = readNullableString(value, fieldName);
  return normalized ?? undefined;
}

function parseVerificationStatus(value: unknown, fieldName: string): VerificationStatus {
  if (value === 'verified' || value === 'unverified' || value === 'missing') {
    return value;
  }
  fail(`Field "${fieldName}" has invalid verification status.`);
}

function parseSourceVerificationStatus(
  value: unknown,
  fieldName: string,
): SourceVerificationStatus {
  if (value === 'verified' || value === 'unverified') {
    return value;
  }
  fail(`Field "${fieldName}" has invalid source verification status.`);
}

function parseFieldVerification(raw: unknown): MedicationFieldVerification {
  if (!isPlainObject(raw)) {
    fail('Field "fieldVerification" must be an object.');
  }

  return {
    name: parseVerificationStatus(raw.name, 'fieldVerification.name'),
    pharmaceuticalForm: parseVerificationStatus(
      raw.pharmaceuticalForm,
      'fieldVerification.pharmaceuticalForm',
    ),
    routeOfAdministration: parseVerificationStatus(
      raw.routeOfAdministration,
      'fieldVerification.routeOfAdministration',
    ),
  };
}

function parseActiveIngredients(raw: unknown): MedicationActiveIngredient[] {
  if (!Array.isArray(raw)) {
    fail('Field "activeIngredients" must be an array.');
  }

  return raw.map((entry, index) => {
    if (!isPlainObject(entry)) {
      fail(`Active ingredient at index ${index} must be an object.`);
    }

    return {
      name: readRequiredString(entry.name, `activeIngredients[${index}].name`),
      strength: readNullableString(entry.strength, `activeIngredients[${index}].strength`),
      verificationStatus: parseVerificationStatus(
        entry.verificationStatus,
        `activeIngredients[${index}].verificationStatus`,
      ),
    };
  });
}

function parseDosage(raw: unknown): MedicationDosageInfo | null {
  if (raw === null || raw === undefined) {
    return null;
  }
  if (!isPlainObject(raw)) {
    fail('Field "dosage" must be an object or null.');
  }

  const commonDose = readNullableString(raw.commonDose, 'dosage.commonDose');
  const frequency = readNullableString(raw.frequency, 'dosage.frequency');
  const maxDailyDose = readNullableString(raw.maxDailyDose, 'dosage.maxDailyDose');

  if (commonDose === null && frequency === null && maxDailyDose === null) {
    return null;
  }

  return {
    commonDose,
    frequency,
    maxDailyDose,
  };
}

function parseNullableStringList(raw: unknown, fieldName: string): string[] | null {
  if (raw === null || raw === undefined) {
    return null;
  }
  if (!Array.isArray(raw)) {
    fail(`Field "${fieldName}" must be an array of strings or null.`);
  }

  return raw.map((entry, index) => readRequiredString(entry, `${fieldName}[${index}]`));
}

function parseTags(raw: unknown): MedicationTag[] {
  if (!Array.isArray(raw)) {
    fail('Field "tags" must be an array.');
  }

  return raw.map((entry, index) => {
    if (!isPlainObject(entry)) {
      fail(`Tag at index ${index} must be an object.`);
    }

    const label = readRequiredString(entry.label, `tags[${index}].label`);
    if (typeof entry.tone !== 'string' || !VALID_TAG_TONES.has(entry.tone as MedicationTagTone)) {
      fail(`Tag at index ${index} has invalid tone.`);
    }
    if (typeof entry.icon !== 'string' || !VALID_TAG_ICONS.has(entry.icon as MedicationTagIcon)) {
      fail(`Tag at index ${index} has invalid icon.`);
    }

    return {
      label,
      tone: entry.tone as MedicationTagTone,
      icon: entry.icon as MedicationTagIcon,
    };
  });
}

function parseSources(raw: unknown): MedicationSourceReference[] {
  if (!Array.isArray(raw)) {
    fail('Field "sources" must be an array.');
  }

  const seenSourceIds = new Set<string>();
  return raw.map((entry, index) => {
    if (!isPlainObject(entry)) {
      fail(`Source reference at index ${index} must be an object.`);
    }

    const id = readRequiredIdentifier(entry.id, `sources[${index}].id`);
    if (seenSourceIds.has(id)) {
      fail(`Duplicate source reference ID "${id}" returned in medication details.`);
    }
    seenSourceIds.add(id);

    const title = readRequiredString(entry.title, `sources[${index}].title`);
    const publisher = readOptionalString(entry.publisher, `sources[${index}].publisher`);
    const documentType = readRequiredString(entry.documentType, `sources[${index}].documentType`);
    const referenceCode = readOptionalString(
      entry.referenceCode,
      `sources[${index}].referenceCode`,
    );
    const lastUpdated = readOptionalString(entry.lastUpdated, `sources[${index}].lastUpdated`);
    const url = readOptionalString(entry.url, `sources[${index}].url`);
    const verificationStatus = parseSourceVerificationStatus(
      entry.verificationStatus,
      `sources[${index}].verificationStatus`,
    );

    return {
      id,
      title,
      ...(publisher ? { publisher } : {}),
      documentType,
      ...(referenceCode ? { referenceCode } : {}),
      ...(lastUpdated ? { lastUpdated } : {}),
      ...(url ? { url } : {}),
      verificationStatus,
    };
  });
}

export function parseMedicationDetailsResponse(
  rawData: unknown,
  requestedId: string,
): MedicationDetails {
  if (!isPlainObject(rawData)) {
    fail('Medication details response payload must be an object.');
  }

  const id = readRequiredIdentifier(rawData.id, 'id');
  if (id !== requestedId) {
    fail(`Medication details ID mismatch: expected "${requestedId}", received "${id}".`);
  }

  const name = readRequiredString(rawData.name, 'name');
  const verificationStatus = parseVerificationStatus(
    rawData.verificationStatus,
    'verificationStatus',
  );
  const fieldVerification = parseFieldVerification(rawData.fieldVerification);
  const activeIngredients = parseActiveIngredients(rawData.activeIngredients);
  const pharmaceuticalForm = readNullableString(rawData.pharmaceuticalForm, 'pharmaceuticalForm');
  const routeOfAdministration = readNullableString(
    rawData.routeOfAdministration,
    'routeOfAdministration',
  );

  // Never present a missing value as verified.
  if (pharmaceuticalForm === null && fieldVerification.pharmaceuticalForm === 'verified') {
    fail('Missing "pharmaceuticalForm" cannot have "verified" field status.');
  }
  if (routeOfAdministration === null && fieldVerification.routeOfAdministration === 'verified') {
    fail('Missing "routeOfAdministration" cannot have "verified" field status.');
  }

  const overview = readNullableString(rawData.overview, 'overview');
  const dosage = parseDosage(rawData.dosage);
  const commonSideEffects = parseNullableStringList(rawData.commonSideEffects, 'commonSideEffects');
  const precautions = parseNullableStringList(rawData.precautions, 'precautions');
  const tags = parseTags(rawData.tags);
  const sources = parseSources(rawData.sources);

  return {
    id,
    name,
    verificationStatus,
    fieldVerification,
    activeIngredients,
    pharmaceuticalForm,
    routeOfAdministration,
    overview,
    dosage,
    commonSideEffects,
    precautions,
    tags,
    sources,
  };
}

export type MedicationDetailsHttpErrorClassification =
  { kind: 'notFound' } | { kind: 'invalidId' } | { kind: 'error'; userMessage: string };

interface BackendDetailsErrorPayload {
  code?: string;
}

function extractBackendErrorCode(data: unknown): string | undefined {
  if (!isPlainObject(data)) {
    return undefined;
  }
  const record = data as BackendDetailsErrorPayload;
  return typeof record.code === 'string' && record.code.trim().length > 0
    ? record.code.trim()
    : undefined;
}

export function classifyMedicationDetailsHttpError(
  status: number | undefined,
  data: unknown,
): MedicationDetailsHttpErrorClassification {
  const backendCode = extractBackendErrorCode(data);

  // Only treat 404 as a missing medication when the backend explicitly returns MEDICATION_NOT_FOUND.
  // Generic/proxy 404s (e.g. misconfigured URL or undeployed route) must stay retryable errors.
  if (status === 404 && backendCode === 'MEDICATION_NOT_FOUND') {
    return { kind: 'notFound' };
  }

  if (status === 400 && backendCode === 'INVALID_MEDICATION_ID') {
    return { kind: 'invalidId' };
  }

  if (status === 404) {
    return {
      kind: 'error',
      userMessage:
        'İlaç detay servisi uç noktasına ulaşılamadı (404). Lütfen daha sonra tekrar deneyin.',
    };
  }

  if (status === 401) {
    return {
      kind: 'error',
      userMessage: 'Oturum doğrulaması başarısız oldu. Lütfen yeniden giriş yapın.',
    };
  }

  if (status === 403) {
    return {
      kind: 'error',
      userMessage: 'Bu işlem için yetkiniz bulunmuyor (403).',
    };
  }

  if (status === 429) {
    return {
      kind: 'error',
      userMessage: 'Çok fazla istek gönderildi. Lütfen kısa bir süre sonra tekrar deneyin.',
    };
  }

  if (status === 503 || backendCode === 'DETAILS_UNAVAILABLE') {
    return {
      kind: 'error',
      userMessage: 'İlaç detay hizmeti şu anda kullanılamıyor. Lütfen daha sonra tekrar deneyin.',
    };
  }

  if (status !== undefined && status >= 500) {
    return {
      kind: 'error',
      userMessage: 'Sunucu tarafında geçici bir sorun oluştu. Lütfen daha sonra tekrar deneyin.',
    };
  }

  return {
    kind: 'error',
    userMessage: 'İlaç detayları şu anda yüklenemiyor. Lütfen tekrar deneyin.',
  };
}
