import { type ComponentProps, useState } from 'react';
import { Ionicons } from '@expo/vector-icons';
import { router } from 'expo-router';
import { DateTimePicker } from '@expo/ui/community/datetime-picker';
import {
  Modal,
  Platform,
  Pressable,
  ScrollView,
  StyleSheet,
  Text,
  TextInput,
  View,
} from 'react-native';
import { useIsDesktop } from '@/components/AppShell';
import { ScreenHeader } from '@/components/ScreenHeader';
import { Colors } from '@/constants/colors';
import { useAuth } from '@/contexts/AuthContext';
import { FontSizes } from '@/constants/typography';

type RecordKind = 'condition' | 'allergy';
type RecordAction = 'add' | 'edit' | 'remove';
type AllergyCategory = 'Etken Madde' | 'Yardımcı Madde';

interface HealthRecord {
  id: string;
  name: string;
  category?: AllergyCategory;
}

interface RecordEditor {
  kind: RecordKind;
  action: RecordAction;
  record?: HealthRecord;
  selectedId?: string;
  error?: string;
}

interface ProfileData {
  fullName: string;
  email: string;
  dateOfBirth: string;
  sexId: string;
  pregnancyStatusId: string;
  breastfeedingStatusId: string;
}

const INITIAL_PROFILE: ProfileData = {
  fullName: 'Deniz Yılmaz',
  email: 'deniz.yilmaz@example.test',
  dateOfBirth: '10.05.1994',
  sexId: 'female',
  pregnancyStatusId: 'no',
  breastfeedingStatusId: 'no',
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

const CONDITION_EXAMPLES = CONDITION_OPTIONS.slice(0, 2);
const ALLERGY_EXAMPLES = ALLERGY_OPTIONS.filter(
  (option) => option.id === 'allergy-penicillin' || option.id === 'allergy-lactose',
);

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

function parseDateOfBirth(dateOfBirth: string, today = new Date()): Date | null {
  const dateMatch = /^(\d{2})\.(\d{2})\.(\d{4})$/.exec(dateOfBirth.trim());
  if (!dateMatch) {
    return null;
  }

  const day = Number(dateMatch[1]);
  const month = Number(dateMatch[2]);
  const year = Number(dateMatch[3]);
  if (year < 1900 || year > today.getFullYear()) {
    return null;
  }

  const birthDate = new Date(0);
  birthDate.setHours(0, 0, 0, 0);
  birthDate.setFullYear(year, month - 1, day);

  const todayDate = new Date(today);
  todayDate.setHours(0, 0, 0, 0);
  if (
    birthDate.getFullYear() !== year ||
    birthDate.getMonth() !== month - 1 ||
    birthDate.getDate() !== day ||
    birthDate > todayDate
  ) {
    return null;
  }

  return birthDate;
}

function calculateAge(dateOfBirth: string, today = new Date()): number | null {
  const birthDate = parseDateOfBirth(dateOfBirth, today);
  if (!birthDate) {
    return null;
  }

  const todayDate = new Date(today);
  let age = todayDate.getFullYear() - birthDate.getFullYear();
  if (
    todayDate.getMonth() < birthDate.getMonth() ||
    (todayDate.getMonth() === birthDate.getMonth() && todayDate.getDate() < birthDate.getDate())
  ) {
    age -= 1;
  }
  return age;
}

function formatDateOfBirth(date: Date): string {
  const day = String(date.getDate()).padStart(2, '0');
  const month = String(date.getMonth() + 1).padStart(2, '0');
  return `${day}.${month}.${date.getFullYear()}`;
}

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
                    : 'Etken madde veya yardımcı madde alerjilerinden birini seçin.'}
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
                    {(['Etken Madde', 'Yardımcı Madde'] as const).map((category) => {
                      const categoryOptions = ALLERGY_OPTIONS.filter(
                        (option) => option.category === category,
                      );
                      return (
                        <RadioGroup
                          key={category}
                          label={category}
                          options={categoryOptions.map(({ id, name }) => ({ id, label: name }))}
                          selectedId={editor.selectedId}
                          onSelect={onSelect}
                        />
                      );
                    })}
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
              disabled={editor.action !== 'remove' && !editor.selectedId}
              onPress={editor.action === 'remove' ? onDelete : onSave}
              style={({ pressed }) => [
                styles.primaryButton,
                editor.action === 'remove' && styles.removeButton,
                editor.action !== 'remove' && !editor.selectedId && styles.buttonDisabled,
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
  const { signOut } = useAuth();
  const isDesktop = useIsDesktop();
  const [profile, setProfile] = useState(INITIAL_PROFILE);
  const [profileDraft, setProfileDraft] = useState(INITIAL_PROFILE);
  const [profileSaved, setProfileSaved] = useState(false);
  const [conditions, setConditions] = useState(CONDITION_EXAMPLES);
  const [allergies, setAllergies] = useState(ALLERGY_EXAMPLES);
  const [editor, setEditor] = useState<RecordEditor | null>(null);
  const [isNativeDatePickerOpen, setNativeDatePickerOpen] = useState(false);

  const age = calculateAge(profileDraft.dateOfBirth);
  const profileHasChanges =
    profile.fullName !== profileDraft.fullName ||
    profile.email !== profileDraft.email ||
    profile.dateOfBirth !== profileDraft.dateOfBirth ||
    profile.sexId !== profileDraft.sexId ||
    profile.pregnancyStatusId !== profileDraft.pregnancyStatusId ||
    profile.breastfeedingStatusId !== profileDraft.breastfeedingStatusId;

  const updateProfile = (key: keyof ProfileData, value: string) => {
    setProfileDraft((current) => {
      if (key === 'sexId') {
        if (value === 'male') {
          return {
            ...current,
            sexId: value,
            pregnancyStatusId: '',
            breastfeedingStatusId: '',
          };
        }
        if (current.sexId === 'male') {
          return {
            ...current,
            sexId: value,
            pregnancyStatusId: 'unspecified',
            breastfeedingStatusId: 'unspecified',
          };
        }
      }
      return { ...current, [key]: value };
    });
    setProfileSaved(false);
  };

  const openRecordEditor = (nextEditor: RecordEditor) => {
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
    if (!editor || editor.action === 'remove' || !editor.selectedId) {
      return;
    }

    const options = editor.kind === 'condition' ? CONDITION_OPTIONS : ALLERGY_OPTIONS;
    const selectedRecord = options.find((option) => option.id === editor.selectedId);
    if (!selectedRecord) {
      setEditor((current) =>
        current ? { ...current, error: 'Listeden geçerli bir seçenek belirleyin.' } : current,
      );
      return;
    }

    const records = editor.kind === 'condition' ? conditions : allergies;
    const isDuplicate = records.some(
      (record) => record.id === selectedRecord.id && record.id !== editor.record?.id,
    );
    if (isDuplicate) {
      setEditor((current) =>
        current ? { ...current, error: 'Bu kayıt zaten listenizde bulunuyor.' } : current,
      );
      return;
    }

    const updateRecords = (current: HealthRecord[]) =>
      editor.action === 'add'
        ? [...current, selectedRecord]
        : current.map((record) => (record.id === editor.record?.id ? selectedRecord : record));

    if (editor.kind === 'condition') {
      setConditions(updateRecords);
    } else {
      setAllergies(updateRecords);
    }
    setEditor(null);
  };

  const handleEditorDelete = () => {
    if (!editor || editor.action !== 'remove' || !editor.record) {
      return;
    }

    if (editor.kind === 'condition') {
      setConditions((current) => current.filter((record) => record.id !== editor.record?.id));
    } else {
      setAllergies((current) => current.filter((record) => record.id !== editor.record?.id));
    }
    setEditor(null);
  };

  const handleProfileSave = () => {
    if (!profileHasChanges || age === null) {
      return;
    }

    setProfile(profileDraft);
    setProfileSaved(true);
  };

  const handleLogout = () => {
    signOut();
    router.replace('/welcome');
  };

  return (
    <>
      <ScrollView contentContainerStyle={styles.scrollContent} keyboardShouldPersistTaps="handled">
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
              <View style={styles.exampleBadge}>
                <Text style={styles.exampleBadgeText}>Örnek</Text>
              </View>
            </View>

            <View style={styles.profileFields}>
              <View style={styles.fieldGroup}>
                <Text style={styles.fieldLabel}>Ad Soyad</Text>
                <TextInput
                  accessibilityLabel="Ad Soyad"
                  onChangeText={(value) => updateProfile('fullName', value)}
                  placeholderTextColor={Colors.textMuted}
                  style={styles.input}
                  value={profileDraft.fullName}
                />
              </View>
              <View style={styles.fieldGroup}>
                <Text style={styles.fieldLabel}>E-posta</Text>
                <TextInput
                  accessibilityLabel="E-posta"
                  autoCapitalize="none"
                  keyboardType="email-address"
                  onChangeText={(value) => updateProfile('email', value)}
                  placeholderTextColor={Colors.textMuted}
                  style={styles.input}
                  value={profileDraft.email}
                />
              </View>
              <View style={styles.fieldGroup}>
                <Text style={styles.fieldLabel}>Doğum Tarihi</Text>
                {Platform.OS === 'web' && (
                  <TextInput
                    accessibilityLabel="Doğum Tarihi"
                    keyboardType="numbers-and-punctuation"
                    onChangeText={(value) => updateProfile('dateOfBirth', value)}
                    placeholder="GG.AA.YYYY"
                    placeholderTextColor={Colors.textMuted}
                    style={styles.input}
                    value={profileDraft.dateOfBirth}
                  />
                )}
                {Platform.OS === 'ios' && (
                  <DateTimePicker
                    accentColor={Colors.primary}
                    display="compact"
                    locale="tr_TR"
                    maximumDate={new Date()}
                    minimumDate={new Date(1900, 0, 1)}
                    mode="date"
                    onValueChange={(_event, date) =>
                      updateProfile('dateOfBirth', formatDateOfBirth(date))
                    }
                    style={styles.nativeDatePicker}
                    value={parseDateOfBirth(profileDraft.dateOfBirth) ?? new Date()}
                  />
                )}
                {Platform.OS === 'android' && (
                  <>
                    <Pressable
                      accessibilityRole="button"
                      accessibilityLabel="Doğum Tarihi seç"
                      accessibilityHint="Takvim açılır."
                      onPress={() => setNativeDatePickerOpen(true)}
                      style={({ pressed }) => [
                        styles.input,
                        styles.datePickerButton,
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
                {age !== null && <Text style={styles.calculatedAgeText}>Yaş: {age}</Text>}
              </View>
            </View>
            <View style={styles.selectionGroups}>
              <RadioGroup
                label="Cinsiyet"
                options={SEX_OPTIONS}
                selectedId={profileDraft.sexId}
                onSelect={(value) => updateProfile('sexId', value)}
              />
              {profileDraft.sexId !== 'male' && (
                <>
                  <RadioGroup
                    label="Gebelik Durumu"
                    options={STATUS_OPTIONS}
                    selectedId={profileDraft.pregnancyStatusId}
                    onSelect={(value) => updateProfile('pregnancyStatusId', value)}
                  />
                  <RadioGroup
                    label="Emzirme Durumu"
                    options={STATUS_OPTIONS}
                    selectedId={profileDraft.breastfeedingStatusId}
                    onSelect={(value) => updateProfile('breastfeedingStatusId', value)}
                  />
                </>
              )}
            </View>
            <Text style={styles.helperText}>
              Yaş, doğum tarihinden otomatik hesaplanır. Bilgiler uygulama açıkken geçici olarak
              bellekte tutulur.
            </Text>
            {age === null && (
              <Text accessibilityLiveRegion="polite" style={styles.errorText}>
                Geçerli bir doğum tarihi girin (GG.AA.YYYY).
              </Text>
            )}
            {profileSaved && (
              <Text accessibilityLiveRegion="polite" style={styles.successText}>
                Bilgiler bu oturum için kaydedildi.
              </Text>
            )}
            <Pressable
              accessibilityRole="button"
              accessibilityLabel="Kişisel bilgileri kaydet"
              accessibilityState={{ disabled: !profileHasChanges || age === null }}
              disabled={!profileHasChanges || age === null}
              onPress={handleProfileSave}
              style={({ pressed }) => [
                styles.primaryButton,
                (!profileHasChanges || age === null) && styles.buttonDisabled,
                pressed && styles.pressed,
              ]}
            >
              <Text style={styles.primaryButtonText}>Kaydet</Text>
            </Pressable>
          </View>

          <View style={[styles.recordsRow, isDesktop && styles.recordsRowDesktop]}>
            <HealthRecordsSection
              kind="condition"
              title="Kronik Rahatsızlıklar"
              icon="pulse-outline"
              records={conditions}
              emptyMessage="Henüz kronik rahatsızlık eklenmemiş."
              onAction={openRecordEditor}
            />
            <HealthRecordsSection
              kind="allergy"
              title="Alerjiler"
              icon="warning-outline"
              records={allergies}
              emptyMessage="Henüz alerji eklenmemiş."
              onAction={openRecordEditor}
            />
          </View>

          <Text style={styles.disclaimer}>
            Rahatsızlık ve alerji kayıtları yalnızca arayüzü göstermek için kullanılan örnek
            verilerdir.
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

      <RecordEditorModal
        editor={editor}
        onClose={() => setEditor(null)}
        onSelect={handleEditorSelect}
        onSave={handleEditorSave}
        onDelete={handleEditorDelete}
      />
    </>
  );
}

const styles = StyleSheet.create({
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
  exampleBadge: {
    backgroundColor: Colors.primarySoft,
    borderRadius: 999,
    paddingHorizontal: 10,
    paddingVertical: 5,
  },
  exampleBadgeText: {
    fontSize: FontSizes.xs,
    fontWeight: '600',
    color: Colors.primary,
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
    flexDirection: 'row',
    flexWrap: 'wrap',
    gap: 12,
  },
  choiceGroup: {
    flex: 1,
    minWidth: 220,
    gap: 8,
    borderWidth: 1,
    borderColor: Colors.border,
    borderRadius: 12,
    padding: 12,
  },
  choiceOptions: {
    flexDirection: 'row',
    flexWrap: 'wrap',
    gap: 6,
  },
  choiceOption: {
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
  nativeDatePicker: {
    minHeight: 44,
    alignSelf: 'flex-start',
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
