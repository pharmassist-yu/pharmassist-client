import { useIsDesktop } from '@/components/AppShell';
import { useCallback, useEffect, useRef, useState } from 'react';
import { Ionicons } from '@expo/vector-icons';
import {
  ActivityIndicator, Keyboard, KeyboardAvoidingView, Modal, Platform, Pressable, ScrollView,
  StyleSheet, Text, TextInput, View,
} from 'react-native';
import { Colors } from '@/constants/colors';
import { FontSizes } from '@/constants/typography';
import {
  catalogIdFromString, doseUnitNeedsReview, eligibleDoseUnits, emptyDoseDraft, INTERVAL_LABELS, isProfileRequestCurrent, loadAllergyOptions, loadDoseUnits, loadList,
  mutateProfileList, profileErrorMessage, searchProfileCatalog, validateCatalogSelection, validateDosage, WHO_ATTRIBUTION,
  type CatalogOption, type Dosage, type DoseDraft, type ListStatus, type ProfileEntry, type ProfileList,
  type ProfileRequest, type ProfileSection,
} from '@/services/healthProfileApi';
import { useAuth } from '@/contexts/AuthContext';

const CONFIG = {
  conditions: { title: 'Kronik Rahatsızlıklar', item: 'Rahatsızlık', icon: 'pulse-outline' },
  'allergies/active': { title: 'Etken Madde Alerjileri', item: 'Etken madde alerjisi', icon: 'warning-outline' },
  'allergies/excipient': { title: 'Yardımcı Madde Alerjileri', item: 'Yardımcı madde alerjisi', icon: 'warning-outline' },
  medications: { title: 'İlaçlarım', item: 'İlaç', icon: 'medical-outline' },
} as const;
const EMPTY_LABELS: Record<Exclude<ListStatus, 'PRESENT'>, string> = {
  NOT_RECORDED: 'Henüz bilgi bildirilmedi.',
  NONE_REPORTED: 'Yok olarak bildirildi.',
};

type Editor = {
  action: 'add' | 'edit' | 'remove';
  entry?: ProfileEntry;
  selected?: CatalogOption;
  dose: DoseDraft;
  explicitUnit?: { id: string; code: string };
};
type CatalogState = { loading: boolean; options: CatalogOption[]; error: string | null };
const EMPTY_CATALOG: CatalogState = { loading: false, options: [], error: null };

function entryName(entry: ProfileEntry, options: CatalogOption[], section: ProfileSection) {
  return entry.name ?? options.find((option) => option.id === String(entry.catalogId))?.name ??
    `${CONFIG[section].item} (ID: ${entry.catalogId}; ad bilgisi mevcut değil)`;
}
function entryDetail(entry: ProfileEntry): string | undefined {
  const dose = entry.dosage;
  if (!dose) return entry.code ?? undefined;
  const frequency = dose.intervalUnit && dose.doseCount !== null && dose.intervalValue !== null
    ? `${dose.intervalValue} ${INTERVAL_LABELS[dose.intervalUnit].toLocaleLowerCase('tr')} başına ${dose.doseCount} kez`
    : 'Sıklık belirtilmedi';
  return `${dose.doseValue} ${entry.unitCode ?? `Birim ID: ${dose.doseUnitId}`} · ${dose.frequencyType === 'AS_NEEDED' ? 'Gerektiğinde · ' : ''}${frequency}`;
}

function ActionButton({ title, onPress, disabled, primary = false, danger = false }: {
  title: string; onPress: () => void; disabled?: boolean; primary?: boolean; danger?: boolean;
}) {
  return (
    <Pressable accessibilityRole="button" disabled={disabled} onPress={onPress}
      style={[styles.button, primary && styles.primaryButton, danger && styles.dangerButton, disabled && styles.disabled]}>
      <Text style={[styles.buttonText, (primary || danger) && styles.primaryText]}>{title}</Text>
    </Pressable>
  );
}

function OptionList({ label, options, selectedId, onSelect, disabled }: {
  label: string; options: CatalogOption[]; selectedId?: string; onSelect: (option: CatalogOption) => void; disabled?: boolean;
}) {
  return (
    <View style={styles.group} accessibilityRole="radiogroup" accessibilityLabel={label}>
      <Text style={styles.label}>{label}</Text>
      {options.map((option) => (
        <Pressable accessibilityRole="radio" accessibilityState={{ checked: option.id === selectedId, disabled }}
          disabled={disabled} key={option.id} onPress={() => onSelect(option)}
          style={[styles.option, option.id === selectedId && styles.optionSelected]}>
          <Ionicons name={option.id === selectedId ? 'radio-button-on' : 'radio-button-off'} size={18} color={Colors.primary} />
          <View style={styles.optionText}>
            <Text style={styles.label}>{option.name}</Text>
            {option.code && <Text style={styles.muted}>{option.code}</Text>}
            {option.uri && <Text selectable style={styles.muted}>{option.uri}</Text>}
            {option.detail ? <Text style={styles.muted}>{option.detail}</Text> : null}
          </View>
        </Pressable>
      ))}
    </View>
  );
}

export function ProfileListSection({ section, initialList, generation }: {
  section: ProfileSection; initialList: ProfileList; generation: number;
}) {
  const config = CONFIG[section];
  const isDesktop = useIsDesktop();
  const isAllergy = section === 'allergies/active' || section === 'allergies/excipient';
  const isMedication = section === 'medications';
  const { reportActivity } = useAuth();
  const [list, setList] = useState(initialList);
  const [editor, setEditor] = useState<Editor | null>(null);
  const [query, setQuery] = useState('');
  const [catalog, setCatalog] = useState<CatalogState>(EMPTY_CATALOG);
  const [units, setUnits] = useState<CatalogState>(EMPTY_CATALOG);
  const [search, setSearch] = useState<CatalogState>(EMPTY_CATALOG);
  const [searched, setSearched] = useState(false);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [editorError, setEditorError] = useState<string | null>(null);
  const [success, setSuccess] = useState<string | null>(null);
  const [editorRefreshed, setEditorRefreshed] = useState(false);
  const busyRef = useRef(false);
  const scope = useRef<AbortController | null>(null);
  const searchController = useRef<AbortController | null>(null);
  const catalogController = useRef<AbortController | null>(null);
  const unitsController = useRef<AbortController | null>(null);
  const request = useCallback((): ProfileRequest | null => {
    const signal = scope.current?.signal;
    return signal ? { generation, signal } : null;
  }, [generation]);

  const fetchCatalog = useCallback(async (kind: 'allergies' | 'units') => {
    const owner = request();
    if (!owner || !isProfileRequestCurrent(owner)) return;
    const controllerRef = kind === 'units' ? unitsController : catalogController;
    controllerRef.current?.abort();
    const controller = new AbortController();
    controllerRef.current = controller;
    const req = { generation, signal: controller.signal };
    const setState = kind === 'units' ? setUnits : setCatalog;
    setState((current) => ({ ...current, loading: true, error: null }));
    try {
      const options = kind === 'units'
        ? await loadDoseUnits(req)
        : section === 'allergies/active' || section === 'allergies/excipient'
          ? await loadAllergyOptions(section, req)
          : [];
      if (isProfileRequestCurrent(req)) setState({ loading: false, options, error: null });
    } catch (failure) {
      if (isProfileRequestCurrent(req)) setState((current) => ({ ...current, loading: false, error: profileErrorMessage(failure) }));
    }
  }, [generation, request, section]);

  const cancelCatalogRequests = useCallback(() => {
  catalogController.current?.abort();
  unitsController.current?.abort();
  searchController.current?.abort();
}, []);

useEffect(() => {
  const controller = new AbortController();
  scope.current = controller;

  if (isAllergy) void fetchCatalog('allergies');
  if (isMedication) void fetchCatalog('units');

  return () => {
    controller.abort();
    cancelCatalogRequests();
    scope.current = null;
  };
}, [fetchCatalog, isAllergy, isMedication, cancelCatalogRequests]);

  const closeEditor = () => {
    if (busyRef.current) return;
    searchController.current?.abort();
    setSearch(EMPTY_CATALOG);
    setEditor(null);
    setEditorError(null);
    setEditorRefreshed(false);
  };
  const openEditor = (action: Editor['action'], entry?: ProfileEntry) => {
    if (busyRef.current) return;
    reportActivity();
    Keyboard.dismiss();
    setSuccess(null); setError(null); setEditorError(null); setQuery('');
    setEditorRefreshed(false);
    setSearch(EMPTY_CATALOG); setSearched(false);
    if (isMedication && action !== 'remove') void fetchCatalog('units');
    setEditor({
      action, entry,
      selected: entry ? { id: String(entry.catalogId), name: entryName(entry, catalog.options, section), code: entry.code ?? undefined, uri: entry.uri ?? undefined } : undefined,
      dose: emptyDoseDraft(entry?.dosage),
    });
  };

  const changeQuery = (value: string) => {
    searchController.current?.abort();
    setQuery(value);
    setSearch(EMPTY_CATALOG);
    setSearched(false);
  };
  const runSearch = async () => {
    const owner = request();
    if (!owner || !isProfileRequestCurrent(owner) || busyRef.current) return;
    reportActivity();
    searchController.current?.abort();
    const controller = new AbortController();
    searchController.current = controller;
    const req = { generation, signal: controller.signal };
    setSearch({ loading: true, options: [], error: null }); setSearched(true);
    try {
      const options = await searchProfileCatalog(section, query, req);
      if (isProfileRequestCurrent(req)) setSearch({ loading: false, options, error: null });
    } catch (failure) {
      if (isProfileRequestCurrent(req)) setSearch({ loading: false, options: [], error: profileErrorMessage(failure) });
    }
  };

  const changeDose = (key: keyof DoseDraft, value: string) => {
    if (busyRef.current) return;
    setEditor((current) => current ? { ...current, dose: { ...current.dose, [key]: value } } : current);
    setEditorError(null);
  };
  const selectDoseUnit = (option: CatalogOption) => {
    if (busyRef.current) return;
    setEditor((current) => current ? { ...current, dose: { ...current.dose, doseUnitId: option.id },
      explicitUnit: { id: option.id, code: option.name } } : current);
    setEditorError(null);
  };
  const selectOption = (selected: CatalogOption) => {
    if (busyRef.current) return;
    setEditor((current) => current ? { ...current, selected } : current);
    setEditorError(null);
  };
  const acquire = () => {
    const req = request();
    if (busyRef.current || !req || !isProfileRequestCurrent(req)) return null;
    busyRef.current = true;
    setBusy(true);
    setSuccess(null);
    reportActivity();
    return req;
  };
  const release = (req: ProfileRequest) => {
    if (isProfileRequestCurrent(req)) { busyRef.current = false; setBusy(false); }
  };

  const saveEditor = async () => {
    if (!editor || busyRef.current) return;
    if (editor.entry) {
      const current = list.items.find((entry) => entry.entryId === editor.entry?.entryId);
      if (!current || current.version !== editor.entry.version) {
        setEditorError('Kayıt başka bir oturumda değişmiş veya silinmiş. Taslağınız korunuyor; güncel kaydı incelemek için bu pencereyi kapatıp yeniden açın.');
        return;
      }
    }
    let mutation: Parameters<typeof mutateProfileList>[2];
    if (editor.action === 'remove') {
      if (!editor.entry) return;
      mutation = { action: 'remove', entry: editor.entry };
    } else {
      const selection = validateCatalogSelection(editor.selected?.id, editor.selected ? [editor.selected] : [], isMedication ? [] : list.items, editor.entry?.entryId);
      if (!selection.valid) { setEditorError(selection.message); return; }
      let dosage: Dosage | undefined;
      let expectedUnitCode: string | undefined;
      if (isMedication) {
        if (units.loading || units.error) { setEditorError('Güncel doz birimlerini yükleyip yeniden deneyin.'); return; }
        const validation = validateDosage(editor.dose, units.options, editor.entry, editor.explicitUnit);
        if (!validation.valid) { setEditorError(validation.message); return; }
        dosage = validation.dosage;
        expectedUnitCode = units.options.find((unit) => unit.id === String(validation.dosage.doseUnitId))?.name;
      }
      const catalogId = catalogIdFromString(selection.record.id);
      if (catalogId === null) { setEditorError('Geçerli bir katalog kaydı seçin.'); return; }
      if (editor.action === 'edit' && editor.entry) {
        mutation = { action: 'edit', entry: editor.entry, catalogId, dosage, expectedUnitCode };
      } else {
        mutation = { action: 'add', catalogId, dosage, expectedUnitCode, previousEntryIds: list.items.map((entry) => entry.entryId) };
      }
    }
    const req = acquire();
    if (!req) return;
    setEditorError(null);
    try {
      const next = await mutateProfileList(section, list.version, mutation, req);
      if (isProfileRequestCurrent(req)) {
        setList(next);
        setEditor(null);
        searchController.current?.abort();
        setSuccess('Değişiklikler kaydedildi.');
      }
    } catch (failure) {
      if (isProfileRequestCurrent(req)) setEditorError(profileErrorMessage(failure));
    } finally { release(req); }
  };

  const declareStatus = async (status: Exclude<ListStatus, 'PRESENT'>) => {
    const req = acquire();
    if (!req) return;
    setError(null);
    try {
      const next = await mutateProfileList(section, list.version, { action: 'status', status }, req);
      if (isProfileRequestCurrent(req)) { setList(next); setSuccess('Liste durumu kaydedildi.'); }
    } catch (failure) {
      if (isProfileRequestCurrent(req)) setError(profileErrorMessage(failure));
    } finally { release(req); }
  };

  const refresh = async () => {
    const req = acquire();
    if (!req) return;
    try {
      const next = await loadList(section, req);
      if (isProfileRequestCurrent(req)) {
        setList(next); setError(null);
        if (editor) {
          setEditorRefreshed(true);
          const changed = editor.entry && !next.items.some((entry) => entry.entryId === editor.entry?.entryId && entry.version === editor.entry?.version);
          setEditorError(changed
            ? 'Güncel kayıt değişmiş veya silinmiş. Taslağınız korunuyor; yeniden düzenlemek için pencereyi kapatıp güncel kaydı açın.'
            : 'Güncel liste alındı. Seçiminizi kontrol edip yeniden kaydedebilirsiniz.');
        }
      }
    } catch (failure) {
      if (isProfileRequestCurrent(req)) (editor ? setEditorError : setError)(profileErrorMessage(failure));
    } finally { release(req); }
  };

  const allergyMatches = catalog.options.filter((option) => option.name.toLocaleLowerCase('tr').includes(query.trim().toLocaleLowerCase('tr')));
  const candidates = isAllergy ? allergyMatches : search.options;
  const shown = candidates.slice(0, 40);
  const present = list.status === 'PRESENT';
  return (
    <View style={[styles.card, isAllergy && isDesktop && { flex: 1 }]}>
      <View style={styles.header}>
        <View style={styles.icon}><Ionicons name={config.icon} size={20} color={Colors.primary} /></View>
        <Text style={styles.title}>{config.title}</Text>
        <ActionButton title="Ekle" disabled={busy} onPress={() => openEditor('add')} />
      </View>
      {present ? list.items.map((entry) => (
        <View key={entry.entryId} style={styles.record}>
          <View style={styles.optionText}>
            <Text style={styles.label}>{entryName(entry, catalog.options, section)}</Text>
            {entryDetail(entry) && <Text style={styles.muted}>{entryDetail(entry)}</Text>}
            {entry.uri && <Text selectable style={styles.muted}>{entry.uri}</Text>}
          </View>
          <Pressable disabled={busy} accessibilityRole="button" accessibilityLabel={`${entryName(entry, catalog.options, section)} düzenle`}
            onPress={() => openEditor('edit', entry)} style={styles.iconButton}>
            <Ionicons name="create-outline" color={Colors.textSecondary} size={20} />
          </Pressable>
          <Pressable disabled={busy} accessibilityRole="button" accessibilityLabel={`${entryName(entry, catalog.options, section)} sil`}
            onPress={() => openEditor('remove', entry)} style={styles.iconButton}>
            <Ionicons name="trash-outline" color={Colors.danger} size={20} />
          </Pressable>
        </View>
      )) : (
        <View style={styles.group}>
          <Text style={styles.muted}>{EMPTY_LABELS[list.status as Exclude<ListStatus, 'PRESENT'>]}</Text>
          <ActionButton disabled={busy} title={list.status === 'NOT_RECORDED' ? 'Yok olarak bildir' : 'Belirtilmedi olarak işaretle'}
            onPress={() => void declareStatus(list.status === 'NOT_RECORDED' ? 'NONE_REPORTED' : 'NOT_RECORDED')} />
        </View>
      )}
      {isAllergy && catalog.loading && <ActivityIndicator color={Colors.primary} />}
      {isAllergy && catalog.error && (
        <View style={styles.group}>
          <Text style={styles.error}>{catalog.error} Kayıtlar mevcut kimlikleriyle gösterilir.</Text>
          <ActionButton title="Alerji kataloğunu tekrar yükle" disabled={busy} onPress={() => void fetchCatalog('allergies')} />
        </View>
      )}
      {section === 'conditions' && <Text style={styles.muted}>{WHO_ATTRIBUTION}</Text>}
      {success && <Text accessibilityLiveRegion="polite" style={styles.success}>{success}</Text>}
      {error && <View style={styles.group}><Text accessibilityRole="alert" style={styles.error}>{error}</Text>
        <ActionButton title="Güncel listeyi getir" disabled={busy} onPress={() => void refresh()} /></View>}
      {busy && !editor && <ActivityIndicator color={Colors.primary} />}

      {editor && (
        <Modal visible transparent animationType="fade" onRequestClose={closeEditor}>
          <KeyboardAvoidingView style={styles.backdrop} behavior={Platform.OS === 'ios' ? 'padding' : Platform.OS === 'android' ? 'height' : undefined}>
            <View style={styles.modal}>
              <View style={styles.header}>
                <Text style={styles.title}>{editor.action === 'add' ? `${config.item} ekle` : editor.action === 'edit' ? `${config.item} düzenle` : 'Kaydı kaldır'}</Text>
                <Pressable accessibilityRole="button" accessibilityLabel="Pencereyi kapat" disabled={busy} onPress={closeEditor} style={styles.iconButton}>
                  <Ionicons name="close" size={22} color={Colors.textSecondary} />
                </Pressable>
              </View>
              <ScrollView style={styles.modalScroll} contentContainerStyle={styles.group} keyboardShouldPersistTaps="handled">
                {editor.action === 'remove' ? (
                  <Text style={styles.label}>“{editor.entry ? entryName(editor.entry, catalog.options, section) : ''}” kaydını kaldırmak istediğinizden emin misiniz?</Text>
                ) : (
                  <>
                    {editor.selected && <View style={styles.selected}>
                      <Text style={styles.label}>Seçilen: {editor.selected.name}</Text>
                      {editor.selected.code && <Text style={styles.muted}>{editor.selected.code}</Text>}
                      {editor.selected.uri && <Text selectable style={styles.muted}>{editor.selected.uri}</Text>}
                    </View>}
                    {!(isMedication && editor.action === 'edit') && (
                      <>
                        <TextInput accessibilityLabel={`${config.item} ara`} editable={!busy}
                          value={query} onChangeText={changeQuery} maxLength={100} placeholder={`${config.item} ara`}
                          placeholderTextColor={Colors.textMuted} style={styles.input}
                          onSubmitEditing={isAllergy ? undefined : () => void runSearch()} returnKeyType="search" />
                        {!isAllergy && <ActionButton title="Ara" disabled={busy || search.loading || query.trim().length < 2} onPress={() => void runSearch()} />}
                        {(isAllergy ? catalog.loading : search.loading) && <ActivityIndicator color={Colors.primary} />}
                        {(isAllergy ? catalog.error : search.error) && <Text style={styles.error}>{isAllergy ? catalog.error : search.error}</Text>}
                        {isAllergy && catalog.error && <ActionButton title="Kataloğu tekrar yükle" disabled={busy} onPress={() => void fetchCatalog('allergies')} />}
                        {shown.length > 0 && <OptionList label="Katalog seçenekleri" options={shown} selectedId={editor.selected?.id} onSelect={selectOption} disabled={busy} />}
                        {(isAllergy ? !catalog.loading && !catalog.error : searched && !search.loading && !search.error) && !shown.length && <Text style={styles.muted}>Sonuç bulunamadı.</Text>}
                        {candidates.length > shown.length && <Text style={styles.muted}>İlk {shown.length} sonuç gösteriliyor. Daha dar bir arama yapabilirsiniz.</Text>}
                        {section === 'conditions' && <Text style={styles.muted}>{WHO_ATTRIBUTION}</Text>}
                      </>
                    )}
                    {isMedication && (
                      <View style={styles.group}>
                        <Text style={styles.label}>Doz</Text>
                        <TextInput accessibilityLabel="Doz" editable={!busy} keyboardType="decimal-pad" value={editor.dose.doseValue}
                          onChangeText={(value) => changeDose('doseValue', value)} placeholder="Doz" maxLength={12} style={styles.input} />
                        {units.loading && <ActivityIndicator color={Colors.primary} />}
                        {units.error && <><Text style={styles.error}>{units.error}</Text>
                          <ActionButton title="Doz birimlerini tekrar yükle" disabled={busy} onPress={() => void fetchCatalog('units')} /></>}
                        {!units.loading && !units.error && !units.options.length && <Text style={styles.muted}>Doz birimi bulunamadı.</Text>}
                        {!units.loading && !units.error && doseUnitNeedsReview(editor.entry, units.options) && (
                          <View style={styles.group}>
                            <Text style={styles.muted}>Kayıtlı kullanım: {editor.entry && entryDetail(editor.entry)}</Text>
                            <Text style={styles.error}>Kayıtlı doz birimi güncel katalogla uyuşmuyor. Dozu kontrol edip geçerli bir birim seçin.</Text>
                          </View>
                        )}
                        <OptionList label="Doz birimi" options={eligibleDoseUnits(editor.entry, units.options)}
                          selectedId={doseUnitNeedsReview(editor.entry, units.options) && !editor.explicitUnit ? undefined : editor.dose.doseUnitId}
                          disabled={busy || units.loading || !!units.error} onSelect={selectDoseUnit} />
                        <OptionList label="Kullanım türü" options={[{ id: 'REGULAR', name: 'Düzenli' }, { id: 'AS_NEEDED', name: 'Gerektiğinde' }]}
                          selectedId={editor.dose.frequencyType} disabled={busy} onSelect={(option) => changeDose('frequencyType', option.id)} />
                        {editor.dose.frequencyType === 'AS_NEEDED' && <Text style={styles.muted}>Sıklık belirtilmeyecekse aşağıdaki üç alanı da boş bırakın.</Text>}
                        <Text style={styles.label}>Aralık süresi</Text>
                        <TextInput accessibilityLabel="Aralık süresi" editable={!busy} keyboardType="number-pad" value={editor.dose.intervalValue}
                          onChangeText={(value) => changeDose('intervalValue', value)} maxLength={10} style={styles.input} />
                        <OptionList label="Aralık birimi" options={Object.entries(INTERVAL_LABELS).map(([id, name]) => ({ id, name }))}
                          selectedId={editor.dose.intervalUnit} disabled={busy} onSelect={(option) => changeDose('intervalUnit', option.id)} />
                        <Text style={styles.label}>Aralık başına kullanım sayısı</Text>
                        <TextInput accessibilityLabel="Aralık başına kullanım sayısı" editable={!busy} keyboardType="number-pad" value={editor.dose.doseCount}
                          onChangeText={(value) => changeDose('doseCount', value)} maxLength={10} style={styles.input} />
                        {editor.dose.frequencyType === 'AS_NEEDED' && <ActionButton title="Sıklık alanlarını temizle" disabled={busy} onPress={() => {
                          setEditor((current) => current ? { ...current, dose: { ...current.dose, doseCount: '', intervalValue: '', intervalUnit: '' } } : current);
                        }} />}
                      </View>
                    )}
                  </>
                )}
                {editorRefreshed && (
                  <View style={styles.group}>
                    <Text style={styles.label}>Sunucudaki güncel liste</Text>
                    {list.items.length === 0 ? <Text style={styles.muted}>{EMPTY_LABELS[list.status as Exclude<ListStatus, 'PRESENT'>]}</Text>
                      : list.items.map((entry) => (
                        <View key={entry.entryId} style={styles.selected}>
                          <Text style={styles.label}>{entryName(entry, catalog.options, section)}</Text>
                          {entryDetail(entry) && <Text style={styles.muted}>{entryDetail(entry)}</Text>}
                        </View>
                      ))}
                  </View>
                )}
                {editorError && <View style={styles.group}><Text accessibilityRole="alert" style={styles.error}>{editorError}</Text>
                  <ActionButton title="Güncel listeyi getir (taslağı koru)" disabled={busy} onPress={() => void refresh()} /></View>}
              </ScrollView>
              <View style={styles.actions}>
                {busy && <ActivityIndicator color={Colors.primary} />}
                <ActionButton title="Vazgeç" disabled={busy} onPress={closeEditor} />
                <ActionButton title={editor.action === 'remove' ? 'Sil' : 'Kaydet'} disabled={busy}
                  primary={editor.action !== 'remove'} danger={editor.action === 'remove'} onPress={() => void saveEditor()} />
              </View>
            </View>
          </KeyboardAvoidingView>
        </Modal>
      )}
    </View>
  );
}

const styles = StyleSheet.create({
  card: { backgroundColor: Colors.surface, borderWidth: 1, borderColor: Colors.border, borderRadius: 16, padding: 16, gap: 14, minWidth: 0 },
  header: { flexDirection: 'row', alignItems: 'center', gap: 10 },
  icon: { backgroundColor: Colors.primarySoft, borderRadius: 10, width: 40, height: 40, alignItems: 'center', justifyContent: 'center' },
  iconButton: { padding: 8, minHeight: 40, minWidth: 36, alignItems: 'center', justifyContent: 'center' },
  title: { flex: 1, fontSize: FontSizes.md, fontWeight: '600', color: Colors.text },
  label: { fontSize: FontSizes.sm, color: Colors.text, fontWeight: '500' },
  muted: { fontSize: FontSizes.xs, color: Colors.textSecondary, lineHeight: 18 },
  error: { color: Colors.danger, fontSize: FontSizes.sm, lineHeight: 20 },
  success: { color: Colors.success, fontSize: FontSizes.sm },
  record: { flexDirection: 'row', alignItems: 'center', gap: 4, backgroundColor: Colors.primarySoft, borderRadius: 10, padding: 10 },
  optionText: { flex: 1, gap: 4, minWidth: 0 },
  group: { gap: 10 },
  button: { borderWidth: 1, borderColor: Colors.border, borderRadius: 10, paddingHorizontal: 12, minHeight: 44, justifyContent: 'center', alignItems: 'center' },
  primaryButton: { backgroundColor: Colors.primary, borderColor: Colors.primary },
  dangerButton: { backgroundColor: Colors.danger, borderColor: Colors.danger },
  disabled: { opacity: 0.55 },
  buttonText: { color: Colors.textSecondary, fontSize: FontSizes.sm, fontWeight: '600' },
  primaryText: { color: '#fff' },
  backdrop: { flex: 1, justifyContent: 'center', alignItems: 'center', backgroundColor: 'rgba(15, 23, 42, 0.4)', padding: 16 },
  modal: { width: '100%', maxWidth: 540, maxHeight: '90%', backgroundColor: Colors.surface, padding: 16, borderRadius: 16, gap: 14, flexShrink: 1 },
  modalScroll: { flexShrink: 1 },
  actions: { flexDirection: 'row', flexWrap: 'wrap', justifyContent: 'flex-end', alignItems: 'center', gap: 10 },
  input: { minHeight: 44, borderWidth: 1, borderColor: Colors.border, borderRadius: 10, padding: 10, color: Colors.text, fontSize: FontSizes.sm },
  option: { borderWidth: 1, borderColor: Colors.border, borderRadius: 10, padding: 8, gap: 8, flexDirection: 'row', alignItems: 'center' },
  optionSelected: { borderColor: Colors.primary, backgroundColor: Colors.primarySoft },
  selected: { padding: 10, borderRadius: 10, backgroundColor: Colors.primarySoft, gap: 4 },
});
