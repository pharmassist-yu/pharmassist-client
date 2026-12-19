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
  sessionGeneration?: number;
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

const INVALID_RESPONSE_USER_MESSAGE =
  'Arama sonuçları beklenen biçimde alınamadı. Lütfen daha sonra tekrar deneyin.';

function createInvalidResponseError(technicalMessage: string): ApiError {
  return new ApiError(technicalMessage, {
    code: 'INVALID_RESPONSE',
    userMessage: INVALID_RESPONSE_USER_MESSAGE,
  });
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
  if (typeof value === 'number' && Number.isSafeInteger(value) && value >= 0) {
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

function readOptionalString(
  value: unknown,
  fieldName: string,
  itemIndex: number,
): string | undefined {
  if (value === undefined || value === null) {
    return undefined;
  }
  if (typeof value !== 'string') {
    throw createInvalidResponseError(
      `Invalid optional field "${fieldName}" at medication item index ${itemIndex}.`,
    );
  }
  const trimmed = value.trim();
  return trimmed.length > 0 ? trimmed : undefined;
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

function parseActiveIngredients(raw: unknown, itemIndex: number): string[] {
  if (!Array.isArray(raw)) {
    throw createInvalidResponseError(
      `Field "activeIngredients" must be an array at medication item index ${itemIndex}.`,
    );
  }

  const ingredients: string[] = [];
  for (let i = 0; i < raw.length; i += 1) {
    const name = readNonEmptyString(raw[i]);
    if (!name) {
      throw createInvalidResponseError(
        `Invalid active ingredient entry at item index ${itemIndex}, ingredient index ${i}.`,
      );
    }
    ingredients.push(name);
  }
  return ingredients;
}

function parseRawMedicationItem(raw: unknown, itemIndex: number): MedicationSearchItem {
  if (!isPlainObject(raw)) {
    throw createInvalidResponseError(
      `Medication search item at index ${itemIndex} must be an object.`,
    );
  }

  const id = readIdentifier(raw.id);
  const name = readNonEmptyString(raw.name);

  if (!id || !name) {
    throw createInvalidResponseError(
      `Medication search item at index ${itemIndex} is missing required "id" or "name".`,
    );
  }

  const activeIngredients = parseActiveIngredients(raw.activeIngredients, itemIndex);
  const strength = readOptionalString(raw.strength, 'strength', itemIndex);
  const pharmaceuticalForm = readOptionalString(
    raw.pharmaceuticalForm,
    'pharmaceuticalForm',
    itemIndex,
  );

  return {
    id,
    name,
    activeIngredients,
    ...(strength ? { strength } : {}),
    ...(pharmaceuticalForm ? { pharmaceuticalForm } : {}),
  };
}

function parseMedicationSearchResponse(rawData: unknown): MedicationSearchResult {
  if (!isPlainObject(rawData) || !Array.isArray(rawData.items)) {
    throw createInvalidResponseError('Unexpected medication search response payload.');
  }

  const seenIds = new Set<string>();
  const normalizedItems: MedicationSearchItem[] = [];

  for (let i = 0; i < rawData.items.length; i += 1) {
    const item = parseRawMedicationItem(rawData.items[i], i);
    if (seenIds.has(item.id)) {
      throw createInvalidResponseError(
        `Duplicate medication ID "${item.id}" returned in search response.`,
      );
    }
    seenIds.add(item.id);
    normalizedItems.push(item);
  }

  const totalCount = readNonNegativeInteger(rawData.totalCount);
  if (totalCount === undefined || totalCount < normalizedItems.length) {
    throw createInvalidResponseError(
      'Invalid or inconsistent "totalCount" in medication search response.',
    );
  }

  const query = readNonEmptyString(rawData.query);
  const filter = parseFilterValue(rawData.filter);
  const sortBy = parseSortValue(rawData.sortBy);

  if (!query || !filter || !sortBy) {
    throw createInvalidResponseError(
      'Missing or invalid response metadata ("query", "filter", or "sortBy").',
    );
  }

  return {
    items: normalizedItems,
    totalCount,
    query,
    filter,
    sortBy,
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
  sessionGeneration,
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
      sessionGeneration,
    });

    if (signal?.aborted) {
      throw new SearchAbortedError();
    }

    return parseMedicationSearchResponse(data);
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
