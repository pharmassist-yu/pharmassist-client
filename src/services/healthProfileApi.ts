import { ApiError, apiRequest } from '@/services/api';
import { MAX_INT64 } from '@/services/int64Json';
import { getSessionGeneration, isNativeAuthPlatform, isSessionGenerationCurrent } from '@/services/authTransport';
import { MedicationSearchValidationError, searchMedications } from '@/services/medicationSearch';
import { validateHealthRecordSelection, validatePersonalHealthInformation } from '@/services/healthProfileValidation';
import type { HealthRecord, PersonalHealthInformation } from '@/types/healthProfile';

const BASE = '/api/v1/profile';
export const WHO_ATTRIBUTION = 'International Classification of Diseases, Eleventh Revision (ICD-11), World Health Organization (WHO) 2019';
export type ProfileSection = 'conditions' | 'allergies/active' | 'allergies/excipient' | 'medications';
export type ListStatus = 'NOT_RECORDED' | 'NONE_REPORTED' | 'PRESENT';
export type IntervalUnit = 'HOUR' | 'DAY' | 'WEEK' | 'MONTH';
export type FrequencyType = 'REGULAR' | 'AS_NEEDED';
// Safe integers retain their number representation; larger int64 values stay exact.
export type Int64 = number | bigint;
export interface Dosage {
  doseValue: number;
  doseUnitId: Int64;
  frequencyType: FrequencyType;
  doseCount: number | null;
  intervalValue: number | null;
  intervalUnit: IntervalUnit | null;
}
export interface DoseDraft {
  doseValue: string;
  doseUnitId: string;
  frequencyType: FrequencyType;
  doseCount: string;
  intervalValue: string;
  intervalUnit: string;
}
export interface CatalogOption extends HealthRecord {
  code?: string;
  uri?: string;
  detail?: string;
}
export interface ProfileEntry {
  entryId: string;
  version: Int64;
  catalogId: Int64;
  name: string | null;
  code?: string | null;
  uri?: string | null;
  dosage?: Dosage;
  unitCode?: string | null;
}
export interface ProfileList {
  version: Int64;
  status: ListStatus;
  items: ProfileEntry[];
}
export interface Demographics {
  version: Int64;
  birthDate: string | null;
  age: number | null;
  sex: 'FEMALE' | 'MALE' | null;
  pregnant: boolean | null;
  breastfeeding: boolean | null;
}
export interface ProfileSnapshot {
  demographics: Demographics;
  lists: Record<ProfileSection, ProfileList>;
}
export interface ProfileRequest {
  generation: number;
  signal?: AbortSignal;
}

export function profileRequest(signal?: AbortSignal): ProfileRequest {
  return { generation: getSessionGeneration(), signal };
}
export function isProfileRequestCurrent(request: ProfileRequest): boolean {
  return !request.signal?.aborted && isSessionGenerationCurrent(request.generation);
}
function assertCurrent(request: ProfileRequest) {
  if (!isProfileRequestCurrent(request)) {
    throw new ApiError('Superseded profile operation.', {
      code: 'CONFIG_ERROR',
      userMessage: 'Profil işlemi iptal edildi.',
    });
  }
}

function invalid(): never {
  throw new ApiError('Invalid health profile response.', {
    code: 'INVALID_RESPONSE',
    userMessage: 'Sunucudan geçersiz profil bilgisi alındı. Lütfen yeniden deneyin.',
  });
}
function object(value: unknown): Record<string, unknown> {
  if (value === null || typeof value !== 'object' || Array.isArray(value)) invalid();
  return value as Record<string, unknown>;
}
function array(value: unknown): unknown[] {
  if (!Array.isArray(value)) invalid();
  return value;
}
function integer(value: unknown, min = 1): number {
  if (typeof value !== 'number' || !Number.isSafeInteger(value) || value < min) invalid();
  return value;
}
function int64(value: unknown, min = 1): Int64 {
  if (typeof value === 'bigint') {
    if (value < BigInt(min) || value > MAX_INT64) invalid();
    return value <= BigInt(Number.MAX_SAFE_INTEGER) ? Number(value) : value;
  }
  return integer(value, min);
}
export function catalogIdFromString(value: string): Int64 | null {
  if (!/^[1-9]\d{0,18}$/.test(value)) return null;
  const exact = BigInt(value);
  return exact > MAX_INT64 ? null : int64(exact);
}
function nextVersion(value: Int64): Int64 {
  return int64(BigInt(int64(value, 0)) + BigInt(1));
}
function string(value: unknown): string {
  if (typeof value !== 'string' || !value.trim()) invalid();
  return value;
}
function nullableString(value: unknown): string | null {
  return value === null ? null : string(value);
}
function nullableBoolean(value: unknown): boolean | null {
  if (value !== null && typeof value !== 'boolean') invalid();
  return value;
}
function nullableInteger(value: unknown, min = 1): number | null {
  return value === null ? null : integer(value, min);
}
const ENTRY_ID = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;
const INTERVAL_UNITS = ['HOUR', 'DAY', 'WEEK', 'MONTH'] as const;
export const INTERVAL_LABELS: Record<IntervalUnit, string> = { HOUR: 'Saat', DAY: 'Gün', WEEK: 'Hafta', MONTH: 'Ay' };
function intervalUnit(value: unknown): IntervalUnit | null {
  if (value === null) return null;
  if (!INTERVAL_UNITS.includes(value as IntervalUnit)) invalid();
  return value as IntervalUnit;
}
export function parseDemographics(raw: unknown): Demographics {
  const value = object(raw);
  const birthDate = nullableString(value.birthDate);
  const age = nullableInteger(value.age, 0);
  if (birthDate !== null) {
    const date = new Date(birthDate + 'T00:00:00Z');
    if (!/^\d{4}-\d{2}-\d{2}$/.test(birthDate) || !Number.isFinite(date.getTime()) ||
        date.toISOString().slice(0, 10) !== birthDate) invalid();
  }
  if ((birthDate === null) !== (age === null)) invalid();
  if (value.sex !== 'FEMALE' && value.sex !== 'MALE' && value.sex !== null) invalid();
  return {
    version: int64(value.version, 0), birthDate, age,
    sex: value.sex,
    pregnant: nullableBoolean(value.pregnant),
    breastfeeding: nullableBoolean(value.breastfeeding),
  };
}
function parseEntry(section: ProfileSection, raw: unknown): ProfileEntry {
  const value = object(raw);
  const entryId = string(value.entryId);
  if (!ENTRY_ID.test(entryId)) invalid();
  const version = int64(value.version);
  if (section === 'conditions') {
    return { entryId, version, catalogId: int64(value.conditionId), name: nullableString(value.title),
      code: nullableString(value.code), uri: nullableString(value.uri) };
  }
  if (section === 'allergies/active' || section === 'allergies/excipient') {
    const active = section === 'allergies/active';
    if (value.type !== (active ? 'ACTIVE' : 'EXCIPIENT')) invalid();
    return { entryId, version, catalogId: int64(active ? value.activeIngredientId : value.excipientId), name: null };
  }
  int64(value.datasetVersionId);
  const doseValue = value.doseValue;
  if (typeof doseValue !== 'number' || !Number.isFinite(doseValue) || doseValue < 0.001 ||
      doseValue > 9999999.999 || Number(doseValue.toFixed(3)) !== doseValue) invalid();
  if (value.frequencyType !== 'REGULAR' && value.frequencyType !== 'AS_NEEDED') invalid();
  const doseCount = nullableInteger(value.doseCount);
  const intervalValue = nullableInteger(value.intervalValue);
  if ((doseCount !== null && doseCount > 2147483647) ||
      (intervalValue !== null && intervalValue > 2147483647)) invalid();
  const unit = intervalUnit(value.intervalUnit);
  const complete = doseCount !== null && intervalValue !== null && unit !== null;
  const absent = doseCount === null && intervalValue === null && unit === null;
  if (!complete && !(absent && value.frequencyType === 'AS_NEEDED')) invalid();
  return {
    entryId, version, catalogId: int64(value.medicationId),
    name: nullableString(value.productName), unitCode: nullableString(value.doseUnitCode),
    dosage: { doseValue, doseUnitId: int64(value.doseUnitId), frequencyType: value.frequencyType, doseCount, intervalValue, intervalUnit: unit },
  };
}
export function parseProfileList(section: ProfileSection, raw: unknown): ProfileList {
  const value = object(raw);
  if (value.status !== 'NOT_RECORDED' && value.status !== 'NONE_REPORTED' && value.status !== 'PRESENT') invalid();
  const items = array(value.items).map((entry) => parseEntry(section, entry));
  if ((value.status === 'PRESENT') !== (items.length > 0)) invalid();
  if (new Set(items.map((entry) => entry.entryId)).size !== items.length ||
      (section !== 'medications' && new Set(items.map((entry) => entry.catalogId)).size !== items.length)) invalid();
  return { version: int64(value.version, 0), status: value.status, items };
}
export function parseProfile(raw: unknown): ProfileSnapshot {
  const value = object(raw);
  const allergies = object(value.allergies);
  return {
    demographics: parseDemographics(value.demographics),
    lists: {
      conditions: parseProfileList('conditions', value.conditions),
      'allergies/active': parseProfileList('allergies/active', allergies.active),
      'allergies/excipient': parseProfileList('allergies/excipient', allergies.excipient),
      medications: parseProfileList('medications', value.medications),
    },
  };
}
async function requestProfile(path: string, request: ProfileRequest, method: 'GET' | 'POST' | 'PUT' | 'DELETE' = 'GET', body?: unknown, version?: Int64, entryVersion?: Int64): Promise<unknown> {
  assertCurrent(request);
  const headers: Record<string, string> = {};
  if (version !== undefined) headers['If-Match'] = `"${int64(version, 0)}"`;
  if (entryVersion !== undefined) headers['X-Entry-Version'] = String(int64(entryVersion));
  const response = await apiRequest<unknown>(BASE + path, {
    method, body, headers, signal: request.signal, sessionGeneration: request.generation,
    csrf: method !== 'GET' && !isNativeAuthPlatform(),
    timeoutMs: 15000, preserveInt64: true,
  });
  assertCurrent(request);
  return response.data;
}

export async function loadProfile(request: ProfileRequest) {
  return parseProfile(await requestProfile('', request));
}
export async function loadDemographics(request: ProfileRequest) {
  return parseDemographics(await requestProfile('/demographics', request));
}
export async function loadList(section: ProfileSection, request: ProfileRequest) {
  return parseProfileList(section, await requestProfile('/' + section, request));
}

function statusId(value: boolean | null): string {
  return value === null ? 'unspecified' : value ? 'yes' : 'no';
}
export function toPersonalInformation(demographics: Demographics, identity: { fullName: string; email?: string }): PersonalHealthInformation {
  return {
    fullName: identity.fullName, email: identity.email ?? '',
    dateOfBirth: demographics.birthDate?.split('-').reverse().join('.') ?? '',
    sexId: demographics.sex === 'FEMALE' ? 'female' : demographics.sex === 'MALE' ? 'male' : 'unspecified',
    pregnancyStatusId: statusId(demographics.pregnant),
    breastfeedingStatusId: statusId(demographics.breastfeeding),
  };
}
function toBoolean(id: string): boolean | null {
  return id === 'yes' ? true : id === 'no' ? false : null;
}
// Account identity is read-only; null demographic fields are valid in the current backend contract.
// Reuse existing date, sex and status validation for values the patient actually enters.
export function validateDemographicDraft(values: PersonalHealthInformation) {
  const errors = validatePersonalHealthInformation(values);
  delete errors.fullName;
  delete errors.email;
  if (!values.dateOfBirth.trim()) delete errors.dateOfBirth;
  return errors;
}
export function demographicsBody(values: PersonalHealthInformation) {
  if (Object.keys(validateDemographicDraft(values)).length) throw new Error('Geçersiz profil bilgileri.');
  return {
    birthDate: values.dateOfBirth.trim() ? values.dateOfBirth.trim().split('.').reverse().join('-') : null,
    sex: values.sexId === 'female' ? 'FEMALE' : values.sexId === 'male' ? 'MALE' : null,
    pregnant: toBoolean(values.pregnancyStatusId),
    breastfeeding: toBoolean(values.breastfeedingStatusId),
  };
}
export async function saveDemographics(values: PersonalHealthInformation, version: Int64, request: ProfileRequest) {
  const body = demographicsBody(values);
  const saved = parseDemographics(await requestProfile('/demographics', request, 'PUT', body, version));
  if (saved.version !== nextVersion(version) || saved.birthDate !== body.birthDate || saved.sex !== body.sex ||
      saved.pregnant !== body.pregnant || saved.breastfeeding !== body.breastfeeding) invalid();
  return saved;
}

export function validateCatalogSelection(selectedId: string | undefined, options: readonly CatalogOption[], entries: readonly ProfileEntry[], editingEntryId?: string) {
  return validateHealthRecordSelection(
    selectedId, options,
    entries.filter((entry) => entry.entryId !== editingEntryId).map((entry) => ({ id: String(entry.catalogId), name: entry.name ?? '' })),
  );
}
function selectionBody(section: Exclude<ProfileSection, 'medications'>, catalogId: Int64) {
  int64(catalogId);
  if (section === 'conditions') return { conditionId: catalogId };
  if (section === 'allergies/active') return { type: 'ACTIVE', activeIngredientId: catalogId };
  return { type: 'EXCIPIENT', excipientId: catalogId };
}

export function emptyDoseDraft(dosage?: Dosage): DoseDraft {
  return {
    doseValue: dosage ? String(dosage.doseValue) : '', doseUnitId: dosage ? String(dosage.doseUnitId) : '',
    frequencyType: dosage?.frequencyType ?? 'REGULAR', doseCount: dosage?.doseCount?.toString() ?? '',
    intervalValue: dosage?.intervalValue?.toString() ?? '', intervalUnit: dosage?.intervalUnit ?? '',
  };
}
// The backend rejects reusing a unit ID whose saved non-null code changed.
// Never silently convert the numeric dose to the new unit's meaning.
export function eligibleDoseUnits(entry: ProfileEntry | undefined, units: readonly CatalogOption[]): CatalogOption[] {
  return units.filter((unit) => !(entry?.dosage && entry.unitCode != null &&
    unit.id === String(entry.dosage.doseUnitId) && unit.name !== entry.unitCode));
}
export function doseUnitNeedsReview(entry: ProfileEntry | undefined, units: readonly CatalogOption[]): boolean {
  const dosage = entry?.dosage;
  if (!entry || !dosage) return false;
  const current = units.find((unit) => unit.id === String(dosage.doseUnitId));
  return !current || entry.unitCode == null || current.name !== entry.unitCode;
}
export function validateDosage(draft: DoseDraft, units: readonly CatalogOption[], entry?: ProfileEntry,
  explicitUnit?: { id: string; code: string }): { valid: true; dosage: Dosage } | { valid: false; message: string } {
  const value = draft.doseValue.trim().replace(',', '.');
  const parsed = Number(value);
  if (!/^\d{1,7}(?:\.\d{1,3})?$/.test(value) || parsed <= 0 || parsed > 9999999.999) {
    return { valid: false, message: 'Pozitif bir doz girin (en fazla 7 tam ve 3 ondalık basamak).' };
  }
  const unitId = catalogIdFromString(draft.doseUnitId);
  const unit = eligibleDoseUnits(entry, units).find((option) => option.id === draft.doseUnitId);
  if (unitId === null || !unit) return { valid: false, message: 'Geçerli bir doz birimi seçin.' };
  if ((doseUnitNeedsReview(entry, units) || explicitUnit) &&
      (explicitUnit?.id !== unit.id || explicitUnit.code !== unit.name)) {
    return { valid: false, message: 'Kayıtlı doz birimini güncel katalogdan tekrar seçin.' };
  }
  const doseCount = draft.doseCount.trim(), intervalValue = draft.intervalValue.trim();
  if (draft.frequencyType !== 'REGULAR' && draft.frequencyType !== 'AS_NEEDED') {
    return { valid: false, message: 'Geçerli bir kullanım türü seçin.' };
  }
  const absent = !doseCount && !intervalValue && !draft.intervalUnit;
  const whole = (text: string) => /^\d+$/.test(text) && Number(text) >= 1 && Number(text) <= 2147483647;
  const hasInterval = whole(doseCount) && whole(intervalValue) && INTERVAL_UNITS.includes(draft.intervalUnit as IntervalUnit);
  if (!hasInterval && !(absent && draft.frequencyType === 'AS_NEEDED')) {
    return { valid: false, message: 'Sıklık için pozitif tam sayı adet, aralık ve aralık birimi girin. Gerektiğinde kullanımda üçü de boş bırakılabilir.' };
  }
  return { valid: true, dosage: {
    doseValue: parsed, doseUnitId: unitId, frequencyType: draft.frequencyType,
    doseCount: absent ? null : Number(doseCount), intervalValue: absent ? null : Number(intervalValue),
    intervalUnit: absent ? null : draft.intervalUnit as IntervalUnit,
  } };
}

type ListMutation =
  | { action: 'add'; catalogId: Int64; dosage?: Dosage; expectedUnitCode?: string; previousEntryIds: readonly string[] }
  | { action: 'edit'; entry: ProfileEntry; catalogId: Int64; dosage?: Dosage; expectedUnitCode?: string }
  | { action: 'remove'; entry: ProfileEntry }
  | { action: 'status'; status: Exclude<ListStatus, 'PRESENT'> };

function matchesDosage(entry: ProfileEntry, dosage: Dosage, expectedUnitCode: string): boolean {
  const actual = entry.dosage;
  return !!actual && entry.unitCode === expectedUnitCode && actual.doseValue === dosage.doseValue &&
    actual.doseUnitId === dosage.doseUnitId && actual.frequencyType === dosage.frequencyType &&
    actual.doseCount === dosage.doseCount && actual.intervalValue === dosage.intervalValue &&
    actual.intervalUnit === dosage.intervalUnit;
}
export async function mutateProfileList(section: ProfileSection, listVersion: Int64, mutation: ListMutation, request: ProfileRequest) {
  let path = '/' + section;
  let method: 'POST' | 'PUT' | 'DELETE';
  let body: unknown;
  let entryVersion: Int64 | undefined;
  if (mutation.action === 'status') {
    path += '/status';
    method = 'PUT';
    body = { status: mutation.status };
  } else {
    if (mutation.action === 'add') {
      method = 'POST';
    } else {
      if (!ENTRY_ID.test(mutation.entry.entryId)) invalid();
      path += '/' + mutation.entry.entryId;
      entryVersion = mutation.entry.version;
      method = mutation.action === 'edit' ? 'PUT' : 'DELETE';
    }
    if (mutation.action !== 'remove') {
      if (section === 'medications') {
        if (!mutation.dosage || !mutation.expectedUnitCode) throw new Error('Doz bilgileri gerekli.');
        int64(mutation.dosage.doseUnitId);
        if (mutation.action === 'edit' && mutation.entry.catalogId !== mutation.catalogId) throw new Error('İlaç değiştirilemez.');
        body = mutation.action === 'add' ? { medicationId: int64(mutation.catalogId), ...mutation.dosage } : mutation.dosage;
      } else {
        body = selectionBody(section, mutation.catalogId);
      }
    }
  }
  const saved = parseProfileList(section, await requestProfile(path, request, method, body, listVersion, entryVersion));
  if (saved.version !== nextVersion(listVersion)) invalid();
  if (mutation.action === 'status' && saved.status !== mutation.status) invalid();
  if (mutation.action === 'remove' && saved.items.some((entry) => entry.entryId === mutation.entry.entryId)) invalid();
  if (mutation.action === 'edit' || mutation.action === 'add') {
    const candidates = saved.items.filter((entry) => mutation.action === 'edit'
      ? entry.entryId === mutation.entry.entryId && entry.version === nextVersion(mutation.entry.version)
      : !mutation.previousEntryIds.includes(entry.entryId));
    if (candidates.length !== 1 || candidates[0].catalogId !== mutation.catalogId ||
        (mutation.action === 'add' && candidates[0].version !== 1)) invalid();
    if (section === 'medications' && (!mutation.dosage || !mutation.expectedUnitCode ||
        !matchesDosage(candidates[0], mutation.dosage, mutation.expectedUnitCode))) invalid();
  }
  return saved;
}

function option(id: unknown, name: unknown, extra: Partial<CatalogOption> = {}): CatalogOption {
  return { id: String(int64(id)), name: string(name), ...extra };
}
export async function loadAllergyOptions(section: 'allergies/active' | 'allergies/excipient', request: ProfileRequest): Promise<CatalogOption[]> {
  const active = section === 'allergies/active';
  const raw = await requestProfile(active ? '/catalog/active-ingredients' : '/catalog/excipients', request);
  return array(raw).map((row) => { const r = object(row); return option(active ? r.activeIngredientId : r.excipientId, r.name); });
}
export async function loadDoseUnits(request: ProfileRequest) {
  return array(await requestProfile('/catalog/dose-units', request)).map((row) => {
    const r = object(row); return option(r.doseUnitId, r.code);
  });
}
export async function searchProfileCatalog(section: ProfileSection, query: string, request: ProfileRequest): Promise<CatalogOption[]> {
  assertCurrent(request);
  const q = query.trim();
  if (q.length < 2 || q.length > 100 || /[\u0000-\u001f\u007f]/.test(q)) throw new Error('Arama için 2–100 karakter girin.');
  if (section === 'conditions') {
    const raw = object(await requestProfile('/catalog/conditions?q=' + encodeURIComponent(q), request));
    return array(raw.items).map((row) => {
      const r = object(row);
      return option(r.conditionId, r.title, { code: string(r.code), uri: string(r.uri) });
    });
  }
  if (section === 'medications') {
    const results = await searchMedications({ query: q, signal: request.signal, sessionGeneration: request.generation });
    assertCurrent(request);
    return results.items.map((item) => {
      const id = catalogIdFromString(item.id);
      if (id === null) invalid();
      return option(id, item.name, { detail: [item.strength, item.pharmaceuticalForm].filter(Boolean).join(' · ') });
    });
  }
  const options = await loadAllergyOptions(section, request);
  return options.filter((item) => item.name.toLocaleLowerCase('tr').includes(q.toLocaleLowerCase('tr')));
}

export function profileErrorMessage(error: unknown): string {
  if (error instanceof MedicationSearchValidationError) return error.message;
  if (error instanceof ApiError) {
    if (error.status === 412 || error.status === 428) return 'Kayıt sunucuda değişmiş olabilir. Güncel verileri alıp değişikliklerinizi kontrol edin.';
    const data = error.data;
    // Only display known, fixed backend messages; do not reflect arbitrary server content or health data.
    if (data && typeof data === 'object' && 'code' in data) {
      switch (data.code) {
        case 'DUPLICATE_PROFILE_ENTRY': return 'Bu kayıt zaten mevcut.';
        case 'INVALID_CATALOG_REFERENCE': return 'Seçilen katalog kaydı artık kullanılamıyor.';
        case 'LIST_STATUS_CONFLICT': return 'Liste durumu kayıtlarla uyuşmuyor.';
        case 'PROFILE_UNAVAILABLE': return 'Sağlık profili hizmeti şu anda kullanılamıyor.';
        case 'TCKN_REQUIRED': return 'Profil erişimi için TCKN kaydı gereklidir.';
        case 'FREQUENCY_INVALID': return 'Kullanım sıklığı bilgileri geçersiz.';
        case 'DOSE_OUT_OF_RANGE': case 'DOSE_PRECISION_EXCEEDED': return 'Doz değeri geçersiz.';
      }
    }
    return error.userMessage;
  }
  return error instanceof Error && error.message === 'Arama için 2–100 karakter girin.' ? error.message : 'İşlem tamamlanamadı. Lütfen yeniden deneyin.';
}
