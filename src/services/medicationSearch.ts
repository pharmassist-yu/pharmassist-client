import { ApiError, apiRequest } from '@/services/api';
import {
  MAX_SEARCH_QUERY_LENGTH,
  MIN_SEARCH_LETTER_COUNT,
  validateMedicationSearchQuery,
} from '@/services/medicationSearchValidation';

export type MedicationSearchFilter = 'name' | 'activeIngredient';
export type MedicationSortOption = 'relevance' | 'nameAsc' | 'nameDesc';
export type MedicationTagTone = 'primary' | 'success' | 'neutral';
export type MedicationTagIcon =
  'pill' | 'thermometer' | 'shield-outline' | 'heart-outline' | 'water-outline' | 'leaf';

export interface MedicationTag {
  label: string;
  tone: MedicationTagTone;
  icon: MedicationTagIcon;
}

export interface MedicationSearchItem {
  id: string;
  name: string;
  activeIngredients: string[];
  strength?: string;
  pharmaceuticalForm?: string;
  summary?: string;
  tags?: MedicationTag[];
}

export interface MedicationSearchParams {
  query: string;
  filter?: MedicationSearchFilter;
  sortBy?: MedicationSortOption;
  signal?: AbortSignal;
}

export interface MedicationSearchResult {
  items: MedicationSearchItem[];
  totalCount: number;
  query: string;
  filter: MedicationSearchFilter;
  sortBy: MedicationSortOption;
}

export const QUICK_SEARCH_EXAMPLES: Record<MedicationSearchFilter, readonly string[]> = {
  name: ['Parol', 'Augmentin', 'Pedifen', 'Arveles', 'Abilify'],
  activeIngredient: ['Parasetamol', 'İbuprofen', 'Amoksisilin', 'Aripiprazol', 'Salbutamol'],
};

const MEDICATION_SEARCH_ENDPOINT = '/api/medications/search';
const MEDICATION_SEARCH_TIMEOUT_MS = 10000;

export class SearchAbortedError extends Error {
  constructor() {
    super('Medication search request was aborted.');
    this.name = 'SearchAbortedError';
  }
}

export class MedicationSearchValidationError extends Error {
  readonly userMessage: string;

  constructor(userMessage: string) {
    super(userMessage);
    this.name = 'MedicationSearchValidationError';
    this.userMessage = userMessage;
  }
}

type UnknownRecord = Record<string, unknown>;

interface BackendSearchErrorPayload {
  code?: string;
  reason?: string;
}

function isPlainObject(value: unknown): value is UnknownRecord {
  return typeof value === 'object' && value !== null && !Array.isArray(value);
}

function readNonEmptyString(value: unknown): string | undefined {
  if (typeof value !== 'string') {
    return undefined;
  }
  const trimmed = value.trim();
  return trimmed.length > 0 ? trimmed : undefined;
}

function readIdentifier(value: unknown): string | undefined {
  if (typeof value === 'string') {
    const trimmed = value.trim();
    return trimmed.length > 0 ? trimmed : undefined;
  }
  if (typeof value === 'number' && Number.isFinite(value)) {
    return String(value);
  }
  return undefined;
}

function readNonNegativeInteger(value: unknown): number | undefined {
  if (typeof value === 'number' && Number.isInteger(value) && value >= 0) {
    return value;
  }
  return undefined;
}

function parseFilterValue(value: unknown): MedicationSearchFilter | undefined {
  if (value === 'name' || value === 'activeIngredient') {
    return value;
  }
  return undefined;
}

function parseSortValue(value: unknown): MedicationSortOption | undefined {
  if (value === 'relevance' || value === 'nameAsc' || value === 'nameDesc') {
    return value;
  }
  return undefined;
}

function normalizeActiveIngredients(raw: unknown): string[] {
  if (!Array.isArray(raw)) {
    return [];
  }

  const ingredients: string[] = [];
  for (const entry of raw) {
    const name = readNonEmptyString(entry);
    if (name) {
      ingredients.push(name);
    }
  }
  return ingredients;
}

function mapRawMedicationItem(raw: unknown): MedicationSearchItem | null {
  if (!isPlainObject(raw)) {
    return null;
  }

  const id = readIdentifier(raw.id);
  const name = readNonEmptyString(raw.name);

  if (!id || !name) {
    return null;
  }

  const activeIngredients = normalizeActiveIngredients(raw.activeIngredients);
  const strength = readNonEmptyString(raw.strength);
  const pharmaceuticalForm = readNonEmptyString(raw.pharmaceuticalForm);

  return {
    id,
    name,
    activeIngredients,
    ...(strength ? { strength } : {}),
    ...(pharmaceuticalForm ? { pharmaceuticalForm } : {}),
  };
}

function parseMedicationSearchResponse(
  rawData: unknown,
  fallback: {
    query: string;
    filter: MedicationSearchFilter;
    sortBy: MedicationSortOption;
  },
): MedicationSearchResult {
  if (!isPlainObject(rawData) || !Array.isArray(rawData.items)) {
    throw new ApiError('Unexpected medication search response payload.', {
      code: 'INVALID_RESPONSE',
      userMessage: 'Arama sonuçları işlenirken bir sorun oluştu. Lütfen tekrar deneyin.',
    });
  }

  const seenIds = new Set<string>();
  const normalizedItems: MedicationSearchItem[] = [];

  for (const entry of rawData.items) {
    const mapped = mapRawMedicationItem(entry);
    if (!mapped || seenIds.has(mapped.id)) {
      continue;
    }
    seenIds.add(mapped.id);
    normalizedItems.push(mapped);
  }

  // Prevent silently masking a schema mismatch as an empty result set.
  if (rawData.items.length > 0 && normalizedItems.length === 0) {
    throw new ApiError('Backend returned medication records that could not be parsed.', {
      code: 'INVALID_RESPONSE',
      userMessage: 'Arama sonuçları beklenen biçimde alınamadı. Lütfen daha sonra tekrar deneyin.',
    });
  }

  const declaredTotal = readNonNegativeInteger(rawData.totalCount);
  const totalCount =
    declaredTotal !== undefined && declaredTotal >= normalizedItems.length
      ? declaredTotal
      : normalizedItems.length;

  return {
    items: normalizedItems,
    totalCount,
    query: readNonEmptyString(rawData.query) ?? fallback.query,
    filter: parseFilterValue(rawData.filter) ?? fallback.filter,
    sortBy: parseSortValue(rawData.sortBy) ?? fallback.sortBy,
  };
}

function buildSearchEndpointPath(
  query: string,
  filter: MedicationSearchFilter,
  sortBy: MedicationSortOption,
): string {
  const params = new URLSearchParams();
  params.set('query', query);
  params.set('filter', filter);
  params.set('sortBy', sortBy);

  return `${MEDICATION_SEARCH_ENDPOINT}?${params.toString()}`;
}

function extractBackendErrorPayload(data: unknown): BackendSearchErrorPayload | null {
  if (!isPlainObject(data)) {
    return null;
  }

  const code = readNonEmptyString(data.code);
  const reason = readNonEmptyString(data.reason);

  if (!code && !reason) {
    return null;
  }

  return { code, reason };
}

function mapInvalidQueryReasonToMessage(reason?: string): string {
  switch (reason) {
    case 'empty':
      return 'Aramak istediğiniz ilaç adını veya etken maddeyi girin.';
    case 'invalid-chars':
      return 'Geçersiz karakter bulunuyor. Yalnızca harf, rakam ve temel işaretler kullanın.';
    case 'too-long':
      return `Arama metni en fazla ${MAX_SEARCH_QUERY_LENGTH} karakter olabilir.`;
    case 'digits-only':
      return `Sadece rakamla arama yapılamaz. En az ${MIN_SEARCH_LETTER_COUNT} harf girin.`;
    case 'too-short':
      return `Arama yapmak için en az ${MIN_SEARCH_LETTER_COUNT} harf girin.`;
    default:
      return 'Geçersiz arama ifadesi gönderildi. Lütfen arama metninizi kontrol edin.';
  }
}

function isAbortLikeError(error: unknown, signal?: AbortSignal): boolean {
  if (signal?.aborted) {
    return true;
  }
  return error instanceof Error && error.name === 'AbortError';
}

function mapSearchApiError(error: ApiError): ApiError | MedicationSearchValidationError {
  if (error.code === 'TIMEOUT') {
    return new ApiError(error.message, {
      code: 'TIMEOUT',
      userMessage: 'Arama isteği zaman aşımına uğradı. Lütfen tekrar deneyin.',
    });
  }

  if (error.code === 'NETWORK_ERROR') {
    return new ApiError(error.message, {
      code: 'NETWORK_ERROR',
      userMessage:
        'İlaç arama servisine ulaşılamıyor. İnternet bağlantınızı kontrol edip tekrar deneyin.',
    });
  }

  if (error.code === 'CONFIG_ERROR' || error.code === 'INVALID_RESPONSE') {
    return error;
  }

  const backendError = extractBackendErrorPayload(error.data);

  if (error.status === 400 || error.status === 422) {
    if (backendError?.code === 'INVALID_QUERY') {
      return new MedicationSearchValidationError(
        mapInvalidQueryReasonToMessage(backendError.reason),
      );
    }

    return new ApiError(error.message, {
      code: 'HTTP_ERROR',
      status: error.status,
      userMessage: 'Geçersiz arama parametreleri gönderildi. Lütfen aramanızı kontrol edin.',
    });
  }

  if (error.status === 401) {
    return new ApiError(error.message, {
      code: 'HTTP_ERROR',
      status: error.status,
      userMessage: 'Oturum doğrulaması başarısız oldu. Lütfen yeniden giriş yapın.',
    });
  }

  if (error.status === 429) {
    return new ApiError(error.message, {
      code: 'HTTP_ERROR',
      status: error.status,
      userMessage: 'Çok fazla arama isteği gönderildi. Lütfen kısa bir süre sonra tekrar deneyin.',
    });
  }

  if (error.status === 503 || backendError?.code === 'SEARCH_UNAVAILABLE') {
    return new ApiError(error.message, {
      code: 'HTTP_ERROR',
      status: error.status,
      userMessage: 'İlaç arama hizmeti şu anda kullanılamıyor. Lütfen daha sonra tekrar deneyin.',
    });
  }

  if (error.status !== undefined && error.status >= 500) {
    return new ApiError(error.message, {
      code: 'HTTP_ERROR',
      status: error.status,
      userMessage: 'Sunucu tarafında geçici bir sorun oluştu. Lütfen daha sonra tekrar deneyin.',
    });
  }

  return new ApiError(error.message, {
    code: 'HTTP_ERROR',
    status: error.status,
    userMessage: 'İlaç araması şu anda tamamlanamıyor. Lütfen tekrar deneyin.',
  });
}

function compareMedicationIds(leftId: string, rightId: string): number {
  const leftNum = Number(leftId);
  const rightNum = Number(rightId);

  if (Number.isSafeInteger(leftNum) && Number.isSafeInteger(rightNum)) {
    return leftNum - rightNum;
  }

  return leftId.localeCompare(rightId, 'en');
}

export function sortMedications(
  items: readonly MedicationSearchItem[],
  sortBy: MedicationSortOption,
): MedicationSearchItem[] {
  const copy = [...items];

  if (sortBy === 'nameAsc') {
    return copy.sort((a, b) => {
      const nameDiff = a.name.localeCompare(b.name, 'tr-TR');
      return nameDiff !== 0 ? nameDiff : compareMedicationIds(a.id, b.id);
    });
  }

  if (sortBy === 'nameDesc') {
    return copy.sort((a, b) => {
      const nameDiff = b.name.localeCompare(a.name, 'tr-TR');
      return nameDiff !== 0 ? nameDiff : compareMedicationIds(a.id, b.id);
    });
  }

  // Preserve backend relevance ordering for default sort.
  return copy;
}

export async function searchMedications({
  query,
  filter = 'name',
  sortBy = 'relevance',
  signal,
}: MedicationSearchParams): Promise<MedicationSearchResult> {
  const validation = validateMedicationSearchQuery(query);
  if (!validation.valid) {
    throw new MedicationSearchValidationError(validation.message);
  }

  if (signal?.aborted) {
    throw new SearchAbortedError();
  }

  const endpointPath = buildSearchEndpointPath(validation.normalizedQuery, filter, sortBy);

  try {
    const { data } = await apiRequest<unknown>(endpointPath, {
      method: 'GET',
      timeoutMs: MEDICATION_SEARCH_TIMEOUT_MS,
      signal,
    });

    if (signal?.aborted) {
      throw new SearchAbortedError();
    }

    return parseMedicationSearchResponse(data, {
      query: validation.normalizedQuery,
      filter,
      sortBy,
    });
  } catch (error) {
    if (error instanceof SearchAbortedError || isAbortLikeError(error, signal)) {
      throw new SearchAbortedError();
    }

    if (error instanceof MedicationSearchValidationError) {
      throw error;
    }

    if (error instanceof ApiError) {
      throw mapSearchApiError(error);
    }

    throw new ApiError(
      error instanceof Error ? error.message : 'Unknown error during medication search.',
      {
        code: 'NETWORK_ERROR',
        userMessage: 'İlaç araması sırasında beklenmeyen bir hata oluştu. Lütfen tekrar deneyin.',
      },
    );
  }
}
