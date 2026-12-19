import { ApiError, apiRequest } from '@/services/api';
import {
  AllergyAssessmentContractError,
  AllergyAssessmentNotAssessedError,
  NOT_ASSESSED_REASON_DESCRIPTIONS,
  parseAllergyAssessmentResponse,
  type AllergyAssessmentResult,
} from '@/services/allergyAssessmentContract';
import { isValidMedicationId } from '@/services/medicationDetailsContract';

export const ALLERGY_ASSESSMENT_ENDPOINT =
  '/api/v1/profile/risk-assessment/active-ingredient-allergy';
const ALLERGY_ASSESSMENT_TIMEOUT_MS = 10000;

export type AllergyAssessmentErrorCode =
  | 'CONFIRMATION_REQUIRED'
  | 'INVALID_REQUEST'
  | 'NOT_FOUND'
  | 'NOT_ASSESSED'
  | 'UNAUTHORIZED'
  | 'TCKN_REQUIRED'
  | 'FORBIDDEN'
  | 'RATE_LIMITED'
  | 'SERVICE_UNAVAILABLE'
  | 'TIMEOUT'
  | 'NETWORK_ERROR'
  | 'SERVER_ERROR'
  | 'INVALID_RESPONSE'
  | 'CONFIG_ERROR';

export class AllergyAssessmentAbortedError extends Error {
  constructor() {
    super('Limited allergy assessment request was aborted.');
    this.name = 'AllergyAssessmentAbortedError';
  }
}

export class AllergyAssessmentError extends Error {
  readonly code: AllergyAssessmentErrorCode;
  readonly retryable: boolean;
  readonly userMessage: string;
  readonly status?: number;
  readonly reasonCodes?: string[];

  constructor(
    message: string,
    options: {
      code: AllergyAssessmentErrorCode;
      retryable: boolean;
      userMessage: string;
      status?: number;
      reasonCodes?: string[];
    },
  ) {
    super(message);
    this.name = 'AllergyAssessmentError';
    this.code = options.code;
    this.retryable = options.retryable;
    this.userMessage = options.userMessage;
    this.status = options.status;
    this.reasonCodes = options.reasonCodes;
  }
}

export interface LimitedAllergyAssessmentRequest {
  productId: string;
  accountId: string;
  confirmed: boolean;
  signal?: AbortSignal;
}

export interface BoundAllergyAssessmentResult extends AllergyAssessmentResult {
  accountId: string;
}

function isAbortLikeError(error: unknown, signal?: AbortSignal): boolean {
  if (signal?.aborted) {
    return true;
  }
  return error instanceof Error && error.name === 'AbortError';
}

function isRecord(value: unknown): value is Record<string, unknown> {
  return typeof value === 'object' && value !== null && !Array.isArray(value);
}

function readBackendErrorCode(data: unknown): string | undefined {
  if (!isRecord(data) || typeof data.code !== 'string') {
    return undefined;
  }
  const trimmed = data.code.trim();
  return trimmed.length > 0 ? trimmed : undefined;
}

function readBackendNotAssessedReason(
  data: unknown,
): 'CATALOG_UNAVAILABLE' | 'PROFILE_UNAVAILABLE' | undefined {
  if (!isRecord(data) || data.assessmentStatus !== 'NOT_ASSESSED') {
    return undefined;
  }
  if (data.reason === 'CATALOG_UNAVAILABLE' || data.reason === 'PROFILE_UNAVAILABLE') {
    return data.reason;
  }
  return undefined;
}

function mapNotAssessedError(error: AllergyAssessmentNotAssessedError): AllergyAssessmentError {
  if (error.reason === 'PRODUCT_NOT_AVAILABLE') {
    return new AllergyAssessmentError(error.message, {
      code: 'NOT_FOUND',
      retryable: false,
      userMessage: error.userMessage,
      reasonCodes: error.reasonCodes,
    });
  }

  if (error.reason === 'CATALOG_UNAVAILABLE' || error.reason === 'PROFILE_UNAVAILABLE') {
    return new AllergyAssessmentError(error.message, {
      code: 'SERVICE_UNAVAILABLE',
      retryable: true,
      userMessage: error.userMessage,
      reasonCodes: error.reasonCodes,
    });
  }

  return new AllergyAssessmentError(error.message, {
    code: 'NOT_ASSESSED',
    retryable: false,
    userMessage: error.userMessage,
    reasonCodes: error.reasonCodes,
  });
}

function mapApiError(error: ApiError): AllergyAssessmentError {
  const backendCode = readBackendErrorCode(error.data);

  if (error.code === 'TIMEOUT') {
    return new AllergyAssessmentError(error.message, {
      code: 'TIMEOUT',
      retryable: true,
      userMessage: 'Alerji kontrolü isteği zaman aşımına uğradı. Lütfen tekrar deneyin.',
    });
  }

  if (error.code === 'NETWORK_ERROR') {
    return new AllergyAssessmentError(error.message, {
      code: 'NETWORK_ERROR',
      retryable: true,
      userMessage:
        'Alerji kontrolü servisine ulaşılamıyor. İnternet bağlantınızı kontrol edip tekrar deneyin.',
    });
  }

  if (error.code === 'INVALID_RESPONSE') {
    return new AllergyAssessmentError(error.message, {
      code: 'INVALID_RESPONSE',
      retryable: true,
      userMessage: 'Alerji kontrolü sonucu beklenen biçimde alınamadı. Lütfen tekrar deneyin.',
    });
  }

  if (error.code === 'CONFIG_ERROR' || error.code === 'PENDING_LOGOUT') {
    return new AllergyAssessmentError(error.message, {
      code: 'CONFIG_ERROR',
      retryable: false,
      userMessage: error.userMessage,
    });
  }

  if (error.status === 401) {
    return new AllergyAssessmentError(error.message, {
      code: 'UNAUTHORIZED',
      status: 401,
      retryable: false,
      reasonCodes: backendCode ? [backendCode] : undefined,
      userMessage: 'Oturum doğrulaması başarısız oldu. Lütfen yeniden giriş yapın.',
    });
  }

  if (error.status === 403) {
    if (backendCode === 'TCKN_REQUIRED') {
      return new AllergyAssessmentError(error.message, {
        code: 'TCKN_REQUIRED',
        status: 403,
        retryable: false,
        reasonCodes: ['TCKN_REQUIRED'],
        userMessage:
          'Alerji kontrolü yapabilmek için hesabınızda doğrulanmış TCKN kaydı bulunması gerekir.',
      });
    }

    if (backendCode === 'CSRF_INVALID') {
      return new AllergyAssessmentError(error.message, {
        code: 'FORBIDDEN',
        status: 403,
        retryable: false,
        reasonCodes: ['CSRF_INVALID'],
        userMessage: 'Güvenlik doğrulaması başarısız oldu. Lütfen yeniden giriş yapın.',
      });
    }

    return new AllergyAssessmentError(error.message, {
      code: 'FORBIDDEN',
      status: 403,
      retryable: false,
      reasonCodes: backendCode ? [backendCode] : undefined,
      userMessage: 'Bu işlem için oturum yetkiniz doğrulanamadı. Lütfen yeniden giriş yapın.',
    });
  }

  if (error.status === 404) {
    return new AllergyAssessmentError(error.message, {
      code: 'NOT_FOUND',
      status: 404,
      retryable: false,
      reasonCodes: backendCode ? [backendCode] : undefined,
      userMessage:
        'Seçilen ilaç kaydı bulunamadı. Lütfen arama sonuçlarından başka bir ilaç seçin.',
    });
  }

  if (
    error.status === 400 ||
    error.status === 413 ||
    error.status === 415 ||
    error.status === 422
  ) {
    return new AllergyAssessmentError(error.message, {
      code: 'INVALID_REQUEST',
      status: error.status,
      retryable: false,
      reasonCodes: backendCode ? [backendCode] : undefined,
      userMessage: 'Alerji kontrolü isteği geçersiz parametreler nedeniyle reddedildi.',
    });
  }

  if (error.status === 429) {
    return new AllergyAssessmentError(error.message, {
      code: 'RATE_LIMITED',
      status: 429,
      retryable: true,
      userMessage: 'Çok fazla istek gönderildi. Lütfen kısa bir süre sonra tekrar deneyin.',
    });
  }

  if (error.status === 503) {
    const notAssessedReason = readBackendNotAssessedReason(error.data);
    if (notAssessedReason === 'CATALOG_UNAVAILABLE') {
      return new AllergyAssessmentError(error.message, {
        code: 'SERVICE_UNAVAILABLE',
        status: 503,
        retryable: true,
        reasonCodes: ['CATALOG_UNAVAILABLE'],
        userMessage: NOT_ASSESSED_REASON_DESCRIPTIONS.CATALOG_UNAVAILABLE,
      });
    }

    if (notAssessedReason === 'PROFILE_UNAVAILABLE') {
      return new AllergyAssessmentError(error.message, {
        code: 'SERVICE_UNAVAILABLE',
        status: 503,
        retryable: true,
        reasonCodes: ['PROFILE_UNAVAILABLE'],
        userMessage: NOT_ASSESSED_REASON_DESCRIPTIONS.PROFILE_UNAVAILABLE,
      });
    }

    if (backendCode === 'AUTH_UNAVAILABLE') {
      return new AllergyAssessmentError(error.message, {
        code: 'SERVICE_UNAVAILABLE',
        status: 503,
        retryable: true,
        reasonCodes: ['AUTH_UNAVAILABLE'],
        userMessage:
          'Kimlik doğrulama servisine şu anda ulaşılamıyor. Lütfen kısa süre sonra tekrar deneyin.',
      });
    }

    return new AllergyAssessmentError(error.message, {
      code: 'SERVICE_UNAVAILABLE',
      status: 503,
      retryable: true,
      reasonCodes: backendCode ? [backendCode] : undefined,
      userMessage:
        'Alerji kontrolü servisi şu anda geçici olarak kullanılamıyor. Lütfen kısa süre sonra tekrar deneyin.',
    });
  }

  if (error.status !== undefined && error.status >= 500) {
    return new AllergyAssessmentError(error.message, {
      code: 'SERVER_ERROR',
      status: error.status,
      retryable: true,
      reasonCodes: backendCode ? [backendCode] : undefined,
      userMessage:
        'Alerji kontrolü servisi şu anda geçici bir sorun yaşıyor. Lütfen tekrar deneyin.',
    });
  }

  return new AllergyAssessmentError(error.message, {
    code: 'SERVER_ERROR',
    status: error.status,
    retryable: true,
    userMessage: 'Alerji kontrolü şu anda tamamlanamadı. Lütfen tekrar deneyin.',
  });
}

export async function requestLimitedAllergyAssessment(
  input: LimitedAllergyAssessmentRequest,
): Promise<BoundAllergyAssessmentResult> {
  const { productId, accountId, confirmed, signal } = input;

  // Defensive invariant: never invoke apiRequest without explicit confirmation and bound IDs.
  if (confirmed !== true) {
    throw new AllergyAssessmentError('Product confirmation is required before assessment.', {
      code: 'CONFIRMATION_REQUIRED',
      retryable: false,
      userMessage: 'Alerji kontrolü başlatılmadan önce ilaç onayı gereklidir.',
    });
  }

  const normalizedProductId = typeof productId === 'string' ? productId.trim() : '';
  const normalizedAccountId = typeof accountId === 'string' ? accountId.trim() : '';

  if (!normalizedProductId || !isValidMedicationId(normalizedProductId)) {
    throw new AllergyAssessmentError(`Invalid productId "${String(productId)}".`, {
      code: 'INVALID_REQUEST',
      retryable: false,
      userMessage: 'Geçersiz ilaç kimliği. Lütfen geçerli bir ilaç seçin.',
    });
  }

  if (!normalizedAccountId) {
    throw new AllergyAssessmentError('Account ID is required for allergy assessment.', {
      code: 'INVALID_REQUEST',
      retryable: false,
      userMessage: 'Alerji kontrolü için aktif hesap bilgisi gereklidir.',
    });
  }

  if (signal?.aborted) {
    throw new AllergyAssessmentAbortedError();
  }

  try {
    const { data } = await apiRequest<unknown>(ALLERGY_ASSESSMENT_ENDPOINT, {
      method: 'POST',
      csrf: true,
      body: {
        medicationId: normalizedProductId,
        confirmed: true,
      },
      timeoutMs: ALLERGY_ASSESSMENT_TIMEOUT_MS,
      signal,
    });

    if (signal?.aborted) {
      throw new AllergyAssessmentAbortedError();
    }

    const parsed = parseAllergyAssessmentResponse(data, normalizedProductId);
    return {
      ...parsed,
      accountId: normalizedAccountId,
    };
  } catch (error) {
    if (error instanceof AllergyAssessmentAbortedError || isAbortLikeError(error, signal)) {
      throw new AllergyAssessmentAbortedError();
    }

    if (error instanceof AllergyAssessmentNotAssessedError) {
      throw mapNotAssessedError(error);
    }

    if (error instanceof AllergyAssessmentContractError) {
      throw new AllergyAssessmentError(error.message, {
        code: 'INVALID_RESPONSE',
        retryable: true,
        userMessage: 'Alerji kontrolü sonucu beklenen biçimde alınamadı. Lütfen tekrar deneyin.',
      });
    }

    if (error instanceof ApiError) {
      throw mapApiError(error);
    }

    throw new AllergyAssessmentError(
      error instanceof Error ? error.message : 'Unknown error during allergy assessment.',
      {
        code: 'NETWORK_ERROR',
        retryable: true,
        userMessage:
          'Alerji kontrolü sırasında beklenmeyen bir hata oluştu. Lütfen tekrar deneyin.',
      },
    );
  }
}
