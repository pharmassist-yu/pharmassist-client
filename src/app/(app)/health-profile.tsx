import { type ComponentProps, useRef, useState } from 'react';
import { Ionicons } from '@expo/vector-icons';
import { router } from 'expo-router';
import { DateTimePicker } from '@expo/ui/community/datetime-picker';
import {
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
} from 'react-native';
import { SafeAreaView } from 'react-native-safe-area-context';
import { useIsDesktop } from '@/components/AppShell';
import { ScreenHeader } from '@/components/ScreenHeader';
import { Colors } from '@/constants/colors';
import { useAuth } from '@/contexts/AuthContext';
import { FontSizes } from '@/constants/typography';
import {
  calculateAge,
  formatDateOfBirth,
  formatDateOfBirthInput,
  parseDateOfBirth,
  validateHealthRecordSelection,
  validatePersonalHealthInformation,
  type PersonalHealthInformationErrors,
} from '@/services/healthProfileValidation';
import {
  type AllergyCategory,
  type HealthRecord,
  type PersonalHealthInformation,
} from '@/types/healthProfile';

type RecordKind = 'condition' | 'allergy';
type RecordAction = 'add' | 'edit' | 'remove';

interface RecordEditor {
  kind: RecordKind;
  action: RecordAction;
  record?: HealthRecord;
  selectedId?: string;
  error?: string;
}

const EMPTY_PERSONAL_INFORMATION: PersonalHealthInformation = {
  fullName: '',
  email: '',
  dateOfBirth: '',
  sexId: '',
  pregnancyStatusId: '',
  breastfeedingStatusId: '',
};

const CONDITION_OPTIONS: HealthRecord[] = [
  { id: 'condition-asthma', name: 'Astım' },
  { id: 'condition-hypertension', name: 'Hipertansiyon' },
  { id: 'condition-type-2-diabetes', name: 'Tip 2 diyabet' },
  { id: 'condition-migraine', name: 'Migren' },
];

const ALLERGY_OPTIONS: HealthRecord[] = [
  { id: 'allergy-penicillin', name: 'Penisilin', category: 'Etken Madde' },
  { id: 'allergy-paracetamol', name: 'Parasetamol', category: 'Etken Madde' },
  { id: 'allergy-ibuprofen', name: 'İbuprofen', category: 'Etken Madde' },
  { id: 'allergy-lactose', name: 'Laktoz', category: 'Yardımcı Madde' },
  { id: 'allergy-gelatin', name: 'Jelatin', category: 'Yardımcı Madde' },
  { id: 'allergy-corn-starch', name: 'Mısır nişastası', category: 'Yardımcı Madde' },
];

const ALLERGY_CATEGORIES: AllergyCategory[] = ['Etken Madde', 'Yardımcı Madde'];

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

function RadioGroup({
  label,
  options,
  selectedId,
  onSelect,
}: {
  label: string;
  options: ChoiceOption[];
  selectedId?: string;
  onSelect: (id: string) => void;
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

interface HealthRecordsSectionProps {
  kind: RecordKind;
  title: string;
  icon: ComponentProps<typeof Ionicons>['name'];
  records: HealthRecord[];
  emptyMessage: string;
  onAction: (editor: RecordEditor) => void;
}

function HealthRecordsSection({
  kind,
  title,
  icon,
  records,
  emptyMessage,
  onAction,
}: HealthRecordsSectionProps) {
  return (
    <View style={styles.sectionCard}>
      <View style={styles.sectionHeader}>
        <View style={styles.sectionTitleGroup}>
          <View style={styles.sectionIcon}>
            <Ionicons name={icon} size={20} color={Colors.primary} />
          </View>
          <Text style={styles.sectionTitle}>{title}</Text>
        </View>
        <Pressable
          accessibilityRole="button"
          accessibilityLabel={`${title} ekle`}
          onPress={() => onAction({ kind, action: 'add' })}
          style={({ pressed }) => [styles.addButton, pressed && styles.pressed]}
        >
          <Ionicons name="add" size={18} color={Colors.primary} />
          <Text style={styles.addButtonText}>Ekle</Text>
        </Pressable>
      </View>

      {records.length === 0 ? (
        <View style={styles.emptyState}>
          <Ionicons name="document-text-outline" size={22} color={Colors.textMuted} />
          <Text style={styles.emptyStateText}>{emptyMessage}</Text>
        </View>
      ) : (
        <View style={styles.recordList}>
          {records.map((record) => (
            <View key={record.id} style={styles.recordRow}>
              <View style={styles.recordNameGroup}>
                <View style={styles.recordDot} />
                <View style={styles.recordTextGroup}>
                  <Text style={styles.recordName}>{record.name}</Text>
                  {record.category && <Text style={styles.recordCategory}>{record.category}</Text>}
                </View>
              </View>
              <View style={styles.recordActions}>
                <Pressable
                  accessibilityRole="button"
                  accessibilityLabel={`${record.name} kaydını düzenle`}
                  onPress={() => onAction({ kind, action: 'edit', record })}
                  style={({ pressed }) => [styles.iconButton, pressed && styles.pressed]}
                >
                  <Ionicons name="create-outline" size={19} color={Colors.textSecondary} />
                </Pressable>
                <Pressable
                  accessibilityRole="button"
                  accessibilityLabel={`${record.name} kaydını kaldır`}
                  onPress={() => onAction({ kind, action: 'remove', record })}
                  style={({ pressed }) => [styles.iconButton, pressed && styles.pressed]}
                >
                  <Ionicons name="trash-outline" size={18} color={Colors.danger} />
                </Pressable>
              </View>
            </View>
          ))}
        </View>
      )}
    </View>
  );
}

function RecordEditorModal({
  editor,
  onClose,
  onSelect,
  onSave,
  onDelete,
}: {
  editor: RecordEditor | null;
  onClose: () => void;
  onSelect: (id: string) => void;
  onSave: () => void;
  onDelete: () => void;
}) {
  if (!editor) {
    return null;
  }

  const isCondition = editor.kind === 'condition';
  const recordType = isCondition ? 'kronik rahatsızlık' : 'alerji';
  const title =
    editor.action === 'add'
      ? `${isCondition ? 'Rahatsızlık' : 'Alerji'} ekle`
      : editor.action === 'edit'
        ? `${isCondition ? 'Rahatsızlığı' : 'Alerjiyi'} düzenle`
        : 'Kaydı kaldır';

  return (
    <Modal animationType="fade" onRequestClose={onClose} transparent visible>
      <View style={styles.modalBackdrop}>
        <View style={styles.modalCard}>
          <View style={styles.modalHeader}>
            <Text style={styles.modalTitle}>{title}</Text>
            <Pressable
              accessibilityRole="button"
              accessibilityLabel="Pencereyi kapat"
              onPress={onClose}
              style={({ pressed }) => [styles.iconButton, pressed && styles.pressed]}
            >
              <Ionicons name="close" size={22} color={Colors.textSecondary} />
            </Pressable>
          </View>

          <ScrollView
            accessibilityLabel={`${title} içeriği`}
            contentContainerStyle={styles.modalContentContainer}
            keyboardShouldPersistTaps="handled"
            style={styles.modalContent}
          >
            {editor.action === 'remove' ? (
              <Text style={styles.modalDescription}>
                “{editor.record?.name}” {recordType} kaydını kaldırmak istediğinizden emin misiniz?
              </Text>
            ) : (
              <>
                <Text style={styles.modalDescription}>
                  {isCondition
                    ? 'Bir kronik rahatsızlık seçin.'
                    : 'Etken Madde veya Yardımcı Madde alerjilerinden birini seçin.'}
                </Text>
                {isCondition ? (
                  <RadioGroup
                    label="Kronik rahatsızlık seçenekleri"
                    options={CONDITION_OPTIONS.map(({ id, name }) => ({ id, label: name }))}
                    selectedId={editor.selectedId}
                    onSelect={onSelect}
                  />
                ) : (
                  <View style={styles.allergyOptionGroups}>
                    {ALLERGY_CATEGORIES.map((category) => (
                      <RadioGroup
                        key={category}
                        label={category}
                        options={ALLERGY_OPTIONS.filter(
                          (option) => option.category === category,
                        ).map(({ id, name }) => ({ id, label: name }))}
                        selectedId={editor.selectedId}
                        onSelect={onSelect}
                      />
                    ))}
                  </View>
                )}
              </>
            )}
            {editor.error && <Text style={styles.errorText}>{editor.error}</Text>}
          </ScrollView>

          <View style={styles.modalActions}>
            <Pressable
              accessibilityRole="button"
              accessibilityLabel="Vazgeç"
              onPress={onClose}
              style={({ pressed }) => [styles.secondaryButton, pressed && styles.pressed]}
            >
              <Text style={styles.secondaryButtonText}>Vazgeç</Text>
            </Pressable>
            <Pressable
              accessibilityRole="button"
              accessibilityLabel={
                editor.action === 'remove' ? 'Kaydı sil' : 'Değişiklikleri kaydet'
              }
              onPress={editor.action === 'remove' ? onDelete : onSave}
              style={({ pressed }) => [
                styles.primaryButton,
                editor.action === 'remove' && styles.removeButton,
                pressed && styles.pressed,
              ]}
            >
              <Text
                style={
                  editor.action === 'remove' ? styles.removeButtonText : styles.primaryButtonText
                }
              >
                {editor.action === 'remove' ? 'Sil' : 'Kaydet'}
              </Text>
            </Pressable>
          </View>
        </View>
      </View>
    </Modal>
  );
}

export default function HealthProfileScreen() {
  const { healthProfile, isAuthenticated, sessionId, signOut, tcknRegistered } = useAuth();
  if (!isAuthenticated || !healthProfile) {
    return null;
  }
  if (!tcknRegistered) {
    return (
      <View style={styles.tcknRestrictedContainer}>
        <Text style={styles.tcknRestrictedTitle}>TCKN doğrulaması gerekli</Text>
        <Text style={styles.tcknRestrictedText}>
          Sağlık profiline erişebilmek için önce TCKN kaydınızı tamamlamanız gerekir.
        </Text>
        <Pressable
          accessibilityRole="button"
          accessibilityLabel="Çıkış Yap"
          onPress={() => {
            void signOut();
            router.replace('/welcome');
          }}
          style={({ pressed }) => [
            styles.tcknRestrictedLogoutButton,
            pressed && styles.pressed,
          ]}
        >
          <Ionicons name="log-out-outline" size={18} color={Colors.danger} />
          <Text style={styles.tcknRestrictedLogoutText}>Çıkış Yap</Text>
        </Pressable>
      </View>
    );
  }
  return <HealthProfileForm key={sessionId} />;
}

function HealthProfileForm() {
  const { signOut, healthProfile, updateHealthProfile, reportActivity } = useAuth();
  const isDesktop = useIsDesktop();
  const [profileDraft, setProfileDraft] = useState<PersonalHealthInformation>(
    () => healthProfile?.personalInformation ?? EMPTY_PERSONAL_INFORMATION,
  );
  const [profileSaved, setProfileSaved] = useState(false);
  const [profileErrors, setProfileErrors] = useState<PersonalHealthInformationErrors>({});
  const [hasSubmittedProfile, setHasSubmittedProfile] = useState(false);
  const [editor, setEditor] = useState<RecordEditor | null>(null);
  const [isNativeDatePickerOpen, setNativeDatePickerOpen] = useState(false);
  const [datePickerDraft, setDatePickerDraft] = useState<Date | null>(null);
  const [webDateSelection, setWebDateSelection] = useState<{ start: number; end: number } | null>(
    null,
  );
  const webDateSelectionRef = useRef({ start: 0, end: 0 });

  if (!healthProfile) {
    return null;
  }

  const profile = healthProfile.personalInformation;
  const age = calculateAge(profileDraft.dateOfBirth);
  const profileHasChanges = (Object.keys(profileDraft) as (keyof PersonalHealthInformation)[]).some(
    (key) => profile[key] !== profileDraft[key],
  );

  const updateProfile = (key: keyof PersonalHealthInformation, value: string) => {
    reportActivity();
    const updated = { ...profileDraft, [key]: value };
    if (key === 'sexId' && value === 'male') {
      updated.pregnancyStatusId = '';
      updated.breastfeedingStatusId = '';
    }
    setProfileDraft(updated);
    if (hasSubmittedProfile) {
      setProfileErrors(validatePersonalHealthInformation(updated));
    }
    setProfileSaved(false);
  };

  const openNativeDatePicker = () => {
    Keyboard.dismiss();
    if (Platform.OS === 'ios') {
      setDatePickerDraft(parseDateOfBirth(profileDraft.dateOfBirth) ?? new Date());
    }
    setNativeDatePickerOpen(true);
  };

  const applyNativeDatePickerDraft = () => {
    if (datePickerDraft) {
      updateProfile('dateOfBirth', formatDateOfBirth(datePickerDraft));
    }
    setDatePickerDraft(null);
    setNativeDatePickerOpen(false);
  };

  const cancelNativeDatePickerDraft = () => {
    setDatePickerDraft(null);
    setNativeDatePickerOpen(false);
  };

  const openRecordEditor = (nextEditor: RecordEditor) => {
    reportActivity();
    Keyboard.dismiss();
    setEditor({
      ...nextEditor,
      selectedId: nextEditor.action === 'edit' ? nextEditor.record?.id : undefined,
      error: undefined,
    });
  };

  const handleEditorSelect = (selectedId: string) => {
    setEditor((current) => (current ? { ...current, selectedId, error: undefined } : current));
  };

  const handleEditorSave = () => {
    reportActivity();
    if (!editor || editor.action === 'remove') {
      return;
    }

    const recordKey = editor.kind === 'condition' ? 'conditions' : 'allergies';
    const options = editor.kind === 'condition' ? CONDITION_OPTIONS : ALLERGY_OPTIONS;
    const records = healthProfile[recordKey];
    const validation = validateHealthRecordSelection(
      editor.selectedId,
      options,
      records,
      editor.action === 'edit' ? editor.record?.id : undefined,
    );
    if (!validation.valid) {
      setEditor((current) => (current ? { ...current, error: validation.message } : current));
      return;
    }

    if (
      editor.action === 'edit' &&
      (!editor.record || !records.some((record) => record.id === editor.record?.id))
    ) {
      setEditor((current) =>
        current ? { ...current, error: 'Düzenlenecek kayıt bulunamadı.' } : current,
      );
      return;
    }

    const selectedRecord = validation.record;
    updateHealthProfile((current) => ({
      ...current,
      [recordKey]:
        editor.action === 'add'
          ? [...current[recordKey], selectedRecord]
          : current[recordKey].map((record) =>
              record.id === editor.record?.id ? selectedRecord : record,
            ),
    }));
    setEditor(null);
  };

  const handleEditorDelete = () => {
    reportActivity();
    if (!editor || editor.action !== 'remove' || !editor.record) {
      return;
    }

    const recordKey = editor.kind === 'condition' ? 'conditions' : 'allergies';
    updateHealthProfile((current) => ({
      ...current,
      [recordKey]: current[recordKey].filter((record) => record.id !== editor.record?.id),
    }));
    setEditor(null);
  };

  const handleProfileSave = () => {
    cancelNativeDatePickerDraft();
    setHasSubmittedProfile(true);
    const errors = validatePersonalHealthInformation(profileDraft);
    setProfileErrors(errors);
    if (Object.keys(errors).length > 0 || !profileHasChanges) {
      return;
    }

    const savedInformation = {
      ...profileDraft,
      fullName: profileDraft.fullName.trim(),
      email: profileDraft.email.trim(),
      dateOfBirth: profileDraft.dateOfBirth.trim(),
    };
    updateHealthProfile((current) => ({ ...current, personalInformation: savedInformation }));
    setProfileDraft(savedInformation);
    setProfileSaved(true);
  };

  const handleProfileCancel = () => {
    cancelNativeDatePickerDraft();
    setProfileDraft(profile);
    setProfileErrors({});
    setHasSubmittedProfile(false);
    setProfileSaved(false);
  };

  const handleLogout = () => {
    void signOut();
    router.replace('/welcome');
  };

  return (
    <>
      <KeyboardAvoidingView
        behavior={
          Platform.OS === 'ios' ? 'padding' : Platform.OS === 'android' ? 'height' : undefined
        }
        style={styles.keyboardAvoidingView}
      >
        <TouchableWithoutFeedback onPress={() => Keyboard.dismiss()} accessible={false}>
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
                subtitle="Kişisel bilgilerinizi, kronik rahatsızlıklarınızı ve alerjilerinizi görüntüleyin."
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
                      onChangeText={(value) => updateProfile('fullName', value)}
                      placeholderTextColor={Colors.textMuted}
                      style={[styles.input, profileErrors.fullName && styles.inputError]}
                      value={profileDraft.fullName}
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
                      onChangeText={(value) => updateProfile('email', value)}
                      placeholderTextColor={Colors.textMuted}
                      style={[styles.input, profileErrors.email && styles.inputError]}
                      value={profileDraft.email}
                    />
                    {profileErrors.email && (
                      <Text accessibilityRole="alert" style={styles.errorText}>
                        {profileErrors.email}
                      </Text>
                    )}
                  </View>
                  <View style={styles.fieldGroup}>
                    <Text style={styles.fieldLabel}>Doğum Tarihi</Text>
                    {Platform.OS === 'web' && (
                      <TextInput
                        accessibilityLabel="Doğum Tarihi"
                        keyboardType="numbers-and-punctuation"
                        onChangeText={(input) => {
                          const formatted = formatDateOfBirthInput(
                            input,
                            profileDraft.dateOfBirth,
                            webDateSelectionRef.current.start,
                          );
                          const selection = {
                            start: formatted.selectionStart,
                            end: formatted.selectionStart,
                          };
                          webDateSelectionRef.current = selection;
                          setWebDateSelection(selection);
                          updateProfile('dateOfBirth', formatted.value);
                        }}
                        onSelectionChange={({ nativeEvent }) => {
                          if (Platform.OS === 'web') {
                            webDateSelectionRef.current = nativeEvent.selection;
                            setWebDateSelection(nativeEvent.selection);
                          }
                        }}
                        placeholder="GG.AA.YYYY"
                        placeholderTextColor={Colors.textMuted}
                        selection={
                          Platform.OS === 'web' ? (webDateSelection ?? undefined) : undefined
                        }
                        style={[styles.input, profileErrors.dateOfBirth && styles.inputError]}
                        value={profileDraft.dateOfBirth}
                      />
                    )}
                    {Platform.OS === 'ios' && (
                      <Pressable
                        accessibilityRole="button"
                        accessibilityLabel="Doğum Tarihi seç"
                        accessibilityHint="Takvim açılır."
                        onPress={openNativeDatePicker}
                        style={({ pressed }) => [
                          styles.input,
                          styles.datePickerButton,
                          profileErrors.dateOfBirth && styles.inputError,
                          pressed && styles.pressed,
                        ]}
                      >
                        <Text
                          style={[
                            styles.datePickerText,
                            !profileDraft.dateOfBirth && styles.datePickerPlaceholder,
                          ]}
                        >
                          {profileDraft.dateOfBirth || 'GG.AA.YYYY'}
                        </Text>
                        <Ionicons name="calendar-outline" size={18} color={Colors.textSecondary} />
                      </Pressable>
                    )}
                    {Platform.OS === 'android' && (
                      <>
                        <Pressable
                          accessibilityRole="button"
                          accessibilityLabel="Doğum Tarihi seç"
                          accessibilityHint="Takvim açılır."
                          onPress={openNativeDatePicker}
                          style={({ pressed }) => [
                            styles.input,
                            styles.datePickerButton,
                            profileErrors.dateOfBirth && styles.inputError,
                            pressed && styles.pressed,
                          ]}
                        >
                          <Text
                            style={[
                              styles.datePickerText,
                              !profileDraft.dateOfBirth && styles.datePickerPlaceholder,
                            ]}
                          >
                            {profileDraft.dateOfBirth || 'GG.AA.YYYY'}
                          </Text>
                          <Ionicons
                            name="calendar-outline"
                            size={18}
                            color={Colors.textSecondary}
                          />
                        </Pressable>
                        {isNativeDatePickerOpen && (
                          <DateTimePicker
                            display="default"
                            maximumDate={new Date()}
                            minimumDate={new Date(1900, 0, 1)}
                            mode="date"
                            negativeButton={{ label: 'Vazgeç' }}
                            onDismiss={() => setNativeDatePickerOpen(false)}
                            onValueChange={(_event, date) => {
                              updateProfile('dateOfBirth', formatDateOfBirth(date));
                              setNativeDatePickerOpen(false);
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
                    {age !== null && <Text style={styles.calculatedAgeText}>Yaş: {age}</Text>}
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
                <Text style={styles.helperText}>
                  Sağlık profilinizde yaptığınız değişiklikler geçicidir ve sunucuya kaydedilmez.
                  Oturumunuz sona erdiğinde bu bilgiler silinir.
                </Text>
                <Text style={styles.helperText}>Yaş, doğum tarihinden otomatik hesaplanır.</Text>
                {profileSaved && (
                  <Text accessibilityLiveRegion="polite" style={styles.successText}>
                    Bilgiler bu oturum için kaydedildi.
                  </Text>
                )}
                <View style={styles.profileActions}>
                  {profileHasChanges && (
                    <Pressable
                      accessibilityRole="button"
                      accessibilityLabel="Değişiklikleri iptal et"
                      onPress={handleProfileCancel}
                      style={({ pressed }) => [styles.secondaryButton, pressed && styles.pressed]}
                    >
                      <Text style={styles.secondaryButtonText}>Vazgeç</Text>
                    </Pressable>
                  )}
                  <Pressable
                    accessibilityRole="button"
                    accessibilityLabel="Kişisel bilgileri kaydet"
                    onPress={handleProfileSave}
                    style={({ pressed }) => [styles.primaryButton, pressed && styles.pressed]}
                  >
                    <Text style={styles.primaryButtonText}>Kaydet</Text>
                  </Pressable>
                </View>
              </View>

              <View style={[styles.recordsRow, isDesktop && styles.recordsRowDesktop]}>
                <HealthRecordsSection
                  kind="condition"
                  title="Kronik Rahatsızlıklar"
                  icon="pulse-outline"
                  records={healthProfile.conditions}
                  emptyMessage="Henüz kronik rahatsızlık eklenmemiş."
                  onAction={openRecordEditor}
                />
                <HealthRecordsSection
                  kind="allergy"
                  title="Alerjiler"
                  icon="warning-outline"
                  records={healthProfile.allergies}
                  emptyMessage="Henüz alerji eklenmemiş."
                  onAction={openRecordEditor}
                />
              </View>

              <Text style={styles.disclaimer}>
                Bu bilgiler yalnızca geçerli oturum süresince bellekte tutulur ve sunucuya
                gönderilmez.
              </Text>

              {!isDesktop && (
                <Pressable
                  accessibilityRole="button"
                  accessibilityLabel="Çıkış Yap"
                  onPress={handleLogout}
                  style={({ pressed }) => [styles.logoutButton, pressed && styles.pressed]}
                >
                  <Ionicons name="log-out-outline" size={20} color={Colors.danger} />
                  <Text style={styles.logoutButtonText}>Çıkış Yap</Text>
                </Pressable>
              )}
            </View>
          </ScrollView>
        </TouchableWithoutFeedback>
      </KeyboardAvoidingView>

      <RecordEditorModal
        editor={editor}
        onClose={() => setEditor(null)}
        onSelect={handleEditorSelect}
        onSave={handleEditorSave}
        onDelete={handleEditorDelete}
      />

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
                maximumDate={new Date()}
                minimumDate={new Date(1900, 0, 1)}
                mode="date"
                onValueChange={(_event, date) => setDatePickerDraft(date)}
                style={styles.iosDatePicker}
                themeVariant="light"
                value={datePickerDraft ?? new Date()}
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

const styles = StyleSheet.create({
  tcknRestrictedContainer: {
    flex: 1,
    alignItems: 'center',
    justifyContent: 'center',
    padding: 24,
  },
  tcknRestrictedTitle: {
    marginBottom: 8,
    fontSize: FontSizes.lg,
    fontWeight: '700',
    color: Colors.text,
    textAlign: 'center',
  },
  tcknRestrictedText: {
    maxWidth: 440,
    fontSize: FontSizes.md,
    color: Colors.textSecondary,
    lineHeight: 22,
    textAlign: 'center',
  },
  tcknRestrictedLogoutButton: {
    minHeight: 44,
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'center',
    gap: 8,
    borderRadius: 10,
    backgroundColor: Colors.dangerSoft,
    paddingHorizontal: 16,
    marginTop: 16,
  },
  tcknRestrictedLogoutText: {
    color: Colors.danger,
    fontSize: FontSizes.sm,
    fontWeight: '600',
  },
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
    flex: 1,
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
  datePickerButton: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
  },
  datePickerText: {
    fontSize: FontSizes.sm,
    color: Colors.text,
  },
  datePickerPlaceholder: {
    color: Colors.textMuted,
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
  addButton: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 4,
    paddingVertical: 8,
    paddingHorizontal: 10,
    borderRadius: 10,
    backgroundColor: Colors.primarySoft,
  },
  addButtonText: {
    fontSize: FontSizes.sm,
    fontWeight: '600',
    color: Colors.primary,
  },
  recordList: {
    gap: 8,
  },
  recordRow: {
    minHeight: 52,
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    borderWidth: 1,
    borderColor: Colors.border,
    borderRadius: 12,
    paddingLeft: 12,
    paddingRight: 6,
    gap: 8,
  },
  recordNameGroup: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 10,
    flex: 1,
  },
  recordDot: {
    width: 8,
    height: 8,
    borderRadius: 4,
    backgroundColor: Colors.primary,
  },
  recordName: {
    flexShrink: 1,
    fontSize: FontSizes.sm,
    fontWeight: '500',
    color: Colors.text,
  },
  recordTextGroup: {
    flex: 1,
    gap: 2,
  },
  recordCategory: {
    fontSize: FontSizes.xs,
    color: Colors.textSecondary,
  },
  recordActions: {
    flexDirection: 'row',
    alignItems: 'center',
  },
  iconButton: {
    width: 40,
    height: 40,
    alignItems: 'center',
    justifyContent: 'center',
    borderRadius: 10,
  },
  emptyState: {
    minHeight: 88,
    alignItems: 'center',
    justifyContent: 'center',
    gap: 8,
    borderWidth: 1,
    borderColor: Colors.border,
    borderStyle: 'dashed',
    borderRadius: 12,
    padding: 16,
  },
  emptyStateText: {
    fontSize: FontSizes.sm,
    color: Colors.textSecondary,
    textAlign: 'center',
  },
  recordsRow: {
    gap: 16,
  },
  recordsRowDesktop: {
    flexDirection: 'row',
    alignItems: 'stretch',
  },
  disclaimer: {
    fontSize: FontSizes.xs,
    color: Colors.textSecondary,
    lineHeight: 18,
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
  buttonDisabled: {
    opacity: 0.55,
  },
  removeButton: {
    backgroundColor: Colors.dangerSoft,
  },
  removeButtonText: {
    fontSize: FontSizes.sm,
    fontWeight: '600',
    color: Colors.danger,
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
  modalBackdrop: {
    flex: 1,
    alignItems: 'center',
    justifyContent: 'center',
    backgroundColor: 'rgba(15, 23, 42, 0.4)',
    padding: 16,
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
  modalContent: {
    flexShrink: 1,
  },
  modalContentContainer: {
    gap: 16,
    paddingVertical: 2,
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
  modalDescription: {
    fontSize: FontSizes.sm,
    color: Colors.textSecondary,
    lineHeight: 20,
  },
  allergyOptionGroups: {
    gap: 12,
  },
  modalActions: {
    flexDirection: 'row',
    flexWrap: 'wrap',
    justifyContent: 'flex-end',
    gap: 10,
  },
  logoutButton: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'center',
    gap: 8,
    backgroundColor: Colors.dangerSoft,
    paddingVertical: 14,
    borderRadius: 12,
  },
  logoutButtonText: {
    fontSize: FontSizes.md,
    fontWeight: '600',
    color: Colors.danger,
  },
  pressed: {
    opacity: 0.75,
  },
});
