import { createElement, useEffect, useRef, useState, type ChangeEvent } from 'react';
import { Ionicons } from '@expo/vector-icons';
import { Redirect } from 'expo-router';
import { DateTimePicker } from '@expo/ui/community/datetime-picker';
import {
  ActivityIndicator,
  Keyboard,
  KeyboardAvoidingView,
  Modal,
  Platform,
  Pressable,
  ScrollView,
  StyleSheet,
  Text,
  TextInput,
  TouchableWithoutFeedback,
  View,
  type TextStyle,
  type ViewStyle,
} from 'react-native';
import { SafeAreaView } from 'react-native-safe-area-context';
import { useIsDesktop } from '@/components/AppShell';
import { ScreenHeader } from '@/components/ScreenHeader';
import { ProfileListSection } from '@/components/ProfileListSection';
import { Colors } from '@/constants/colors';
import { useAuth } from '@/contexts/AuthContext';
import { FontSizes } from '@/constants/typography';
import {
  calculateAge,
  formatDateOfBirth,
  formatDateOfBirthInput,
  parseDateOfBirth,
  type PersonalHealthInformationErrors,
} from '@/services/healthProfileValidation';
import type { PersonalHealthInformation } from '@/types/healthProfile';
import { getSessionGeneration } from '@/services/authTransport';
import {
  isProfileRequestCurrent,
  loadDemographics,
  loadProfile,
  profileErrorMessage,
  saveDemographics,
  toPersonalInformation,
  validateDemographicDraft,
  type ProfileRequest,
  type ProfileSnapshot,
} from '@/services/healthProfileApi';
import type { AuthenticatedPatient } from '@/services/api';

interface ChoiceOption {
  id: string;
  label: string;
}

const SEX_OPTIONS: ChoiceOption[] = [
  { id: 'female', label: 'Kadın' },
  { id: 'male', label: 'Erkek' },
  { id: 'unspecified', label: 'Belirtilmedi' },
];

const STATUS_OPTIONS: ChoiceOption[] = [
  { id: 'yes', label: 'Evet' },
  { id: 'no', label: 'Hayır' },
  { id: 'unspecified', label: 'Belirtilmedi' },
];

function turkishDateToIsoDate(value: string): string {
  const match = /^(\d{2})\.(\d{2})\.(\d{4})$/.exec(value.trim());
  return match ? `${match[3]}-${match[2]}-${match[1]}` : '';
}

function isoDateToTurkishDate(value: string): string {
  const match = /^(\d{4})-(\d{2})-(\d{2})$/.exec(value.trim());
  return match ? `${match[3]}.${match[2]}.${match[1]}` : '';
}

function getLocalTodayIsoDate(): string {
  const now = new Date();
  const year = String(now.getFullYear());
  const month = String(now.getMonth() + 1).padStart(2, '0');
  const day = String(now.getDate()).padStart(2, '0');
  return `${year}-${month}-${day}`;
}

type TextSelection = { start: number; end: number };

function WebDateInput({
  value,
  disabled,
  hasError,
  onChangeDate,
}: {
  value: string;
  disabled: boolean;
  hasError: boolean;
  onChangeDate: (nextTurkishDate: string) => void;
}) {
  const hiddenDateInputRef = useRef<HTMLInputElement | null>(null);
  const selectionRef = useRef<TextSelection>({ start: 0, end: 0 });
  const [selection, setSelection] = useState<TextSelection | null>(null);
  const [isWebDateFocused, setIsWebDateFocused] = useState(false);

  const applyExternalDate = (nextTurkishDate: string) => {
    const caret = { start: nextTurkishDate.length, end: nextTurkishDate.length };
    selectionRef.current = caret;
    setSelection(null);
    onChangeDate(nextTurkishDate);
  };

  const openCalendar = () => {
    if (disabled) return;
    const input = hiddenDateInputRef.current;
    if (!input) return;
    try {
      if (typeof input.showPicker === 'function') {
        input.showPicker();
        return;
      }
    } catch {
      // Fall back to focus + click when showPicker is unsupported or blocked.
    }
    input.focus();
    input.click();
  };

  return (
    <View
      style={[
        styles.input,
        styles.webDateRow,
        isWebDateFocused && !hasError && styles.webDateRowFocused,
        isWebDateFocused && !hasError && webDateFocusRingStyle,
        hasError && styles.inputError,
      ]}
    >
      <TextInput
        accessibilityLabel="Doğum Tarihi"
        editable={!disabled}
        keyboardType="numbers-and-punctuation"
        onBlur={() => setIsWebDateFocused(false)}
        onChangeText={(input) => {
          const formatted = formatDateOfBirthInput(input, value, selectionRef.current.start);
          const nextSelection = {
            start: formatted.selectionStart,
            end: formatted.selectionStart,
          };
          selectionRef.current = nextSelection;
          setSelection(nextSelection);
          onChangeDate(formatted.value);
        }}
        onFocus={() => setIsWebDateFocused(true)}
        onSelectionChange={({ nativeEvent }) => {
          selectionRef.current = nativeEvent.selection;
          setSelection(nativeEvent.selection);
        }}
        placeholder="GG.AA.YYYY"
        placeholderTextColor={Colors.textMuted}
        selection={selection ?? undefined}
        style={[styles.webDateTextInput, webNoOutlineStyle]}
        value={value}
      />
      {value ? (
        <Pressable
          accessibilityRole="button"
          accessibilityLabel="Doğum tarihini temizle"
          disabled={disabled}
          onPress={() => applyExternalDate('')}
          style={({ pressed }) => [styles.webDateIconButton, pressed && styles.pressed]}
        >
          <Ionicons name="close-circle" size={20} color={Colors.textSecondary} />
        </Pressable>
      ) : null}
      <Pressable
        accessibilityRole="button"
        accessibilityLabel="Takvimden doğum tarihi seç"
        disabled={disabled}
        onPress={openCalendar}
        style={({ pressed }) => [styles.webDateIconButton, pressed && styles.pressed]}
      >
        <Ionicons name="calendar-outline" size={20} color={Colors.textSecondary} />
      </Pressable>
      {createElement('input', {
        ref: hiddenDateInputRef,
        type: 'date',
        tabIndex: -1,
        'aria-hidden': true,
        min: '1900-01-01',
        max: getLocalTodayIsoDate(),
        value: turkishDateToIsoDate(value),
        onChange: (event: ChangeEvent<HTMLInputElement>) => {
          const nextTurkishDate = isoDateToTurkishDate(event.target.value);
          if (nextTurkishDate) {
            applyExternalDate(nextTurkishDate);
          }
        },
        style: {
          position: 'absolute',
          right: 12,
          bottom: 0,
          width: 1,
          height: 1,
          opacity: 0,
          pointerEvents: 'none',
          border: 0,
          padding: 0,
          margin: 0,
        },
      })}
    </View>
  );
}

function createUtcNoonDate(date: Date): Date {
  return new Date(Date.UTC(date.getFullYear(), date.getMonth(), date.getDate(), 12));
}

function NativeDateInput({
  value,
  disabled,
  hasError,
  onChangeDate,
  onOpenCalendar,
}: {
  value: string;
  disabled: boolean;
  hasError: boolean;
  onChangeDate: (nextTurkishDate: string) => void;
  onOpenCalendar: () => void;
}) {
  const [isFocused, setIsFocused] = useState(false);

  const handleChangeText = (input: string) => {
    const isDeletingTrailingDot =
      input.length === value.length - 1 && value.endsWith('.') && value.startsWith(input);
    const normalizedInput = isDeletingTrailingDot ? input.slice(0, -1) : input;
    const formatted = formatDateOfBirthInput(normalizedInput, value);
    onChangeDate(formatted.value);
  };

  return (
    <View
      style={[
        styles.input,
        styles.nativeDateRow,
        isFocused && !hasError && styles.nativeDateRowFocused,
        hasError && styles.inputError,
      ]}
    >
      <TextInput
        accessibilityLabel="Doğum Tarihi"
        editable={!disabled}
        keyboardType="number-pad"
        maxLength={10}
        onBlur={() => setIsFocused(false)}
        onChangeText={handleChangeText}
        onFocus={() => setIsFocused(true)}
        placeholder="GG.AA.YYYY"
        placeholderTextColor={Colors.textMuted}
        style={styles.nativeDateTextInput}
        value={value}
      />
      {value ? (
        <Pressable
          accessibilityRole="button"
          accessibilityLabel="Doğum tarihini temizle"
          disabled={disabled}
          hitSlop={6}
          onPress={() => onChangeDate('')}
          style={({ pressed }) => [styles.nativeDateIconButton, pressed && styles.pressed]}
        >
          <Ionicons name="close-circle" size={20} color={Colors.textSecondary} />
        </Pressable>
      ) : null}
      <Pressable
        accessibilityRole="button"
        accessibilityLabel="Takvimden doğum tarihi seç"
        accessibilityHint="Takvim açılır."
        disabled={disabled}
        hitSlop={6}
        onPress={onOpenCalendar}
        style={({ pressed }) => [styles.nativeDateIconButton, pressed && styles.pressed]}
      >
        <Ionicons name="calendar-outline" size={20} color={Colors.textSecondary} />
      </Pressable>
    </View>
  );
}

function RadioGroup({
  label,
  options,
  selectedId,
  onSelect,
  disabled,
}: {
  label: string;
  options: ChoiceOption[];
  selectedId?: string;
  onSelect: (id: string) => void;
  disabled?: boolean;
}) {
  return (
    <View style={styles.choiceGroup} accessibilityLabel={label} accessibilityRole="radiogroup">
      <Text style={styles.fieldLabel}>{label}</Text>
      <View style={styles.choiceOptions}>
        {options.map((option) => {
          const isSelected = option.id === selectedId;
          return (
            <Pressable
              key={option.id}
              accessibilityRole="radio"
              accessibilityLabel={option.label}
              aria-checked={isSelected}
              accessibilityState={{ checked: isSelected, selected: isSelected }}
              disabled={disabled}
              onPress={() => onSelect(option.id)}
              style={[styles.choiceOption, isSelected && styles.choiceOptionSelected]}
            >
              <View style={[styles.radioOuter, isSelected && styles.radioOuterSelected]}>
                {isSelected && <View style={styles.radioInner} />}
              </View>
              <Text
                numberOfLines={1}
                style={[styles.choiceOptionText, isSelected && styles.choiceOptionTextSelected]}
              >
                {option.label}
              </Text>
            </Pressable>
          );
        })}
      </View>
    </View>
  );
}

export default function HealthProfileScreen() {
  const { isAuthenticated, session, sessionId, tcknRegistered } = useAuth();
  if (!isAuthenticated || !session) return null;
  if (!tcknRegistered) return <Redirect href="/tckn-registration" />;
  // A new account/session always gets a new loader and completely fresh form/list drafts.
  return <ProfileLoader key={`${session.patient.userId}:${sessionId}`} patient={session.patient} />;
}

function ProfileLoader({ patient }: { patient: AuthenticatedPatient }) {
  const [generation] = useState(getSessionGeneration);
  const [snapshot, setSnapshot] = useState<ProfileSnapshot | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [attempt, setAttempt] = useState(0);

  useEffect(() => {
    const controller = new AbortController();
    const request = { generation, signal: controller.signal };
    void loadProfile(request).then((profile) => {
      if (isProfileRequestCurrent(request)) setSnapshot(profile);
    }).catch((failure) => {
      if (isProfileRequestCurrent(request)) setError(profileErrorMessage(failure));
    });
    return () => controller.abort();
  }, [generation, attempt]);

  if (snapshot) return <HealthProfileForm initialProfile={snapshot} patient={patient} generation={generation} />;
  return (
    <ScrollView contentContainerStyle={styles.scrollContent}>
      <View style={styles.container}>
        <ScreenHeader title="Sağlık Profili" />
        <View style={styles.sectionCard}>
          {error ? (
            <>
              <Text accessibilityRole="alert" style={styles.errorText}>{error}</Text>
              <Pressable accessibilityRole="button" onPress={() => {
                setError(null);
                setAttempt((current) => current + 1);
              }} style={styles.primaryButton}>
                <Text style={styles.primaryButtonText}>Tekrar Dene</Text>
              </Pressable>
            </>
          ) : (
            <>
              <ActivityIndicator color={Colors.primary} />
              <Text style={styles.helperText}>Sağlık profili yükleniyor…</Text>
            </>
          )}
        </View>
      </View>
    </ScrollView>
  );
}

function HealthProfileForm({ initialProfile, patient, generation }: {
  initialProfile: ProfileSnapshot;
  patient: AuthenticatedPatient;
  generation: number;
}) {
  const { reportActivity, tcknRegistered } = useAuth();
  const isDesktop = useIsDesktop();
  const [demographics, setDemographics] = useState(initialProfile.demographics);
  const [profileDraft, setProfileDraft] = useState<PersonalHealthInformation>(
    () => toPersonalInformation(initialProfile.demographics, patient),
  );
  const [profileSaved, setProfileSaved] = useState(false);
  const [profileErrors, setProfileErrors] = useState<PersonalHealthInformationErrors>({});
  const [hasSubmittedProfile, setHasSubmittedProfile] = useState(false);
  const [saveError, setSaveError] = useState<string | null>(null);
  const [saving, setSaving] = useState(false);
  const [refreshed, setRefreshed] = useState(false);
  const savingRef = useRef(false);
  const scope = useRef<AbortController | null>(null);
  useEffect(() => {
    const controller = new AbortController();
    scope.current = controller;
    return () => {
      controller.abort();
      scope.current = null;
    };
  }, []);
  const [isNativeDatePickerOpen, setNativeDatePickerOpen] = useState(false);
  const [datePickerDraft, setDatePickerDraft] = useState<Date | null>(null);

  const profile = toPersonalInformation(demographics, patient);
  const age = profileDraft.dateOfBirth === profile.dateOfBirth
    ? demographics.age : calculateAge(profileDraft.dateOfBirth);
  const profileHasChanges = (['dateOfBirth', 'sexId', 'pregnancyStatusId', 'breastfeedingStatusId'] as const)
    .some((key) => profile[key] !== profileDraft[key]);

  const updateProfile = (key: keyof PersonalHealthInformation, value: string) => {
    if (savingRef.current) return;
    reportActivity();
    const updated = { ...profileDraft, [key]: value };
    if (key === 'sexId' && value === 'male') {
      updated.pregnancyStatusId = 'unspecified';
      updated.breastfeedingStatusId = 'unspecified';
    }
    setProfileDraft(updated);
    if (hasSubmittedProfile) {
      setProfileErrors(validateDemographicDraft(updated));
    }
    setProfileSaved(false);
  };

  const openNativeDatePicker = () => {
    if (savingRef.current) return;
    Keyboard.dismiss();
    if (Platform.OS === 'ios') {
      const date = parseDateOfBirth(profileDraft.dateOfBirth) ?? new Date();
      setDatePickerDraft(createUtcNoonDate(date));
    }
    setNativeDatePickerOpen(true);
  };

  const applyNativeDatePickerDraft = () => {
    if (datePickerDraft) {
      updateProfile(
  'dateOfBirth',
  datePickerDraft.toISOString().slice(0, 10).split('-').reverse().join('.')
);
    }
    setDatePickerDraft(null);
    setNativeDatePickerOpen(false);
  };

  const cancelNativeDatePickerDraft = () => {
    setDatePickerDraft(null);
    setNativeDatePickerOpen(false);
  };

  const beginOperation = (): ProfileRequest | null => {
    const signal = scope.current?.signal;
    if (savingRef.current || !signal) return null;
    const request = { generation, signal };
    if (!isProfileRequestCurrent(request)) return null;
    savingRef.current = true;
    setSaving(true);
    setProfileSaved(false);
    reportActivity();
    return request;
  };

  const finishOperation = (request: ProfileRequest) => {
    if (isProfileRequestCurrent(request)) {
      savingRef.current = false;
      setSaving(false);
    }
  };

  const handleProfileSave = async () => {
    if (savingRef.current) return;
    cancelNativeDatePickerDraft();
    setHasSubmittedProfile(true);
    const errors = validateDemographicDraft(profileDraft);
    setProfileErrors(errors);
    if (Object.keys(errors).length > 0 || !profileHasChanges) return;
    const request = beginOperation();
    if (!request) return;
    setSaveError(null);
    try {
      const saved = await saveDemographics(profileDraft, demographics.version, request);
      if (isProfileRequestCurrent(request)) {
        setDemographics(saved);
        setProfileDraft(toPersonalInformation(saved, patient));
        setProfileSaved(true);
        setRefreshed(false);
        setHasSubmittedProfile(false);
      }
    } catch (failure) {
      if (isProfileRequestCurrent(request)) setSaveError(profileErrorMessage(failure));
    } finally { finishOperation(request); }
  };

  const refreshDemographics = async () => {
    const request = beginOperation();
    if (!request) return;
    try {
      const latest = await loadDemographics(request);
      if (isProfileRequestCurrent(request)) {
        // Do not overwrite the patient's unsaved edits when resolving a stale version.
        setDemographics(latest);
        setSaveError(null);
        setRefreshed(true);
      }
    } catch (failure) {
      if (isProfileRequestCurrent(request)) setSaveError(profileErrorMessage(failure));
    } finally { finishOperation(request); }
  };

  const handleProfileCancel = () => {
    if (savingRef.current) return;
    cancelNativeDatePickerDraft();
    setProfileDraft(profile);
    setProfileErrors({});
    setHasSubmittedProfile(false);
    setProfileSaved(false);
    setSaveError(null);
    setRefreshed(false);
  };

  const scrollContent = (
    <ScrollView
      contentContainerStyle={styles.scrollContent}
      keyboardDismissMode={
        Platform.OS === 'ios' ? 'interactive' : Platform.OS === 'android' ? 'on-drag' : 'none'
      }
      keyboardShouldPersistTaps="handled"
    >
            <View style={styles.container}>
              <ScreenHeader
                title="Sağlık Profili"
                subtitle="Kişisel bilgilerinizi, rahatsızlıklarınızı, alerjilerinizi ve ilaçlarınızı yönetin."
              />

              <View style={styles.sectionCard}>
                <View style={styles.sectionHeader}>
                  <View style={styles.sectionTitleGroup}>
                    <View style={styles.sectionIcon}>
                      <Ionicons name="person-outline" size={20} color={Colors.primary} />
                    </View>
                    <Text style={styles.sectionTitle}>Kişisel Bilgiler</Text>
                  </View>
                </View>

                <View style={styles.profileFields}>
                  <View style={styles.fieldGroup}>
                    <Text style={styles.fieldLabel}>Ad Soyad</Text>
                    <TextInput
                      accessibilityLabel="Ad Soyad"
                      editable={false}
                      placeholderTextColor={Colors.textMuted}
                      style={[styles.input, profileErrors.fullName && styles.inputError]}
                      value={patient.fullName}
                    />
                    {profileErrors.fullName && (
                      <Text accessibilityRole="alert" style={styles.errorText}>
                        {profileErrors.fullName}
                      </Text>
                    )}
                  </View>
                  <View style={styles.fieldGroup}>
                    <Text style={styles.fieldLabel}>E-posta</Text>
                    <TextInput
                      accessibilityLabel="E-posta"
                      autoCapitalize="none"
                      keyboardType="email-address"
                      editable={false}
                      placeholderTextColor={Colors.textMuted}
                      style={[styles.input, profileErrors.email && styles.inputError]}
                      value={patient.email || 'Belirtilmedi'}
                    />
                    {profileErrors.email && (
                      <Text accessibilityRole="alert" style={styles.errorText}>
                        {profileErrors.email}
                      </Text>
                    )}
                  </View>
                  <Text style={[styles.helperText, { width: '100%' }]}>
  Ad soyad ve e-posta hesabınıza bağlıdır ve burada değiştirilemez.
</Text>
                  <View style={styles.fieldGroup}>
                    <Text style={styles.fieldLabel}>TCKN Kayıt Durumu</Text>
                    <View style={[styles.input, styles.datePickerButton]}>
                      <Text style={styles.datePickerText}>
                        {tcknRegistered ? 'Kayıtlı' : 'Kayıtlı değil'}
                      </Text>
                      {tcknRegistered && (
                        <Ionicons
                          name="checkmark-circle-outline"
                          size={20}
                          color={Colors.primary}
                        />
                      )}
                    </View>
                  </View>
                  <View style={styles.fieldGroup}>
                    <Text style={styles.fieldLabel}>Doğum Tarihi</Text>
                    {Platform.OS === 'web' && (
                      <WebDateInput
                        disabled={saving}
                        hasError={Boolean(profileErrors.dateOfBirth)}
                        onChangeDate={(nextDate) => updateProfile('dateOfBirth', nextDate)}
                        value={profileDraft.dateOfBirth}
                      />
                    )}
                    {Platform.OS !== 'web' && (
                      <>
                        <NativeDateInput
                          disabled={saving}
                          hasError={Boolean(profileErrors.dateOfBirth)}
                          onChangeDate={(nextDate) => updateProfile('dateOfBirth', nextDate)}
                          onOpenCalendar={openNativeDatePicker}
                          value={profileDraft.dateOfBirth}
                        />
                        {Platform.OS === 'android' && isNativeDatePickerOpen && (
                          <DateTimePicker
                            display="default"
                            maximumDate={new Date()}
                            minimumDate={new Date(1900, 0, 1)}
                            mode="date"
                            negativeButton={{ label: 'Vazgeç' }}
                            onDismiss={() => setNativeDatePickerOpen(false)}
                            onValueChange={(_event, date) => {
                              setNativeDatePickerOpen(false);
                              if (date) {
                                updateProfile('dateOfBirth', formatDateOfBirth(date));
                              }
                            }}
                            positiveButton={{ label: 'Tamam' }}
                            presentation="dialog"
                            value={parseDateOfBirth(profileDraft.dateOfBirth) ?? new Date()}
                          />
                        )}
                      </>
                    )}
                    {profileErrors.dateOfBirth && (
                      <Text accessibilityRole="alert" style={styles.errorText}>
                        {profileErrors.dateOfBirth}
                      </Text>
                    )}
                    <Text style={styles.calculatedAgeText}>Yaş: {age ?? 'Belirtilmedi'}</Text>
                  </View>
                </View>
                <View
                  style={[
                    styles.selectionGroups,
                    isDesktop ? styles.selectionGroupsDesktop : styles.selectionGroupsMobile,
                  ]}
                >
                  <View
                    style={[
                      styles.selectionGroup,
                      isDesktop ? styles.selectionGroupDesktop : styles.selectionGroupMobile,
                    ]}
                  >
                    <RadioGroup
                      label="Cinsiyet"
                      options={SEX_OPTIONS}
                      disabled={saving}
                      selectedId={profileDraft.sexId}
                      onSelect={(value) => updateProfile('sexId', value)}
                    />
                    {profileErrors.sexId && (
                      <Text accessibilityRole="alert" style={styles.errorText}>
                        {profileErrors.sexId}
                      </Text>
                    )}
                  </View>
                  {profileDraft.sexId !== 'male' && (
                    <>
                      <View
                        style={[
                          styles.selectionGroup,
                          isDesktop ? styles.selectionGroupDesktop : styles.selectionGroupMobile,
                        ]}
                      >
                        <RadioGroup
                          label="Gebelik Durumu"
                          options={STATUS_OPTIONS}
                          disabled={saving}
                          selectedId={profileDraft.pregnancyStatusId}
                          onSelect={(value) => updateProfile('pregnancyStatusId', value)}
                        />
                        {profileErrors.pregnancyStatusId && (
                          <Text accessibilityRole="alert" style={styles.errorText}>
                            {profileErrors.pregnancyStatusId}
                          </Text>
                        )}
                      </View>
                      <View
                        style={[
                          styles.selectionGroup,
                          isDesktop ? styles.selectionGroupDesktop : styles.selectionGroupMobile,
                        ]}
                      >
                        <RadioGroup
                          label="Emzirme Durumu"
                          options={STATUS_OPTIONS}
                          disabled={saving}
                          selectedId={profileDraft.breastfeedingStatusId}
                          onSelect={(value) => updateProfile('breastfeedingStatusId', value)}
                        />
                        {profileErrors.breastfeedingStatusId && (
                          <Text accessibilityRole="alert" style={styles.errorText}>
                            {profileErrors.breastfeedingStatusId}
                          </Text>
                        )}
                      </View>
                    </>
                  )}
                  {isDesktop && profileDraft.sexId === 'male' && (
                    <>
                      <View
                        accessible={false}
                        pointerEvents="none"
                        style={[styles.selectionGroup, styles.selectionGroupDesktop]}
                      />
                      <View
                        accessible={false}
                        pointerEvents="none"
                        style={[styles.selectionGroup, styles.selectionGroupDesktop]}
                      />
                    </>
                  )}
                </View>
                <Text style={styles.helperText}>Yaş, doğum tarihinden otomatik hesaplanır. Belirtilmedi seçeneği bilgi kaydı olmadığını ifade eder.</Text>
                {refreshed && (
                  <Text style={styles.helperText}>
                    Güncel sunucu bilgileri alındı. Taslağınız korunuyor; kaydetmeden önce karşılaştırın.
                    {'\n'}Kayıtlı tarih: {profile.dateOfBirth || 'Belirtilmedi'}
                    {'\n'}Cinsiyet: {SEX_OPTIONS.find((option) => option.id === profile.sexId)?.label}
                    {'\n'}Gebelik: {STATUS_OPTIONS.find((option) => option.id === profile.pregnancyStatusId)?.label}
                    {'\n'}Emzirme: {STATUS_OPTIONS.find((option) => option.id === profile.breastfeedingStatusId)?.label}
                  </Text>
                )}
                {saveError && (
                  <>
                    <Text accessibilityRole="alert" style={styles.errorText}>{saveError}</Text>
                    <Pressable accessibilityRole="button" disabled={saving}
                      onPress={() => void refreshDemographics()} style={styles.secondaryButton}>
                      <Text style={styles.secondaryButtonText}>Güncel bilgiyi getir (taslağı koru)</Text>
                    </Pressable>
                  </>
                )}
                {profileSaved && (
                  <Text accessibilityLiveRegion="polite" style={styles.successText}>
                    Bilgiler kaydedildi.
                  </Text>
                )}
                <View style={styles.profileActions}>
                  {profileHasChanges && (
                    <Pressable
                      accessibilityRole="button"
                      accessibilityLabel="Değişiklikleri iptal et"
                      disabled={saving}
                      onPress={handleProfileCancel}
                      style={({ pressed }) => [styles.secondaryButton, pressed && styles.pressed]}
                    >
                      <Text style={styles.secondaryButtonText}>Vazgeç</Text>
                    </Pressable>
                  )}
                  <Pressable
                    accessibilityRole="button"
                    accessibilityLabel="Kişisel bilgileri kaydet"
                    disabled={saving || !profileHasChanges}
                    onPress={() => void handleProfileSave()}
                    style={({ pressed }) => [styles.primaryButton, (saving || !profileHasChanges) && styles.pressed, pressed && styles.pressed]}
                  >
                    <Text style={styles.primaryButtonText}>{saving ? 'Kaydediliyor…' : 'Kaydet'}</Text>
                  </Pressable>
                </View>
              </View>

              <ProfileListSection section="conditions" initialList={initialProfile.lists.conditions} generation={generation} />
              <View style={[styles.recordsRow, isDesktop && styles.recordsRowDesktop]}>
                <ProfileListSection section="allergies/active" initialList={initialProfile.lists['allergies/active']} generation={generation} />
                <ProfileListSection section="allergies/excipient" initialList={initialProfile.lists['allergies/excipient']} generation={generation} />
              </View>
              <ProfileListSection section="medications" initialList={initialProfile.lists.medications} generation={generation} />
            </View>
          </ScrollView>
  );

  return (
    <>
      <KeyboardAvoidingView
        behavior={
          Platform.OS === 'ios' ? 'padding' : Platform.OS === 'android' ? 'height' : undefined
        }
        style={styles.keyboardAvoidingView}
      >
        {Platform.OS === 'web' ? (
          scrollContent
        ) : (
          <TouchableWithoutFeedback onPress={() => Keyboard.dismiss()} accessible={false}>
            {scrollContent}
          </TouchableWithoutFeedback>
        )}
      </KeyboardAvoidingView>

      {Platform.OS === 'ios' && (
        <Modal
          animationType="fade"
          onRequestClose={cancelNativeDatePickerDraft}
          transparent
          visible={isNativeDatePickerOpen}
        >
          <SafeAreaView style={styles.datePickerModalBackdrop}>
            <View style={[styles.modalCard, styles.datePickerModalCard]}>
              <View style={styles.modalHeader}>
                <Text style={styles.modalTitle}>Doğum Tarihi</Text>
              </View>
              <DateTimePicker
                accentColor={Colors.primary}
                display="spinner"
                locale="tr_TR"
                timeZoneName="UTC"
               maximumDate={
  new Date(Date.UTC(
    new Date().getFullYear(),
    new Date().getMonth(),
    new Date().getDate(),
    23, 59, 59
  ))
}
minimumDate={new Date(Date.UTC(1900, 0, 1))}
                mode="date"
                onValueChange={(_event, date) => setDatePickerDraft(date)}
                style={styles.iosDatePicker}
                themeVariant="light"
                value={datePickerDraft ?? createUtcNoonDate(new Date())}
              />
              <View style={styles.datePickerActions}>
                <Pressable
                  accessibilityRole="button"
                  accessibilityLabel="Vazgeç"
                  onPress={cancelNativeDatePickerDraft}
                  style={({ pressed }) => [
                    styles.secondaryButton,
                    styles.datePickerActionButton,
                    pressed && styles.pressed,
                  ]}
                >
                  <Text style={styles.secondaryButtonText}>Vazgeç</Text>
                </Pressable>
                <Pressable
                  accessibilityRole="button"
                  accessibilityLabel="Tarihi Kullan"
                  onPress={applyNativeDatePickerDraft}
                  style={({ pressed }) => [
                    styles.primaryButton,
                    styles.datePickerActionButton,
                    pressed && styles.pressed,
                  ]}
                >
                  <Text style={styles.primaryButtonText}>Tarihi Kullan</Text>
                </Pressable>
              </View>
            </View>
          </SafeAreaView>
        </Modal>
      )}
    </>
  );
}

const webNoOutlineStyle = Platform.select<TextStyle>({
  web: {
    outlineStyle: 'none',
    outlineWidth: 0,
    outlineColor: 'transparent',
  } as unknown as TextStyle,
});

const webDateFocusRingStyle = Platform.select<ViewStyle>({
  web: {
    boxShadow: `0 0 0 3px ${Colors.primarySoft}`,
  } as unknown as ViewStyle,
});

const styles = StyleSheet.create({
  keyboardAvoidingView: {
    flex: 1,
  },
  scrollContent: {
    padding: 20,
    paddingBottom: 32,
  },
  container: {
    width: '100%',
    maxWidth: 880,
    alignSelf: 'center',
    gap: 16,
  },
  sectionCard: {
    backgroundColor: Colors.surface,
    borderWidth: 1,
    borderColor: Colors.border,
    borderRadius: 16,
    padding: 16,
    gap: 14,
  },
  sectionHeader: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    gap: 10,
  },
  sectionTitleGroup: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 10,
    flex: 1,
  },
  sectionIcon: {
    width: 40,
    height: 40,
    borderRadius: 10,
    backgroundColor: Colors.primarySoft,
    alignItems: 'center',
    justifyContent: 'center',
  },
  sectionTitle: {
    flexShrink: 1,
    fontSize: FontSizes.md,
    fontWeight: '600',
    color: Colors.text,
  },
  profileFields: {
    flexDirection: 'row',
    flexWrap: 'wrap',
    gap: 12,
  },
  fieldGroup: {
    flex: 1,
    minWidth: 180,
    gap: 6,
  },
  selectionGroups: {
    gap: 12,
  },
  selectionGroupsDesktop: {
    flexDirection: 'row',
    alignItems: 'stretch',
  },
  selectionGroupsMobile: {
    flexDirection: 'column',
    alignItems: 'stretch',
  },
  selectionGroup: {
    gap: 6,
  },
  selectionGroupDesktop: {
    flexGrow: 1,
    flexBasis: 0,
    minWidth: 0,
  },
  selectionGroupMobile: {
    width: '100%',
  },
  choiceGroup: {
    gap: 8,
    borderWidth: 1,
    borderColor: Colors.border,
    borderRadius: 12,
    padding: 12,
  },
  choiceOptions: {
    flexDirection: 'column',
    alignItems: 'stretch',
    gap: 6,
  },
  choiceOption: {
    width: '100%',
    minHeight: 36,
    flexDirection: 'row',
    alignItems: 'center',
    gap: 6,
    borderWidth: 1,
    borderColor: Colors.border,
    borderRadius: 999,
    paddingVertical: 6,
    paddingHorizontal: 8,
  },
  choiceOptionSelected: {
    backgroundColor: Colors.primarySoft,
    borderColor: Colors.primary,
  },
  choiceOptionText: {
    flex: 1,
    fontSize: FontSizes.xs,
    color: Colors.textSecondary,
  },
  choiceOptionTextSelected: {
    color: Colors.primary,
    fontWeight: '600',
  },
  radioOuter: {
    width: 16,
    height: 16,
    alignItems: 'center',
    justifyContent: 'center',
    borderWidth: 1.5,
    borderColor: Colors.textMuted,
    borderRadius: 8,
  },
  radioOuterSelected: {
    borderColor: Colors.primary,
  },
  radioInner: {
    width: 8,
    height: 8,
    borderRadius: 4,
    backgroundColor: Colors.primary,
  },
  fieldLabel: {
    fontSize: FontSizes.sm,
    fontWeight: '500',
    color: Colors.text,
  },
  calculatedAgeText: {
    fontSize: FontSizes.xs,
    color: Colors.textSecondary,
  },
  input: {
    minHeight: 44,
    borderWidth: 1,
    borderColor: Colors.border,
    borderRadius: 10,
    paddingHorizontal: 12,
    paddingVertical: 10,
    fontSize: FontSizes.sm,
    color: Colors.text,
    backgroundColor: Colors.surface,
  },
  inputError: {
    borderColor: Colors.danger,
  },
  webDateRow: {
    position: 'relative',
    flexDirection: 'row',
    alignItems: 'center',
    height: 44,
    paddingVertical: 0,
    paddingRight: 2,
    gap: 2,
  },
  webDateRowFocused: {
    borderColor: Colors.primary,
  },
  webDateTextInput: {
    flex: 1,
    minWidth: 0,
    height: '100%',
    paddingVertical: 0,
    paddingHorizontal: 0,
    fontSize: FontSizes.sm,
    color: Colors.text,
  },
  webDateIconButton: {
    width: 36,
    height: 40,
    alignItems: 'center',
    justifyContent: 'center',
  },
  nativeDateRow: {
    flexDirection: 'row',
    alignItems: 'center',
    height: 44,
    paddingVertical: 0,
    paddingRight: 2,
    gap: 2,
  },
  nativeDateRowFocused: {
    borderColor: Colors.primary,
  },
  nativeDateTextInput: {
    flex: 1,
    minWidth: 0,
    height: '100%',
    paddingVertical: 0,
    paddingHorizontal: 0,
    fontSize: FontSizes.sm,
    color: Colors.text,
  },
  nativeDateIconButton: {
    width: 36,
    height: 40,
    alignItems: 'center',
    justifyContent: 'center',
  },
  datePickerButton: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
  },
  datePickerText: {
    fontSize: FontSizes.sm,
    color: Colors.text,
  },
  helperText: {
    fontSize: FontSizes.xs,
    color: Colors.textSecondary,
    lineHeight: 18,
  },
  datePickerActions: {
    flexDirection: 'row',
    gap: 10,
  },
  datePickerModalBackdrop: {
    flex: 1,
    justifyContent: 'center',
    padding: 16,
    backgroundColor: 'rgba(15, 23, 42, 0.4)',
  },
  datePickerModalCard: {
    maxWidth: 400,
    alignSelf: 'center',
  },
  iosDatePicker: {
    width: '100%',
    height: 220,
  },
  datePickerActionButton: {
    flex: 1,
    paddingHorizontal: 8,
  },
  profileActions: {
    flexDirection: 'row',
    flexWrap: 'wrap',
    justifyContent: 'flex-end',
    gap: 10,
  },
  recordsRow: {
    gap: 16,
  },
  recordsRowDesktop: {
    flexDirection: 'row',
    alignItems: 'stretch',
  },
  primaryButton: {
    minHeight: 44,
    alignItems: 'center',
    justifyContent: 'center',
    borderRadius: 10,
    paddingHorizontal: 16,
    backgroundColor: Colors.primary,
  },
  primaryButtonText: {
    fontSize: FontSizes.sm,
    fontWeight: '600',
    color: Colors.white,
  },
  errorText: {
    fontSize: FontSizes.sm,
    color: Colors.danger,
    lineHeight: 20,
  },
  successText: {
    fontSize: FontSizes.sm,
    color: Colors.success,
    lineHeight: 20,
  },
  secondaryButton: {
    minHeight: 44,
    alignItems: 'center',
    justifyContent: 'center',
    borderWidth: 1,
    borderColor: Colors.border,
    borderRadius: 10,
    paddingHorizontal: 16,
  },
  secondaryButtonText: {
    fontSize: FontSizes.sm,
    fontWeight: '600',
    color: Colors.textSecondary,
  },
  modalCard: {
    width: '100%',
    maxWidth: 480,
    maxHeight: '90%',
    flexShrink: 1,
    backgroundColor: Colors.surface,
    borderRadius: 16,
    padding: 20,
    gap: 16,
  },
  modalHeader: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    gap: 12,
  },
  modalTitle: {
    flex: 1,
    fontSize: FontSizes.lg,
    fontWeight: '600',
    color: Colors.text,
  },
  pressed: {
    opacity: 0.75,
  },
});
