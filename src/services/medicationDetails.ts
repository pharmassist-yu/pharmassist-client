import { ApiError, apiRequest } from '@/services/api';
import {
  classifyMedicationDetailsHttpError,
  isValidMedicationId,
  MedicationDetailsContractError,
  parseMedicationDetailsResponse,
  type MedicationDetails,
} from '@/services/medicationDetailsContract';

export {
  getSafeSourceUrl,
  isValidMedicationId,
  type MedicationActiveIngredient,
  type MedicationDetails,
  type MedicationDosageInfo,
  type MedicationFieldVerification,
  type MedicationSourceReference,
  type SourceVerificationStatus,
  type VerificationStatus,
} from '@/services/medicationDetailsContract';

const MEDICATION_DETAILS_ENDPOINT = '/api/medications';
const MEDICATION_DETAILS_TIMEOUT_MS = 10000;

export class MedicationDetailsAbortedError extends Error {
  constructor() {
    super('Medication details request was aborted.');
    this.name = 'MedicationDetailsAbortedError';
  }
}

export class MedicationInvalidIdError extends Error {
  readonly userMessage: string;

  constructor(
    id: string,
    userMessage = 'Geçersiz ilaç kimliği. Lütfen ilaç arama ekranından geçerli bir ilaç seçin.',
  ) {
    super(`Invalid medication ID: ${id}`);
    this.name = 'MedicationInvalidIdError';
    this.userMessage = userMessage;
  }
}

export class MedicationNotFoundError extends Error {
  constructor(id: string) {
    super(`Medication record not found: ${id}`);
    this.name = 'MedicationNotFoundError';
  }
}

function isAbortLikeError(error: unknown, signal?: AbortSignal): boolean {
  if (signal?.aborted) {
    return true;
  }
  return error instanceof Error && error.name === 'AbortError';
}

function mapDetailsApiError(
  error: ApiError,
  normalizedId: string,
): ApiError | MedicationInvalidIdError | MedicationNotFoundError {
  if (error.code === 'TIMEOUT') {
    return new ApiError(error.message, {
      code: 'TIMEOUT',
      userMessage: 'İlaç detay isteği zaman aşımına uğradı. Lütfen tekrar deneyin.',
    });
  }

  if (error.code === 'NETWORK_ERROR') {
    return new ApiError(error.message, {
      code: 'NETWORK_ERROR',
      userMessage:
        'İlaç detay servisine ulaşılamıyor. İnternet bağlantınızı kontrol edip tekrar deneyin.',
    });
  }

  if (error.code === 'CONFIG_ERROR' || error.code === 'INVALID_RESPONSE') {
    return error;
  }

  const classification = classifyMedicationDetailsHttpError(error.status, error.data);

  if (classification.kind === 'notFound') {
    return new MedicationNotFoundError(normalizedId);
  }

  if (classification.kind === 'invalidId') {
    return new MedicationInvalidIdError(normalizedId);
  }

  return new ApiError(error.message, {
    code: 'HTTP_ERROR',
    status: error.status,
    userMessage: classification.userMessage,
  });
}

export async function getMedicationDetails(
  id: string,
  signal?: AbortSignal,
): Promise<MedicationDetails> {
  const normalizedId = id.trim();

  if (!isValidMedicationId(normalizedId)) {
    throw new MedicationInvalidIdError(normalizedId);
  }

  if (signal?.aborted) {
    throw new MedicationDetailsAbortedError();
  }

  const endpointPath = `${MEDICATION_DETAILS_ENDPOINT}/${encodeURIComponent(normalizedId)}`;

  try {
    const { data } = await apiRequest<unknown>(endpointPath, {
      method: 'GET',
      timeoutMs: MEDICATION_DETAILS_TIMEOUT_MS,
      signal,
    });

    if (signal?.aborted) {
      throw new MedicationDetailsAbortedError();
    }

    return parseMedicationDetailsResponse(data, normalizedId);
  } catch (error) {
    if (error instanceof MedicationDetailsAbortedError || isAbortLikeError(error, signal)) {
      throw new MedicationDetailsAbortedError();
    }

    if (error instanceof MedicationDetailsContractError) {
      throw new ApiError(error.message, {
        code: 'INVALID_RESPONSE',
        userMessage: 'İlaç detayları beklenen biçimde alınamadı. Lütfen daha sonra tekrar deneyin.',
      });
    }

    if (error instanceof MedicationInvalidIdError || error instanceof MedicationNotFoundError) {
      throw error;
    }

    if (error instanceof ApiError) {
      throw mapDetailsApiError(error, normalizedId);
    }

    throw new ApiError(
      error instanceof Error ? error.message : 'Unknown error while loading medication details.',
      {
        code: 'NETWORK_ERROR',
        userMessage:
          'İlaç detayları yüklenirken beklenmeyen bir hata oluştu. Lütfen tekrar deneyin.',
      },
    );
  }
}
