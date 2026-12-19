import {
  getSafeSourceUrl,
  isValidMedicationId,
  type MedicationDetails,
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

export type AllergyAssessmentOutcome = 'match_found' | 'no_match_found' | 'incomplete';

export type AllergyAssessmentStatus = 'complete' | 'incomplete';

export type AssessmentStatusWire = 'COMPLETE' | 'INCOMPLETE' | 'NOT_ASSESSED';

export type NotAssessedReason =
  'NOT_CONFIRMED' | 'PRODUCT_NOT_AVAILABLE' | 'PROFILE_UNAVAILABLE' | 'CATALOG_UNAVAILABLE';

export type AssessmentVerificationWire = 'VERIFIED' | 'UNVERIFIED';

export type AllergyListStatusWire = 'NOT_RECORDED' | 'NONE_REPORTED' | 'PRESENT';

export type WarningSourceStatusWire = 'CURRENT_KUB' | 'CURRENT_KUB_NOT_FOUND';

export type NoMatchBasisWire = 'NO_MATCHING_INGREDIENT' | 'NONE_REPORTED';

export type AllergyCheckCode =
  | 'PRODUCT_RECORD_NOT_VERIFIED'
  | 'COMPONENT_NOT_VERIFIED'
  | 'COMPONENT_SOURCE_MISSING'
  | 'NO_COMPONENTS'
  | 'ALLERGY_LIST_NOT_RECORDED'
  | 'ALLERGY_REFERENCE_UNKNOWN'
  | 'MOIETY_MAPPING_MISSING'
  | 'MOIETY_MATCH_NOT_EVALUATED';

export type NotCheckedScopeCode =
  'EXCIPIENTS' | 'INTERACTIONS' | 'EQUIVALENTS' | 'DOSE' | 'CROSS_REACTIVITY';

export const NOT_ASSESSED_WIRE_STATUS = 'NOT_ASSESSED';

export const NOT_ASSESSED_REASON_DESCRIPTIONS: Readonly<Record<NotAssessedReason, string>> =
  Object.freeze({
    NOT_CONFIRMED: 'İlaç doğrulama onayı alınmadan alerji değerlendirmesi yapılmaz.',
    PRODUCT_NOT_AVAILABLE:
      'Seçilen ilaç değerlendirme için şu anda katalogda kullanılamıyor. Lütfen başka bir ilaç seçin.',
    PROFILE_UNAVAILABLE:
      'Sağlık profili verilerine şu anda ulaşılamıyor. Lütfen kısa süre sonra tekrar deneyin.',
    CATALOG_UNAVAILABLE:
      'İlaç katalog servisine şu anda ulaşılamıyor. Lütfen kısa süre sonra tekrar deneyin.',
  });

export const CHECK_CODE_DESCRIPTIONS: Readonly<Record<AllergyCheckCode, string>> = Object.freeze({
  PRODUCT_RECORD_NOT_VERIFIED: 'İlaç katalog kaydı resmi kaynaklarla tam olarak doğrulanmamıştır.',
  COMPONENT_NOT_VERIFIED: 'İlacın bir veya daha fazla etken madde bileşeni henüz doğrulanmamıştır.',
  COMPONENT_SOURCE_MISSING:
    'Bir veya daha fazla etken madde için güncel KÜB (Kısa Ürün Bilgisi) kaynağı bulunamadı.',
  NO_COMPONENTS: 'Bu ilaç için katalogda kontrol edilebilir etken madde kaydı bulunmamaktadır.',
  ALLERGY_LIST_NOT_RECORDED: 'Sağlık profilinizde alerji durumu henüz kaydedilmemiştir.',
  ALLERGY_REFERENCE_UNKNOWN:
    'Profilinizdeki bir veya daha fazla alerji kaydı standart etken madde referansıyla eşleştirilemedi.',
  MOIETY_MAPPING_MISSING:
    'Bazı bileşenler için etken madde temel grup (moiety) eşlemesi eksik olduğundan tam karşılaştırma yapılamadı.',
  MOIETY_MATCH_NOT_EVALUATED:
    'Aynı etken madde dışındaki kimyasal grup ve türev ilişkileri değerlendirilemedi.',
});

export const NOT_CHECKED_SCOPE_DESCRIPTIONS: Readonly<Record<NotCheckedScopeCode, string>> =
  Object.freeze({
    EXCIPIENTS: 'Yardımcı maddeler (laktoz, gluten, koruyucu, boyar madde vb.)',
    INTERACTIONS: 'İlaç-ilaç ve ilaç-hastalık etkileşimleri',
    EQUIVALENTS: 'Eşdeğer / muadil ilaç karşılaştırması',
    DOSE: 'Doz miktarı, kullanım sıklığı ve yaş/kilo uygunluğu',
    CROSS_REACTIVITY: 'Farklı etken maddeler arası çapraz alerji / reaksiyon riski',
  });

export interface AssessmentNotice {
  code: string;
  version: string;
  approved: boolean;
  text: string;
}

export interface AllergyAssessmentSource {
  id: string;
  title: string;
  documentType?: string;
  section?: string;
  url?: string;
}

export interface AllergyAssessmentWarning {
  riskType: 'ACTIVE_INGREDIENT_ALLERGY';
  allergyIngredientId: string;
  componentIngredientId: string;
  ingredientName: string;
  matchBasis: 'SAME_INGREDIENT';
  componentVerification: AssessmentVerificationWire;
  allergyRetired: boolean;
  sourceStatus: WarningSourceStatusWire;
  source: AllergyAssessmentSource | null;
  message: string;
}

export interface AllergyUnavailableCheckPair {
  allergyIngredientId: string;
  componentIngredientId: string;
}

export interface AllergyUnavailableCheck {
  code: AllergyCheckCode;
  message: string;
  ingredientIds: string[];
  pairs: AllergyUnavailableCheckPair[];
}

export interface AllergyCheckedComponent {
  ingredientId: string;
  name: string | null;
  verification: AssessmentVerificationWire;
  sourceId: string | null;
}

export interface AllergyCheckedScope {
  datasetVersionId: string;
  allergyListStatus: AllergyListStatusWire;
  checkedAllergyIngredientIds: string[];
  checkedComponents: AllergyCheckedComponent[];
  matchBasis: ['SAME_INGREDIENT'];
  notChecked: NotCheckedScopeCode[];
}

export interface AllergyNoMatch {
  basis: NoMatchBasisWire;
  message: string;
}

export interface AllergyNotCheckedItem {
  code: NotCheckedScopeCode;
  label: string;
}

export interface AllergyAssessmentReason {
  code: AllergyCheckCode;
  message: string;
}

export interface AllergyAssessmentMedicationRef {
  id: string;
  name: string | null;
  catalogStatus: AssessmentVerificationWire;
}

export interface AllergyAssessmentResult {
  productId: string;
  medication: AllergyAssessmentMedicationRef;
  assessmentStatus: AllergyAssessmentStatus;
  outcome: AllergyAssessmentOutcome;
  warnings: AllergyAssessmentWarning[];
  matchedAllergens: string[];
  noMatch: AllergyNoMatch | null;
  unavailableChecks: AllergyUnavailableCheck[];
  reasonCodes: AllergyCheckCode[];
  reasons: AllergyAssessmentReason[];
  checkedScope: AllergyCheckedScope;
  notCheckedScope: AllergyNotCheckedItem[];
  sources: AllergyAssessmentSource[];
  notice: AssessmentNotice;
  disclaimer: string;
}

export class AllergyAssessmentContractError extends Error {
  constructor(message: string) {
    super(message);
    this.name = 'AllergyAssessmentContractError';
  }
}

export class AllergyAssessmentNotAssessedError extends Error {
  readonly reason: NotAssessedReason;
  readonly reasonCodes: NotAssessedReason[];
  readonly notice: AssessmentNotice;
  readonly userMessage: string;

  constructor(reason: NotAssessedReason, notice: AssessmentNotice) {
    super(`Backend returned ${NOT_ASSESSED_WIRE_STATUS} (${reason}).`);
    this.name = 'AllergyAssessmentNotAssessedError';
    this.reason = reason;
    this.reasonCodes = [reason];
    this.notice = notice;
    this.userMessage = NOT_ASSESSED_REASON_DESCRIPTIONS[reason];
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

function hasOwn<T extends object>(obj: T, key: string): key is Extract<keyof T, string> {
  return Object.prototype.hasOwnProperty.call(obj, key);
}

function isAbsent(value: unknown): value is null | undefined {
  return value === null || value === undefined;
}

export function describeAllergyCheckCode(code: AllergyCheckCode): string {
  return CHECK_CODE_DESCRIPTIONS[code];
}

export function describeNotCheckedScopeCode(code: NotCheckedScopeCode): string {
  return NOT_CHECKED_SCOPE_DESCRIPTIONS[code];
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
  if (isAbsent(value)) {
    return undefined;
  }
  if (typeof value !== 'string') {
    fail(`Optional field "${fieldName}" must be a string.`);
  }
  const trimmed = value.trim();
  return trimmed.length > 0 ? trimmed : undefined;
}

function readDecimalId(value: unknown, fieldName: string): string {
  if (typeof value !== 'string' || value.trim() !== value || !isValidMedicationId(value)) {
    fail(`Field "${fieldName}" must be a valid decimal identifier string.`);
  }
  return value;
}

function readBoolean(value: unknown, fieldName: string): boolean {
  if (typeof value !== 'boolean') {
    fail(`Field "${fieldName}" must be a boolean.`);
  }
  return value;
}

function readVerificationWire(value: unknown, fieldName: string): AssessmentVerificationWire {
  if (value === 'VERIFIED' || value === 'UNVERIFIED') {
    return value;
  }
  fail(`Field "${fieldName}" must be VERIFIED or UNVERIFIED.`);
}

function readDecimalIdArray(value: unknown, fieldName: string): string[] {
  if (!Array.isArray(value)) {
    fail(`Field "${fieldName}" must be an array.`);
  }
  return value.map((entry, index) => readDecimalId(entry, `${fieldName}[${index}]`));
}

function parseNotice(raw: unknown): AssessmentNotice {
  if (!isPlainObject(raw)) {
    fail('Field "notice" must be an object.');
  }
  return {
    code: readRequiredString(raw.code, 'notice.code'),
    version: readRequiredString(raw.version, 'notice.version'),
    approved: readBoolean(raw.approved, 'notice.approved'),
    text: readRequiredString(raw.text, 'notice.text'),
  };
}

function parseMedicationRef(
  raw: unknown,
  expectedProductId: string,
): AllergyAssessmentMedicationRef {
  if (!isPlainObject(raw)) {
    fail('Field "medication" must be an object.');
  }
  const id = readDecimalId(raw.id, 'medication.id');
  if (id !== expectedProductId) {
    fail(
      `Allergy assessment medication.id mismatch: expected "${expectedProductId}", received "${id}".`,
    );
  }
  const name = readOptionalString(raw.name, 'medication.name') ?? null;
  const catalogStatus = readVerificationWire(raw.catalogStatus, 'medication.catalogStatus');
  return { id, name, catalogStatus };
}

function parseSource(raw: unknown, fieldPrefix: string): AllergyAssessmentSource {
  if (!isPlainObject(raw)) {
    fail(`Field "${fieldPrefix}" must be an object.`);
  }
  const id = readRequiredString(raw.sourceId, `${fieldPrefix}.sourceId`);
  const documentType = readOptionalString(raw.documentType, `${fieldPrefix}.documentType`);
  const rawTitle = readOptionalString(raw.title, `${fieldPrefix}.title`);
  const section = readOptionalString(raw.section, `${fieldPrefix}.section`);
  const rawUrl = readOptionalString(raw.url, `${fieldPrefix}.url`);
  const safeUrl = rawUrl ? (getSafeSourceUrl(rawUrl) ?? undefined) : undefined;

  return {
    id,
    title: rawTitle ?? documentType ?? 'Güncel KÜB Belgesi',
    ...(documentType ? { documentType } : {}),
    ...(section ? { section } : {}),
    ...(safeUrl ? { url: safeUrl } : {}),
  };
}

function parseCheckedScope(raw: unknown): AllergyCheckedScope {
  if (!isPlainObject(raw)) {
    fail('Field "checkedScope" must be an object.');
  }

  const datasetVersionId = readRequiredString(
    raw.datasetVersionId,
    'checkedScope.datasetVersionId',
  );

  if (
    raw.allergyListStatus !== 'NOT_RECORDED' &&
    raw.allergyListStatus !== 'NONE_REPORTED' &&
    raw.allergyListStatus !== 'PRESENT'
  ) {
    fail(`Invalid checkedScope.allergyListStatus "${String(raw.allergyListStatus)}".`);
  }
  const allergyListStatus: AllergyListStatusWire = raw.allergyListStatus;

  const checkedAllergyIngredientIds = readDecimalIdArray(
    raw.checkedAllergyIngredientIds,
    'checkedScope.checkedAllergyIngredientIds',
  );

  if (!Array.isArray(raw.checkedComponents)) {
    fail('Field "checkedScope.checkedComponents" must be an array.');
  }
  const checkedComponents: AllergyCheckedComponent[] = raw.checkedComponents.map((entry, index) => {
    if (!isPlainObject(entry)) {
      fail(`checkedScope.checkedComponents[${index}] must be an object.`);
    }
    return {
      ingredientId: readDecimalId(
        entry.ingredientId,
        `checkedScope.checkedComponents[${index}].ingredientId`,
      ),
      name: readOptionalString(entry.name, `checkedScope.checkedComponents[${index}].name`) ?? null,
      verification: readVerificationWire(
        entry.verification,
        `checkedScope.checkedComponents[${index}].verification`,
      ),
      sourceId:
        readOptionalString(entry.sourceId, `checkedScope.checkedComponents[${index}].sourceId`) ??
        null,
    };
  });

  if (!Array.isArray(raw.matchBasis) || raw.matchBasis.length !== 1) {
    fail('Field "checkedScope.matchBasis" must be ["SAME_INGREDIENT"].');
  }
  if (raw.matchBasis[0] !== 'SAME_INGREDIENT') {
    fail(`Unsupported checkedScope.matchBasis "${String(raw.matchBasis[0])}".`);
  }

  if (!Array.isArray(raw.notChecked) || raw.notChecked.length === 0) {
    fail('Field "checkedScope.notChecked" must be a non-empty array.');
  }
  const seenNotChecked = new Set<NotCheckedScopeCode>();
  const notChecked: NotCheckedScopeCode[] = [];
  for (let index = 0; index < raw.notChecked.length; index += 1) {
    const entry = raw.notChecked[index];
    if (typeof entry !== 'string' || !hasOwn(NOT_CHECKED_SCOPE_DESCRIPTIONS, entry)) {
      fail(`Unknown checkedScope.notChecked[${index}] value "${String(entry)}".`);
    }
    if (!seenNotChecked.has(entry)) {
      seenNotChecked.add(entry);
      notChecked.push(entry);
    }
  }

  return {
    datasetVersionId,
    allergyListStatus,
    checkedAllergyIngredientIds,
    checkedComponents,
    matchBasis: ['SAME_INGREDIENT'],
    notChecked,
  };
}

function parseUnavailableChecks(raw: unknown): AllergyUnavailableCheck[] {
  if (!Array.isArray(raw)) {
    fail('Field "unavailableChecks" must be an array.');
  }

  return raw.map((entry, index) => {
    if (!isPlainObject(entry)) {
      fail(`unavailableChecks[${index}] must be an object.`);
    }
    const rawCode = entry.code;
    if (typeof rawCode !== 'string' || !hasOwn(CHECK_CODE_DESCRIPTIONS, rawCode)) {
      fail(`Unknown unavailableChecks[${index}].code "${String(rawCode)}".`);
    }

    const ingredientIds = readDecimalIdArray(
      entry.ingredientIds,
      `unavailableChecks[${index}].ingredientIds`,
    );

    if (!Array.isArray(entry.pairs)) {
      fail(`Field "unavailableChecks[${index}].pairs" must be an array.`);
    }
    const pairs: AllergyUnavailableCheckPair[] = entry.pairs.map((pair, pairIndex) => {
      if (!isPlainObject(pair)) {
        fail(`unavailableChecks[${index}].pairs[${pairIndex}] must be an object.`);
      }
      return {
        allergyIngredientId: readDecimalId(
          pair.allergyIngredientId,
          `unavailableChecks[${index}].pairs[${pairIndex}].allergyIngredientId`,
        ),
        componentIngredientId: readDecimalId(
          pair.componentIngredientId,
          `unavailableChecks[${index}].pairs[${pairIndex}].componentIngredientId`,
        ),
      };
    });

    return {
      code: rawCode,
      message: CHECK_CODE_DESCRIPTIONS[rawCode],
      ingredientIds,
      pairs,
    };
  });
}

function parseWarnings(
  raw: unknown,
  componentNameById: Map<string, string>,
): AllergyAssessmentWarning[] {
  if (!Array.isArray(raw)) {
    fail('Field "warnings" must be an array.');
  }

  const parsed = raw.map((entry, index): AllergyAssessmentWarning => {
    if (!isPlainObject(entry)) {
      fail(`warnings[${index}] must be an object.`);
    }

    if (entry.riskType !== 'ACTIVE_INGREDIENT_ALLERGY') {
      fail(`Unsupported warnings[${index}].riskType "${String(entry.riskType)}".`);
    }
    if (entry.matchBasis !== 'SAME_INGREDIENT') {
      fail(`Unsupported warnings[${index}].matchBasis "${String(entry.matchBasis)}".`);
    }

    const allergyIngredientId = readDecimalId(
      entry.allergyIngredientId,
      `warnings[${index}].allergyIngredientId`,
    );
    const componentIngredientId = readDecimalId(
      entry.componentIngredientId,
      `warnings[${index}].componentIngredientId`,
    );
    if (allergyIngredientId !== componentIngredientId) {
      fail(
        `warnings[${index}] ingredient ID mismatch for SAME_INGREDIENT ("${allergyIngredientId}" vs "${componentIngredientId}").`,
      );
    }

    const rawIngredientName = readOptionalString(
      entry.ingredientName,
      `warnings[${index}].ingredientName`,
    );
    const ingredientName =
      rawIngredientName ??
      componentNameById.get(componentIngredientId) ??
      `Etken Madde #${componentIngredientId}`;

    const componentVerification = readVerificationWire(
      entry.componentVerification,
      `warnings[${index}].componentVerification`,
    );
    const allergyRetired = readBoolean(entry.allergyRetired, `warnings[${index}].allergyRetired`);

    if (entry.sourceStatus !== 'CURRENT_KUB' && entry.sourceStatus !== 'CURRENT_KUB_NOT_FOUND') {
      fail(`Unknown warnings[${index}].sourceStatus "${String(entry.sourceStatus)}".`);
    }
    const sourceStatus: WarningSourceStatusWire = entry.sourceStatus;

    let source: AllergyAssessmentSource | null;
    if (sourceStatus === 'CURRENT_KUB') {
      if (isAbsent(entry.source)) {
        fail(`warnings[${index}] has sourceStatus CURRENT_KUB but source is missing.`);
      }
      source = parseSource(entry.source, `warnings[${index}].source`);
    } else {
      if (!isAbsent(entry.source)) {
        fail(`warnings[${index}] has sourceStatus CURRENT_KUB_NOT_FOUND but source is non-null.`);
      }
      source = null;
    }

    const message = readRequiredString(entry.message, `warnings[${index}].message`);

    return {
      riskType: 'ACTIVE_INGREDIENT_ALLERGY',
      allergyIngredientId,
      componentIngredientId,
      ingredientName,
      matchBasis: 'SAME_INGREDIENT',
      componentVerification,
      allergyRetired,
      sourceStatus,
      source,
      message,
    };
  });

  // Deterministic clinical priority: active allergies first, then CURRENT_KUB verified sources.
  return parsed.sort((left, right) => {
    if (left.allergyRetired !== right.allergyRetired) {
      return left.allergyRetired ? 1 : -1;
    }
    if (left.sourceStatus !== right.sourceStatus) {
      return left.sourceStatus === 'CURRENT_KUB' ? -1 : 1;
    }
    return 0;
  });
}

function parseNoMatch(raw: unknown): AllergyNoMatch {
  if (!isPlainObject(raw)) {
    fail('Field "noMatch" must be an object.');
  }
  if (raw.basis !== 'NO_MATCHING_INGREDIENT' && raw.basis !== 'NONE_REPORTED') {
    fail(`Unknown noMatch.basis "${String(raw.basis)}".`);
  }
  return {
    basis: raw.basis,
    message: readRequiredString(raw.message, 'noMatch.message'),
  };
}

function deduplicateSources(warnings: AllergyAssessmentWarning[]): AllergyAssessmentSource[] {
  const byId = new Map<string, AllergyAssessmentSource>();
  for (const warning of warnings) {
    if (!warning.source) {
      continue;
    }
    if (!byId.has(warning.source.id)) {
      byId.set(warning.source.id, warning.source);
    }
  }
  return Array.from(byId.values());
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

export function parseAllergyAssessmentResponse(
  payload: unknown,
  expectedProductId: string,
): AllergyAssessmentResult {
  if (typeof expectedProductId !== 'string' || !isValidMedicationId(expectedProductId.trim())) {
    fail('Expected product ID must be a valid decimal medication identifier.');
  }
  const normalizedExpectedId = expectedProductId.trim();

  if (!isPlainObject(payload)) {
    fail('Allergy assessment response payload must be an object.');
  }

  const rawStatus = readRequiredString(payload.assessmentStatus, 'assessmentStatus');
  if (rawStatus !== 'COMPLETE' && rawStatus !== 'INCOMPLETE' && rawStatus !== 'NOT_ASSESSED') {
    fail(`Unknown assessmentStatus "${rawStatus}".`);
  }

  const notice = parseNotice(payload.notice);

  if (!Array.isArray(payload.warnings)) {
    fail('Field "warnings" must be an array.');
  }
  if (!Array.isArray(payload.unavailableChecks)) {
    fail('Field "unavailableChecks" must be an array.');
  }

  if (rawStatus === NOT_ASSESSED_WIRE_STATUS) {
    const rawReason = readRequiredString(payload.reason, 'reason');
    if (!hasOwn(NOT_ASSESSED_REASON_DESCRIPTIONS, rawReason)) {
      fail(`Unknown NOT_ASSESSED reason "${rawReason}".`);
    }
    if (!isAbsent(payload.medication)) {
      fail('NOT_ASSESSED response must have medication = null.');
    }
    if (!isAbsent(payload.checkedScope)) {
      fail('NOT_ASSESSED response must have checkedScope = null.');
    }
    if (!isAbsent(payload.noMatch)) {
      fail('NOT_ASSESSED response must have noMatch = null.');
    }
    if (payload.warnings.length > 0 || payload.unavailableChecks.length > 0) {
      fail('NOT_ASSESSED response must not include warnings or unavailableChecks.');
    }
    throw new AllergyAssessmentNotAssessedError(rawReason, notice);
  }

  if (!isAbsent(payload.reason)) {
    fail(`${rawStatus} response must have reason = null.`);
  }

  const medication = parseMedicationRef(payload.medication, normalizedExpectedId);
  const checkedScope = parseCheckedScope(payload.checkedScope);
  const unavailableChecks = parseUnavailableChecks(payload.unavailableChecks);

  const componentNameById = new Map<string, string>();
  for (const component of checkedScope.checkedComponents) {
    if (component.name) {
      componentNameById.set(component.ingredientId, component.name);
    }
  }

  const warnings = parseWarnings(payload.warnings, componentNameById);

  let noMatch: AllergyNoMatch | null = null;
  if (rawStatus === 'COMPLETE') {
    if (unavailableChecks.length > 0) {
      fail('COMPLETE response must not contain unavailableChecks.');
    }
    if (warnings.length === 0) {
      if (isAbsent(payload.noMatch)) {
        fail('COMPLETE response without warnings must include noMatch.');
      }
      noMatch = parseNoMatch(payload.noMatch);

      if (checkedScope.allergyListStatus === 'NOT_RECORDED') {
        fail(
          'COMPLETE no-match response cannot have checkedScope.allergyListStatus = NOT_RECORDED.',
        );
      }
      if (checkedScope.checkedComponents.length === 0) {
        fail('COMPLETE no-match response must include at least one checked component.');
      }

      const checkedComponentIds = new Set(
        checkedScope.checkedComponents.map((component) => component.ingredientId),
      );
      const overlappingIngredientId = checkedScope.checkedAllergyIngredientIds.find((id) =>
        checkedComponentIds.has(id),
      );
      if (overlappingIngredientId !== undefined) {
        fail(
          `Contradictory ${noMatch.basis} response: allergy ingredient "${overlappingIngredientId}" overlaps with checkedComponents.`,
        );
      }

      if (noMatch.basis === 'NONE_REPORTED') {
        if (checkedScope.allergyListStatus !== 'NONE_REPORTED') {
          fail(
            `Contradictory NONE_REPORTED response: checkedScope.allergyListStatus must be NONE_REPORTED, received "${checkedScope.allergyListStatus}".`,
          );
        }
        if (checkedScope.checkedAllergyIngredientIds.length > 0) {
          fail(
            'Contradictory NONE_REPORTED response: checkedScope.checkedAllergyIngredientIds must be empty.',
          );
        }
      } else {
        if (checkedScope.allergyListStatus !== 'PRESENT') {
          fail(
            `Contradictory NO_MATCHING_INGREDIENT response: checkedScope.allergyListStatus must be PRESENT, received "${checkedScope.allergyListStatus}".`,
          );
        }
        if (checkedScope.checkedAllergyIngredientIds.length === 0) {
          fail(
            'COMPLETE no-match response with allergyListStatus = PRESENT must include at least one checkedAllergyIngredientId.',
          );
        }
      }
    } else if (!isAbsent(payload.noMatch)) {
      fail('COMPLETE response with warnings must have noMatch = null.');
    }
  } else {
    if (unavailableChecks.length === 0) {
      fail('INCOMPLETE response must contain at least one unavailableCheck.');
    }
    if (!isAbsent(payload.noMatch)) {
      fail('INCOMPLETE response must have noMatch = null.');
    }
  }

  // Explicit clinical priority: never hide allergy warnings behind incomplete status.
  const assessmentStatus: AllergyAssessmentStatus =
    rawStatus === 'COMPLETE' ? 'complete' : 'incomplete';
  const outcome: AllergyAssessmentOutcome =
    warnings.length > 0
      ? 'match_found'
      : assessmentStatus === 'incomplete'
        ? 'incomplete'
        : 'no_match_found';

  const seenCheckCodes = new Set<AllergyCheckCode>();
  const reasonCodes: AllergyCheckCode[] = [];
  const reasons: AllergyAssessmentReason[] = [];
  for (const check of unavailableChecks) {
    if (!seenCheckCodes.has(check.code)) {
      seenCheckCodes.add(check.code);
      reasonCodes.push(check.code);
      reasons.push({ code: check.code, message: check.message });
    }
  }

  const matchedAllergens = deduplicateStrings(warnings.map((warning) => warning.ingredientName));
  const sources = deduplicateSources(warnings);
  const notCheckedScope: AllergyNotCheckedItem[] = checkedScope.notChecked.map((code) => ({
    code,
    label: NOT_CHECKED_SCOPE_DESCRIPTIONS[code],
  }));

  return {
    productId: normalizedExpectedId,
    medication,
    assessmentStatus,
    outcome,
    warnings,
    matchedAllergens,
    noMatch,
    unavailableChecks,
    reasonCodes,
    reasons,
    checkedScope,
    notCheckedScope,
    sources,
    notice,
    disclaimer: notice.text,
  };
}
