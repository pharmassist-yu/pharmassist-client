import { Ionicons } from '@expo/vector-icons';
import { router, useLocalSearchParams } from 'expo-router';
import { Pressable, ScrollView, StyleSheet, Text, View } from 'react-native';
import { usePreviewIsDesktop } from '@/components/ProfessionalPreviewShell';
import { Colors } from '@/constants/colors';
import { FontSizes } from '@/constants/typography';
import { SYNTHETIC_PATIENTS } from '@/services/professionalPreviewFixtures';
import {
  calculateAge,
  formatTurkishDate,
  getActiveSyntheticPatientById,
  getInitials,
} from '@/services/professionalPreviewService';
import type { SyntheticPatientSex } from '@/types/professionalPreview';

function formatReproductiveStatus(value: string | null, sex: SyntheticPatientSex): string {
  if (value) {
    return value;
  }
  return sex === 'Erkek' ? 'Uygulanabilir değil' : 'Belirtilmemiş';
}

interface InfoRowProps {
  label: string;
  value: string;
}

function InfoRow({ label, value }: InfoRowProps) {
  return (
    <View style={styles.infoRow}>
      <Text style={styles.infoLabel}>{label}</Text>
      <Text style={styles.infoValue}>{value}</Text>
    </View>
  );
}

export default function ProfessionalPreviewProfileScreen() {
  const isDesktop = usePreviewIsDesktop();
  const { patientId } = useLocalSearchParams<{ patientId?: string | string[] }>();

  const resolvedId = Array.isArray(patientId) ? (patientId[0] ?? '') : (patientId ?? '');
  const patient = getActiveSyntheticPatientById(resolvedId, SYNTHETIC_PATIENTS);

  const handleReturnToSearch = () => {
    if (router.canGoBack()) {
      router.back();
    } else {
      router.replace('/professional-preview');
    }
  };

  if (!patient) {
    return (
      <ScrollView style={styles.scroll} contentContainerStyle={styles.scrollContent}>
        <View style={styles.container}>
          <Pressable
            accessibilityRole="button"
            accessibilityLabel="Hasta Aramaya Dön"
            onPress={handleReturnToSearch}
            style={({ pressed }) => [styles.backLink, pressed && styles.pressed]}
          >
            <Ionicons name="arrow-back" size={18} color={Colors.primary} />
            <Text style={styles.backLinkText}>Hasta Aramaya Dön</Text>
          </Pressable>

          <View style={styles.notFoundCard}>
            <View style={styles.warningIconBox}>
              <Ionicons name="alert-circle-outline" size={30} color={Colors.warning} />
            </View>
            <Text style={styles.notFoundTitle}>Aktif Örnek Hasta Bulunamadı</Text>
            <Text style={styles.notFoundDescription}>
              İstenen kayıt geçersiz, pasif veya silinmiş olabilir. Önizleme modunda yalnızca aktif
              örnek hasta profilleri görüntülenebilir.
            </Text>
            <Pressable
              accessibilityRole="button"
              accessibilityLabel="Hasta Aramaya Dön"
              onPress={handleReturnToSearch}
              style={({ pressed }) => [styles.primaryButton, pressed && styles.pressed]}
            >
              <Text style={styles.primaryButtonText}>Hasta Aramaya Dön</Text>
            </Pressable>
          </View>
        </View>
      </ScrollView>
    );
  }

  const calculatedAge = calculateAge(patient.dateOfBirth);
  const ageDisplay = calculatedAge !== null ? `${calculatedAge} yaş` : 'Hesaplanamadı';

  return (
    <ScrollView style={styles.scroll} contentContainerStyle={styles.scrollContent}>
      <View style={styles.container}>
        <Pressable
          accessibilityRole="button"
          accessibilityLabel="Hasta Aramaya Dön"
          onPress={handleReturnToSearch}
          style={({ pressed }) => [styles.backLink, pressed && styles.pressed]}
        >
          <Ionicons name="arrow-back" size={18} color={Colors.primary} />
          <Text style={styles.backLinkText}>Hasta Aramaya Dön</Text>
        </Pressable>

        <View style={styles.headerBlock}>
          <Text style={styles.title}>Hasta Sağlık Profili</Text>
          <Text style={styles.subtitle}>
            Seçilen örnek hastanın kayıtlı demografik ve tıbbi bilgilerinin salt okunur görünümü.
          </Text>
        </View>

        <View style={styles.summaryCard}>
          <View style={styles.summaryIdentity}>
            <View style={styles.avatar}>
              <Text style={styles.avatarText}>{getInitials(patient.fullName)}</Text>
            </View>
            <View style={styles.summaryTextBlock}>
              <View style={styles.summaryTitleRow}>
                <Text style={styles.patientName}>{patient.fullName}</Text>
                <View style={styles.activeBadge}>
                  <Text style={styles.activeBadgeText}>Aktif • Örnek Kayıt</Text>
                </View>
              </View>
              <Text style={styles.summaryMeta}>
                Maskeli TCKN: {patient.maskedTckn} • Doğum: {formatTurkishDate(patient.dateOfBirth)}{' '}
                • Yaş: {ageDisplay} • {patient.sex}
              </Text>
            </View>
          </View>
        </View>

        <View style={[styles.grid, isDesktop && styles.gridDesktop]}>
          <View style={[styles.sectionCard, isDesktop && styles.gridItemDesktop]}>
            <View style={styles.sectionHeader}>
              <Ionicons name="person-outline" size={20} color={Colors.primary} />
              <Text style={styles.sectionTitle}>Kişisel ve Demografik Bilgiler</Text>
            </View>
            <View style={styles.infoList}>
              <InfoRow label="Ad Soyad" value={patient.fullName} />
              <InfoRow label="Maskeli TCKN" value={patient.maskedTckn} />
              <InfoRow label="Doğum Tarihi" value={formatTurkishDate(patient.dateOfBirth)} />
              <InfoRow label="Hesaplanan Yaş" value={ageDisplay} />
              <InfoRow label="Cinsiyet" value={patient.sex} />
              <InfoRow label="E-posta (Örnek)" value={patient.email} />
              <InfoRow
                label="Gebelik Durumu"
                value={formatReproductiveStatus(patient.pregnancyStatus, patient.sex)}
              />
              <InfoRow
                label="Emzirme Durumu"
                value={formatReproductiveStatus(patient.breastfeedingStatus, patient.sex)}
              />
            </View>
          </View>

          <View style={[styles.sectionCard, isDesktop && styles.gridItemDesktop]}>
            <View style={styles.sectionHeader}>
              <Ionicons name="heart-outline" size={20} color={Colors.primary} />
              <Text style={styles.sectionTitle}>
                Kayıtlı Kronik Hastalıklar ({patient.conditions.length})
              </Text>
            </View>
            {patient.conditions.length === 0 ? (
              <Text style={styles.missingNotice}>Kayıtlı kronik hastalık bulunmuyor.</Text>
            ) : (
              <View style={styles.itemList}>
                {patient.conditions.map((condition) => (
                  <View key={condition.id} style={styles.bulletRow}>
                    <View style={styles.bulletDot} />
                    <Text style={styles.itemText}>{condition.name}</Text>
                  </View>
                ))}
              </View>
            )}
          </View>

          <View style={[styles.sectionCard, isDesktop && styles.gridItemDesktop]}>
            <View style={styles.sectionHeader}>
              <Ionicons name="alert-circle-outline" size={20} color={Colors.primary} />
              <Text style={styles.sectionTitle}>
                Kayıtlı Alerjiler ({patient.allergies.length})
              </Text>
            </View>
            {patient.allergies.length === 0 ? (
              <Text style={styles.missingNotice}>Kayıtlı alerji bilgisi bulunmuyor.</Text>
            ) : (
              <View style={styles.itemList}>
                {patient.allergies.map((allergy) => (
                  <View key={allergy.id} style={styles.allergyRow}>
                    <View style={styles.allergyMain}>
                      <View style={styles.bulletDot} />
                      <Text style={styles.itemText}>{allergy.name}</Text>
                    </View>
                    <View style={styles.categoryBadge}>
                      <Text style={styles.categoryBadgeText}>{allergy.category}</Text>
                    </View>
                  </View>
                ))}
              </View>
            )}
          </View>

          <View style={[styles.sectionCard, isDesktop && styles.gridItemDesktop]}>
            <View style={styles.sectionHeader}>
              <Ionicons name="medical-outline" size={20} color={Colors.primary} />
              <Text style={styles.sectionTitle}>
                Güncel İlaçlar ve Dozaj Bilgileri ({patient.currentMedications.length})
              </Text>
            </View>
            {patient.currentMedications.length === 0 ? (
              <Text style={styles.missingNotice}>Kayıtlı güncel ilaç bulunmuyor.</Text>
            ) : (
              <View style={styles.itemList}>
                {patient.currentMedications.map((med) => (
                  <View key={med.id} style={styles.medicationRow}>
                    <View style={styles.medicationHeader}>
                      <Text style={styles.medicationName}>{med.name}</Text>
                      <View style={styles.dosageBadge}>
                        <Text style={styles.dosageBadgeText}>{med.dosage}</Text>
                      </View>
                    </View>
                    <Text style={styles.medicationFrequency}>Kullanım: {med.frequency}</Text>
                  </View>
                ))}
              </View>
            )}
          </View>
        </View>

        <View style={styles.readOnlyNotice}>
          <Ionicons name="lock-closed-outline" size={18} color={Colors.primary} />
          <Text style={styles.readOnlyNoticeText}>
            <Text style={styles.readOnlyNoticeBold}>Salt Okunur Önizleme Erişimi:</Text> Bu ekranda
            yalnızca kayıtlı örnek sağlık bilgileri görüntülenir. Ekleme, düzenleme, silme, ilaç
            arama, eşdeğer önerisi veya ek klinik değerlendirme işlemleri yer almaz.
          </Text>
        </View>
      </View>
    </ScrollView>
  );
}

const styles = StyleSheet.create({
  scroll: {
    flex: 1,
    backgroundColor: Colors.background,
  },
  scrollContent: {
    padding: 20,
    paddingBottom: 32,
  },
  container: {
    width: '100%',
    maxWidth: 960,
    alignSelf: 'center',
    gap: 16,
  },
  backLink: {
    flexDirection: 'row',
    alignItems: 'center',
    alignSelf: 'flex-start',
    gap: 6,
    paddingVertical: 4,
  },
  backLinkText: {
    fontSize: FontSizes.sm,
    fontWeight: '600',
    color: Colors.primary,
  },
  headerBlock: {
    gap: 4,
  },
  title: {
    fontSize: FontSizes.xl,
    fontWeight: '700',
    color: Colors.text,
  },
  subtitle: {
    fontSize: FontSizes.sm,
    color: Colors.textSecondary,
    lineHeight: 20,
  },
  summaryCard: {
    backgroundColor: Colors.surface,
    borderWidth: 1,
    borderColor: Colors.border,
    borderRadius: 16,
    padding: 16,
  },
  summaryIdentity: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 14,
  },
  avatar: {
    width: 52,
    height: 52,
    borderRadius: 26,
    backgroundColor: Colors.primarySoft,
    alignItems: 'center',
    justifyContent: 'center',
  },
  avatarText: {
    fontSize: FontSizes.md,
    fontWeight: '700',
    color: Colors.primary,
  },
  summaryTextBlock: {
    flex: 1,
    gap: 4,
  },
  summaryTitleRow: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 8,
    flexWrap: 'wrap',
  },
  patientName: {
    fontSize: FontSizes.lg,
    fontWeight: '700',
    color: Colors.text,
  },
  activeBadge: {
    backgroundColor: Colors.successSoft,
    paddingHorizontal: 10,
    paddingVertical: 3,
    borderRadius: 999,
  },
  activeBadgeText: {
    fontSize: FontSizes.xs,
    fontWeight: '600',
    color: Colors.success,
  },
  summaryMeta: {
    fontSize: FontSizes.xs,
    color: Colors.textSecondary,
    lineHeight: 18,
  },
  grid: {
    gap: 16,
  },
  gridDesktop: {
    flexDirection: 'row',
    flexWrap: 'wrap',
    alignItems: 'stretch',
  },
  gridItemDesktop: {
    width: '48.8%',
  },
  sectionCard: {
    backgroundColor: Colors.surface,
    borderWidth: 1,
    borderColor: Colors.border,
    borderRadius: 16,
    padding: 16,
    gap: 12,
  },
  sectionHeader: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 8,
    paddingBottom: 10,
    borderBottomWidth: 1,
    borderBottomColor: Colors.border,
  },
  sectionTitle: {
    flex: 1,
    fontSize: FontSizes.md,
    fontWeight: '700',
    color: Colors.text,
  },
  infoList: {
    gap: 10,
  },
  infoRow: {
    flexDirection: 'row',
    justifyContent: 'space-between',
    alignItems: 'flex-start',
    gap: 12,
  },
  infoLabel: {
    fontSize: FontSizes.xs,
    color: Colors.textSecondary,
  },
  infoValue: {
    flex: 1,
    fontSize: FontSizes.sm,
    fontWeight: '600',
    color: Colors.text,
    textAlign: 'right',
  },
  itemList: {
    gap: 10,
  },
  bulletRow: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 10,
    backgroundColor: Colors.background,
    borderRadius: 10,
    paddingHorizontal: 12,
    paddingVertical: 10,
  },
  bulletDot: {
    width: 7,
    height: 7,
    borderRadius: 4,
    backgroundColor: Colors.primary,
  },
  itemText: {
    flex: 1,
    fontSize: FontSizes.sm,
    fontWeight: '600',
    color: Colors.text,
  },
  allergyRow: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    gap: 10,
    backgroundColor: Colors.background,
    borderRadius: 10,
    paddingHorizontal: 12,
    paddingVertical: 10,
  },
  allergyMain: {
    flex: 1,
    flexDirection: 'row',
    alignItems: 'center',
    gap: 10,
  },
  categoryBadge: {
    backgroundColor: Colors.surface,
    borderWidth: 1,
    borderColor: Colors.border,
    paddingHorizontal: 8,
    paddingVertical: 3,
    borderRadius: 999,
  },
  categoryBadgeText: {
    fontSize: 11,
    fontWeight: '600',
    color: Colors.textSecondary,
  },
  medicationRow: {
    backgroundColor: Colors.background,
    borderWidth: 1,
    borderColor: Colors.border,
    borderRadius: 10,
    padding: 12,
    gap: 4,
  },
  medicationHeader: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    gap: 8,
    flexWrap: 'wrap',
  },
  medicationName: {
    fontSize: FontSizes.sm,
    fontWeight: '700',
    color: Colors.text,
  },
  dosageBadge: {
    backgroundColor: Colors.primarySoft,
    paddingHorizontal: 8,
    paddingVertical: 3,
    borderRadius: 999,
  },
  dosageBadgeText: {
    fontSize: FontSizes.xs,
    fontWeight: '600',
    color: Colors.primary,
  },
  medicationFrequency: {
    fontSize: FontSizes.xs,
    color: Colors.textSecondary,
  },
  missingNotice: {
    fontSize: FontSizes.sm,
    color: Colors.textSecondary,
    fontStyle: 'italic',
    backgroundColor: Colors.background,
    borderRadius: 10,
    padding: 12,
  },
  readOnlyNotice: {
    flexDirection: 'row',
    alignItems: 'flex-start',
    gap: 10,
    backgroundColor: Colors.primarySoft,
    borderWidth: 1,
    borderColor: Colors.border,
    borderRadius: 12,
    padding: 14,
  },
  readOnlyNoticeText: {
    flex: 1,
    fontSize: FontSizes.xs,
    color: Colors.text,
    lineHeight: 18,
  },
  readOnlyNoticeBold: {
    fontWeight: '700',
  },
  notFoundCard: {
    backgroundColor: Colors.surface,
    borderWidth: 1,
    borderColor: Colors.border,
    borderRadius: 16,
    padding: 28,
    alignItems: 'center',
    gap: 12,
  },
  warningIconBox: {
    width: 56,
    height: 56,
    borderRadius: 28,
    backgroundColor: Colors.warningSoft,
    alignItems: 'center',
    justifyContent: 'center',
  },
  notFoundTitle: {
    fontSize: FontSizes.lg,
    fontWeight: '700',
    color: Colors.text,
    textAlign: 'center',
  },
  notFoundDescription: {
    fontSize: FontSizes.sm,
    color: Colors.textSecondary,
    textAlign: 'center',
    lineHeight: 20,
    maxWidth: 460,
  },
  primaryButton: {
    marginTop: 6,
    backgroundColor: Colors.primary,
    paddingHorizontal: 18,
    paddingVertical: 12,
    borderRadius: 10,
  },
  primaryButtonText: {
    fontSize: FontSizes.sm,
    fontWeight: '600',
    color: Colors.white,
  },
  pressed: {
    opacity: 0.75,
  },
});
