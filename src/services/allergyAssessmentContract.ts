import {
  getSafeSourceUrl,
  type MedicationDetails,
  type SourceVerificationStatus,
  type VerificationStatus,
} from '@/services/medicationDetailsContract';

export type ProductVerificationFieldKey =
  'name' | 'activeIngredients' | 'strength' | 'pharmaceuticalForm' | 'routeOfAdministration';

export type ProductVerificationGapKind = 'missing' | 'unverified';

export interface ProductVerificationGap {
  field: ProductVerificationFieldKey;
  kind: ProductVerificationGapKind;
  ingredientName?: string;
  message: string;
}

export interface ProductVerificationIngredientSummary {
  name: string;
  strength: string | null;
  strengthStatus: 'present' | 'missing';
  verificationStatus: VerificationStatus;
}

export interface ProductVerificationStrengthItem {
  ingredientName: string;
  strength: string | null;
}

export interface ProductVerificationStrengthSummary {
  status: 'complete' | 'partial' | 'missing';
  items: ProductVerificationStrengthItem[];
  displayText: string | null;
}

export interface ProductVerificationSummary {
  productId: string;
  name: string;
  nameVerificationStatus: VerificationStatus;
  activeIngredients: ProductVerificationIngredientSummary[];
  strengthSummary: ProductVerificationStrengthSummary;
  pharmaceuticalForm: string | null;
  pharmaceuticalFormVerificationStatus: VerificationStatus;
  routeOfAdministration: string | null;
  routeOfAdministrationVerificationStatus: VerificationStatus;
  overallVerificationStatus: VerificationStatus;
  gaps: ProductVerificationGap[];
  hasGaps: boolean;
}

export const DEFAULT_ALLERGY_ASSESSMENT_DISCLAIMER =
  'Bu sınırlı alerji kontrolü yalnızca bilgilendirme amaçlıdır; doktor veya eczacı tavsiyesinin yerine geçmez. İlacı kullanmadan önce mutlaka sağlık profesyonelinize danışın.';

export type AllergyAssessmentOutcome = 'match_found' | 'no_match_found' | 'incomplete';

// TODO(SCRUM-139/S6-08): Confirm exact wire enum names with backend S6-08 contract
export const OUTCOME_WIRE_MAP: Readonly<Record<string, AllergyAssessmentOutcome>> = Object.freeze({
  MATCH_FOUND: 'match_found',
  NO_MATCH_FOUND: 'no_match_found',
  INCOMPLETE: 'incomplete',
});

export const NOT_ASSESSED_WIRE_OUTCOME = 'NOT_ASSESSED';

export const REASON_CODE_DESCRIPTIONS: Readonly<Record<string, string>> = Object.freeze({
  PRODUCT_RECORD_NOT_VERIFIED: 'İlaç kaydı henüz resmi kaynaklarla tam olarak doğrulanmamıştır.',
  ALLERGY_LIST_NOT_RECORDED: 'Sağlık profilinizde kayıtlı bir alerji listesi bulunmamaktadır.',
  NOT_CONFIRMED: 'İlaç doğrulama onayı alınmadan alerji değerlendirmesi yapılmaz.',
});

export const UNKNOWN_REASON_CODE_FALLBACK_MESSAGE =
  'Değerlendirme kapsamını sınırlayan ek bir sistem kısıtı bildirildi.';

export const DEFAULT_INCOMPLETE_UNCHECKED_FACTOR =
  'Mevcut kayıt veya profil bilgileri sınırlı olduğundan değerlendirme tam olarak tamamlanamadı.';

export interface AllergyAssessmentReason {
  code: string;
  message: string;
}

export interface AllergyAssessmentSource {
  id: string;
  title: string;
  publisher?: string;
  documentType?: string;
  referenceCode?: string;
  lastUpdated?: string;
  url?: string;
  verificationStatus?: SourceVerificationStatus;
}

export interface AllergyAssessmentResult {
  productId: string;
  outcome: AllergyAssessmentOutcome;
  matchedAllergens: string[];
  reasonCodes: string[];
  reasons: AllergyAssessmentReason[];
  uncheckedFactors: string[];
  sources: AllergyAssessmentSource[];
  disclaimer: string;
  assessedAt?: string;
}

export class AllergyAssessmentContractError extends Error {
  constructor(message: string) {
    super(message);
    this.name = 'AllergyAssessmentContractError';
  }
}

export class AllergyAssessmentNotAssessedError extends Error {
  readonly reasonCodes: string[];
  readonly reasonMessages: string[];
  readonly userMessage: string;

  constructor(reasonCodes: string[], reasonMessages: string[]) {
    super(
      `Backend returned ${NOT_ASSESSED_WIRE_OUTCOME} (${reasonCodes.join(', ') || 'no reason codes'}).`,
    );
    this.name = 'AllergyAssessmentNotAssessedError';
    this.reasonCodes = reasonCodes;
    this.reasonMessages = reasonMessages;
    this.userMessage =
      reasonMessages[0] ??
      'İlaç doğrulama onayı alınmadan alerji değerlendirmesi gerçekleştirilemedi.';
  }
}

type UnknownRecord = Record<string, unknown>;

function isPlainObject(value: unknown): value is UnknownRecord {
  return typeof value === 'object' && value !== null && !Array.isArray(value);
}

function fail(message: string): never {
  throw new AllergyAssessmentContractError(message);
}

function normalizeOptionalText(value: string | null | undefined): string | null {
  if (typeof value !== 'string') {
    return null;
  }
  const trimmed = value.trim();
  return trimmed.length > 0 ? trimmed : null;
}

function resolveEffectiveStatus(
  value: string | null,
  declaredStatus: VerificationStatus,
): VerificationStatus {
  // Never report a missing value as verified.
  if (value === null) {
    return 'missing';
  }
  return declaredStatus;
}

function pushFieldVerificationGap(
  gaps: ProductVerificationGap[],
  field: Exclude<ProductVerificationFieldKey, 'activeIngredients' | 'strength'>,
  label: string,
  status: VerificationStatus,
): void {
  if (status === 'missing') {
    gaps.push({
      field,
      kind: 'missing',
      message: `${label} bilgisi sistemde eksik.`,
    });
  } else if (status === 'unverified') {
    gaps.push({
      field,
      kind: 'unverified',
      message: `${label} bilgisi henüz resmi kaynakla doğrulanmamıştır.`,
    });
  }
}

export function buildProductVerificationSummary(
  medication: MedicationDetails,
): ProductVerificationSummary {
  const gaps: ProductVerificationGap[] = [];

  const name = normalizeOptionalText(medication.name) ?? '';
  const nameVerificationStatus = resolveEffectiveStatus(
    name.length > 0 ? name : null,
    medication.fieldVerification.name,
  );
  pushFieldVerificationGap(gaps, 'name', 'İlaç adı', nameVerificationStatus);

  // Strength is strictly bound per active ingredient; dosage.commonDose is never used here.
  const activeIngredients: ProductVerificationIngredientSummary[] = medication.activeIngredients
    .map((ingredient) => {
      const normalizedName = normalizeOptionalText(ingredient.name);
      if (!normalizedName) {
        return null;
      }
      const normalizedStrength = normalizeOptionalText(ingredient.strength);
      return {
        name: normalizedName,
        strength: normalizedStrength,
        strengthStatus: normalizedStrength !== null ? ('present' as const) : ('missing' as const),
        verificationStatus: ingredient.verificationStatus,
      };
    })
    .filter((item): item is ProductVerificationIngredientSummary => item !== null);

  let strengthSummary: ProductVerificationStrengthSummary;

  if (activeIngredients.length === 0) {
    gaps.push({
      field: 'activeIngredients',
      kind: 'missing',
      message: 'Etken madde bilgisi sistemde eksik.',
    });
    gaps.push({
      field: 'strength',
      kind: 'missing',
      message: 'Etken madde bilgisi bulunmadığı için doz/güç bilgisi eksik.',
    });
    strengthSummary = {
      status: 'missing',
      items: [],
      displayText: null,
    };
  } else {
    let presentStrengthCount = 0;

    for (const ingredient of activeIngredients) {
      if (ingredient.verificationStatus === 'missing') {
        gaps.push({
          field: 'activeIngredients',
          kind: 'missing',
          ingredientName: ingredient.name,
          message: `${ingredient.name} etken maddesi için doğrulama bilgisi eksik.`,
        });
      } else if (ingredient.verificationStatus === 'unverified') {
        gaps.push({
          field: 'activeIngredients',
          kind: 'unverified',
          ingredientName: ingredient.name,
          message: `${ingredient.name} etken maddesi henüz resmi kaynakla doğrulanmamıştır.`,
        });
      }

      if (ingredient.strength === null) {
        gaps.push({
          field: 'strength',
          kind: 'missing',
          ingredientName: ingredient.name,
          message: `${ingredient.name} için doz/güç bilgisi sistemde eksik.`,
        });
      } else {
        presentStrengthCount += 1;
      }
    }

    const strengthItems: ProductVerificationStrengthItem[] = activeIngredients.map((item) => ({
      ingredientName: item.name,
      strength: item.strength,
    }));

    const strengthStatus: ProductVerificationStrengthSummary['status'] =
      presentStrengthCount === activeIngredients.length
        ? 'complete'
        : presentStrengthCount === 0
          ? 'missing'
          : 'partial';

    strengthSummary = {
      status: strengthStatus,
      items: strengthItems,
      displayText:
        presentStrengthCount === 0
          ? null
          : strengthItems
              .map((item) => `${item.ingredientName}: ${item.strength ?? 'Belirtilmemiş'}`)
              .join(', '),
    };
  }

  const pharmaceuticalForm = normalizeOptionalText(medication.pharmaceuticalForm);
  const pharmaceuticalFormVerificationStatus = resolveEffectiveStatus(
    pharmaceuticalForm,
    medication.fieldVerification.pharmaceuticalForm,
  );
  pushFieldVerificationGap(
    gaps,
    'pharmaceuticalForm',
    'Farmasötik form',
    pharmaceuticalFormVerificationStatus,
  );

  const routeOfAdministration = normalizeOptionalText(medication.routeOfAdministration);
  const routeOfAdministrationVerificationStatus = resolveEffectiveStatus(
    routeOfAdministration,
    medication.fieldVerification.routeOfAdministration,
  );
  pushFieldVerificationGap(
    gaps,
    'routeOfAdministration',
    'Uygulama yolu',
    routeOfAdministrationVerificationStatus,
  );

  return {
    productId: medication.id,
    name,
    nameVerificationStatus,
    activeIngredients,
    strengthSummary,
    pharmaceuticalForm,
    pharmaceuticalFormVerificationStatus,
    routeOfAdministration,
    routeOfAdministrationVerificationStatus,
    overallVerificationStatus: medication.verificationStatus,
    gaps,
    hasGaps: gaps.length > 0,
  };
}

export function describeAllergyAssessmentReasonCode(code: string): string {
  const normalized = code.trim();
  if (Object.prototype.hasOwnProperty.call(REASON_CODE_DESCRIPTIONS, normalized)) {
    return REASON_CODE_DESCRIPTIONS[normalized];
  }
  return UNKNOWN_REASON_CODE_FALLBACK_MESSAGE;
}

function readIdentifier(value: unknown, fieldName: string): string {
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

function readOptionalString(value: unknown, fieldName: string): string | undefined {
  if (value === null || value === undefined) {
    return undefined;
  }
  if (typeof value !== 'string') {
    fail(`Optional field "${fieldName}" must be a string.`);
  }
  const trimmed = value.trim();
  return trimmed.length > 0 ? trimmed : undefined;
}

function deduplicateStrings(items: string[]): string[] {
  const seen = new Set<string>();
  const result: string[] = [];
  for (const item of items) {
    if (!seen.has(item)) {
      seen.add(item);
      result.push(item);
    }
  }
  return result;
}

function readStringList(
  raw: unknown,
  fieldName: string,
  options: { allowEmptyEntries?: boolean } = {},
): string[] {
  if (raw === null || raw === undefined) {
    return [];
  }
  if (!Array.isArray(raw)) {
    fail(`Field "${fieldName}" must be an array of strings.`);
  }

  const values: string[] = [];
  for (let index = 0; index < raw.length; index += 1) {
    const entry = raw[index];
    if (typeof entry !== 'string') {
      fail(`Field "${fieldName}[${index}]" must be a string.`);
    }
    const trimmed = entry.trim();
    if (trimmed.length === 0) {
      if (options.allowEmptyEntries) {
        continue;
      }
      fail(`Field "${fieldName}[${index}]" must not be empty.`);
    }
    values.push(trimmed);
  }

  return deduplicateStrings(values);
}

function parseSources(raw: unknown): AllergyAssessmentSource[] {
  if (raw === null || raw === undefined) {
    return [];
  }
  if (!Array.isArray(raw)) {
    fail('Field "sources" must be an array.');
  }

  const seenIds = new Set<string>();
  return raw.map((entry, index) => {
    if (!isPlainObject(entry)) {
      fail(`Source at index ${index} must be an object.`);
    }

    const id = readIdentifier(entry.id, `sources[${index}].id`);
    if (seenIds.has(id)) {
      fail(`Duplicate source ID "${id}" in allergy assessment response.`);
    }
    seenIds.add(id);

    const title = readRequiredString(entry.title, `sources[${index}].title`);
    const publisher = readOptionalString(entry.publisher, `sources[${index}].publisher`);
    const documentType = readOptionalString(entry.documentType, `sources[${index}].documentType`);
    const referenceCode = readOptionalString(
      entry.referenceCode,
      `sources[${index}].referenceCode`,
    );
    const lastUpdated = readOptionalString(entry.lastUpdated, `sources[${index}].lastUpdated`);
    const rawUrl = readOptionalString(entry.url, `sources[${index}].url`);
    const safeUrl = rawUrl ? (getSafeSourceUrl(rawUrl) ?? undefined) : undefined;

    let verificationStatus: SourceVerificationStatus | undefined;
    if (entry.verificationStatus !== undefined && entry.verificationStatus !== null) {
      if (entry.verificationStatus === 'verified' || entry.verificationStatus === 'unverified') {
        verificationStatus = entry.verificationStatus;
      } else {
        fail(`Source at index ${index} has invalid verificationStatus.`);
      }
    }

    return {
      id,
      title,
      ...(publisher ? { publisher } : {}),
      ...(documentType ? { documentType } : {}),
      ...(referenceCode ? { referenceCode } : {}),
      ...(lastUpdated ? { lastUpdated } : {}),
      ...(safeUrl ? { url: safeUrl } : {}),
      ...(verificationStatus ? { verificationStatus } : {}),
    };
  });
}

export function parseAllergyAssessmentResponse(
  payload: unknown,
  expectedProductId: string,
): AllergyAssessmentResult {
  if (typeof expectedProductId !== 'string' || expectedProductId.trim().length === 0) {
    fail('Expected product ID must be a non-empty string.');
  }
  const normalizedExpectedId = expectedProductId.trim();

  if (!isPlainObject(payload)) {
    fail('Allergy assessment response payload must be an object.');
  }

  if (payload.productId !== undefined && payload.productId !== null) {
    const responseProductId = readIdentifier(payload.productId, 'productId');
    if (responseProductId !== normalizedExpectedId) {
      fail(
        `Allergy assessment productId mismatch: expected "${normalizedExpectedId}", received "${responseProductId}".`,
      );
    }
  }

  const rawOutcome = readRequiredString(payload.outcome, 'outcome');
  const reasonCodes = readStringList(payload.reasonCodes, 'reasonCodes');

  if (rawOutcome === NOT_ASSESSED_WIRE_OUTCOME) {
    const effectiveCodes = reasonCodes.length > 0 ? reasonCodes : ['NOT_CONFIRMED'];
    const reasonMessages = effectiveCodes.map(describeAllergyAssessmentReasonCode);
    throw new AllergyAssessmentNotAssessedError(effectiveCodes, reasonMessages);
  }

  if (!Object.prototype.hasOwnProperty.call(OUTCOME_WIRE_MAP, rawOutcome)) {
    fail(`Unknown allergy assessment outcome "${rawOutcome}".`);
  }

  const outcome = OUTCOME_WIRE_MAP[rawOutcome];
  const matchedAllergens = readStringList(payload.matchedAllergens, 'matchedAllergens');
  const reasons: AllergyAssessmentReason[] = reasonCodes.map((code) => ({
    code,
    message: describeAllergyAssessmentReasonCode(code),
  }));

  const backendUncheckedFactors = readStringList(payload.uncheckedFactors, 'uncheckedFactors', {
    allowEmptyEntries: true,
  });

  let uncheckedFactors: string[];
  if (backendUncheckedFactors.length > 0) {
    uncheckedFactors = backendUncheckedFactors;
  } else if (reasons.length > 0) {
    uncheckedFactors = deduplicateStrings(reasons.map((reason) => reason.message));
  } else if (outcome === 'incomplete') {
    uncheckedFactors = [DEFAULT_INCOMPLETE_UNCHECKED_FACTOR];
  } else {
    uncheckedFactors = [];
  }

  const sources = parseSources(payload.sources);
  const backendDisclaimer = readOptionalString(payload.disclaimer, 'disclaimer');
  const disclaimer = backendDisclaimer ?? DEFAULT_ALLERGY_ASSESSMENT_DISCLAIMER;
  const assessedAt = readOptionalString(payload.assessedAt, 'assessedAt');

  return {
    productId: normalizedExpectedId,
    outcome,
    matchedAllergens,
    reasonCodes,
    reasons,
    uncheckedFactors,
    sources,
    disclaimer,
    ...(assessedAt ? { assessedAt } : {}),
  };
}
