import { useEffect, useState } from 'react';
import { Ionicons } from '@expo/vector-icons';
import { router } from 'expo-router';
import { BackHandler, Pressable, ScrollView, StyleSheet, Text, View } from 'react-native';
import { ScreenHeader } from '@/components/ScreenHeader';
import { Colors } from '@/constants/colors';
import { FontSizes } from '@/constants/typography';
import { adjustReminderTime } from '@/services/reminderPreview';

type PreviewStep = 'daily' | 'schedule';

const INITIAL_REMINDER_TIME = '09:00';

export default function RemindersScreen() {
  const [step, setStep] = useState<PreviewStep>('daily');
  const [selectedTime, setSelectedTime] = useState(INITIAL_REMINDER_TIME);
  const [simulatedTime, setSimulatedTime] = useState<string | null>(null);

  const handleBack = () => {
    if (step === 'schedule') {
      setStep('daily');
      return;
    }

    if (router.canGoBack()) {
      router.back();
    } else {
      router.replace('/home');
    }
  };

  useEffect(() => {
    if (step !== 'schedule') {
      return;
    }

    const subscription = BackHandler.addEventListener('hardwareBackPress', () => {
      setStep('daily');
      return true;
    });

    return () => subscription.remove();
  }, [step]);

  const openScheduleForm = () => {
    setSelectedTime(INITIAL_REMINDER_TIME);
    setStep('schedule');
  };

  const confirmSchedule = () => {
    setSimulatedTime(selectedTime);
    setStep('daily');
  };

  return (
    <ScrollView contentContainerStyle={styles.scrollContent}>
      <View style={styles.container}>
        <ScreenHeader
          title={step === 'daily' ? 'Günlük Hatırlatıcılar' : 'Hatırlatıcı Saati'}
          subtitle={
            step === 'daily'
              ? 'Örnek ilaç için geçici bir hatırlatma akışını deneyin.'
              : 'Örnek İlaç için bir saat seçin ve simülasyonu onaylayın.'
          }
          showBack
          backFallback="/home"
          onBack={handleBack}
        />

        <View style={styles.prototypeBanner}>
          <Ionicons name="information-circle-outline" size={22} color={Colors.warning} />
          <View style={styles.prototypeTextGroup}>
            <Text style={styles.prototypeTitle}>Prototip önizlemesi</Text>
            <Text style={styles.prototypeText}>
              Bu ekran bir prototiptir. Gerçek hatırlatma oluşturulmaz ve bildirim gönderilmez.
            </Text>
          </View>
        </View>

        <View style={styles.medicationCard}>
          <View style={styles.medicationIcon}>
            <Ionicons name="medkit-outline" size={22} color={Colors.primary} />
          </View>
          <View style={styles.medicationDetails}>
            <Text style={styles.medicationName}>Örnek İlaç</Text>
            <Text style={styles.medicationCaption}>Sentetik örnek ilaç</Text>
          </View>
          <View style={styles.sampleBadge}>
            <Text style={styles.sampleBadgeText}>ÖRNEK</Text>
          </View>
        </View>

        {step === 'schedule' ? (
          <View style={styles.card}>
            <Text style={styles.sectionTitle}>Hatırlatma saati</Text>
            <Text style={styles.sectionDescription}>
              Saati saat ve dakika kontrolleriyle ayarlayın.
            </Text>

            <View style={styles.timePicker}>
              <TimeAdjuster
                label="Saat"
                value={selectedTime.slice(0, 2)}
                decreaseLabel="Saati bir saat geri al"
                increaseLabel="Saati bir saat ileri al"
                onDecrease={() => setSelectedTime((time) => adjustReminderTime(time, 'hour', -1))}
                onIncrease={() => setSelectedTime((time) => adjustReminderTime(time, 'hour', 1))}
              />
              <Text style={styles.timeSeparator}>:</Text>
              <TimeAdjuster
                label="Dakika"
                value={selectedTime.slice(3)}
                decreaseLabel="Dakikayı beş dakika geri al"
                increaseLabel="Dakikayı beş dakika ileri al"
                onDecrease={() => setSelectedTime((time) => adjustReminderTime(time, 'minute', -1))}
                onIncrease={() => setSelectedTime((time) => adjustReminderTime(time, 'minute', 1))}
              />
            </View>

            <Pressable
              accessibilityRole="button"
              onPress={confirmSchedule}
              style={({ pressed }) => [styles.primaryButton, pressed && styles.pressed]}
            >
              <Text style={styles.primaryButtonText}>Hatırlatıcıyı Onayla</Text>
            </Pressable>
            <Pressable
              accessibilityRole="button"
              onPress={() => setStep('daily')}
              style={({ pressed }) => [styles.cancelButton, pressed && styles.pressed]}
            >
              <Text style={styles.cancelButtonText}>Vazgeç</Text>
            </Pressable>
          </View>
        ) : (
          <>
            <View style={styles.card}>
              <View style={styles.listHeading}>
                <View>
                  <Text style={styles.sectionTitle}>Bugün</Text>
                  <Text style={styles.sectionDescription}>Günlük örnek ilaç listesi</Text>
                </View>
                <Ionicons name="calendar-outline" size={22} color={Colors.primary} />
              </View>

              {simulatedTime ? (
                <View style={styles.reminderRow}>
                  <View style={styles.clockIcon}>
                    <Ionicons name="time-outline" size={20} color={Colors.primary} />
                  </View>
                  <View style={styles.reminderDetails}>
                    <Text style={styles.reminderTime}>{simulatedTime}</Text>
                    <Text style={styles.reminderLabel}>
                      Örnek İlaç · Simüle edilmiş hatırlatıcı
                    </Text>
                  </View>
                  <Ionicons name="checkmark-circle" size={22} color={Colors.success} />
                </View>
              ) : (
                <Text style={styles.emptyState}>Henüz simüle edilmiş hatırlatıcı yok.</Text>
              )}
            </View>

            <Pressable
              accessibilityRole="button"
              onPress={openScheduleForm}
              style={({ pressed }) => [styles.primaryButton, pressed && styles.pressed]}
            >
              <Ionicons name="add" size={20} color={Colors.white} />
              <Text style={styles.primaryButtonText}>Hatırlatma saati seç</Text>
            </Pressable>
          </>
        )}
      </View>
    </ScrollView>
  );
}

function TimeAdjuster({
  label,
  value,
  decreaseLabel,
  increaseLabel,
  onDecrease,
  onIncrease,
}: {
  label: string;
  value: string;
  decreaseLabel: string;
  increaseLabel: string;
  onDecrease: () => void;
  onIncrease: () => void;
}) {
  return (
    <View style={styles.timeUnit}>
      <Text style={styles.timeUnitLabel}>{label}</Text>
      <Pressable
        accessibilityRole="button"
        accessibilityLabel={increaseLabel}
        onPress={onIncrease}
        style={({ pressed }) => [styles.adjustButton, pressed && styles.pressed]}
      >
        <Ionicons name="chevron-up" size={20} color={Colors.primary} />
      </Pressable>
      <Text style={styles.timeValue}>{value}</Text>
      <Pressable
        accessibilityRole="button"
        accessibilityLabel={decreaseLabel}
        onPress={onDecrease}
        style={({ pressed }) => [styles.adjustButton, pressed && styles.pressed]}
      >
        <Ionicons name="chevron-down" size={20} color={Colors.primary} />
      </Pressable>
    </View>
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
  prototypeBanner: {
    flexDirection: 'row',
    alignItems: 'flex-start',
    gap: 10,
    padding: 14,
    backgroundColor: Colors.warningSoft,
    borderRadius: 12,
    borderWidth: 1,
    borderColor: '#FCD34D',
  },
  prototypeTextGroup: {
    flex: 1,
    gap: 3,
  },
  prototypeTitle: {
    fontSize: FontSizes.sm,
    fontWeight: '700',
    color: Colors.text,
  },
  prototypeText: {
    fontSize: FontSizes.sm,
    color: Colors.textSecondary,
    lineHeight: 20,
  },
  medicationCard: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 12,
    padding: 16,
    backgroundColor: Colors.surface,
    borderWidth: 1,
    borderColor: Colors.border,
    borderRadius: 16,
  },
  medicationIcon: {
    width: 44,
    height: 44,
    alignItems: 'center',
    justifyContent: 'center',
    borderRadius: 12,
    backgroundColor: Colors.primarySoft,
  },
  medicationDetails: {
    flex: 1,
    gap: 3,
  },
  medicationName: {
    fontSize: FontSizes.md,
    fontWeight: '600',
    color: Colors.text,
  },
  medicationCaption: {
    fontSize: FontSizes.xs,
    color: Colors.textSecondary,
  },
  sampleBadge: {
    paddingHorizontal: 10,
    paddingVertical: 5,
    borderRadius: 999,
    backgroundColor: Colors.primarySoft,
  },
  sampleBadgeText: {
    fontSize: FontSizes.xs,
    fontWeight: '700',
    color: Colors.primary,
  },
  card: {
    gap: 14,
    padding: 18,
    backgroundColor: Colors.surface,
    borderWidth: 1,
    borderColor: Colors.border,
    borderRadius: 16,
  },
  listHeading: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
  },
  sectionTitle: {
    fontSize: FontSizes.md,
    fontWeight: '600',
    color: Colors.text,
  },
  sectionDescription: {
    marginTop: 3,
    fontSize: FontSizes.sm,
    color: Colors.textSecondary,
    lineHeight: 20,
  },
  reminderRow: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 12,
    borderTopWidth: 1,
    borderTopColor: Colors.border,
    paddingTop: 14,
  },
  clockIcon: {
    width: 40,
    height: 40,
    alignItems: 'center',
    justifyContent: 'center',
    borderRadius: 12,
    backgroundColor: Colors.primarySoft,
  },
  reminderDetails: {
    flex: 1,
    gap: 3,
  },
  reminderTime: {
    fontSize: FontSizes.md,
    fontWeight: '700',
    color: Colors.text,
  },
  reminderLabel: {
    fontSize: FontSizes.xs,
    color: Colors.textSecondary,
  },
  emptyState: {
    paddingVertical: 12,
    fontSize: FontSizes.sm,
    color: Colors.textSecondary,
  },
  timePicker: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'center',
    gap: 14,
    paddingVertical: 8,
  },
  timeUnit: {
    alignItems: 'center',
    gap: 4,
  },
  timeUnitLabel: {
    marginBottom: 4,
    fontSize: FontSizes.xs,
    fontWeight: '600',
    color: Colors.textSecondary,
  },
  adjustButton: {
    width: 48,
    height: 42,
    alignItems: 'center',
    justifyContent: 'center',
    borderRadius: 10,
    backgroundColor: Colors.primarySoft,
  },
  timeValue: {
    minWidth: 64,
    textAlign: 'center',
    fontSize: 32,
    fontWeight: '700',
    color: Colors.text,
    fontVariant: ['tabular-nums'],
  },
  timeSeparator: {
    marginTop: 24,
    fontSize: 30,
    fontWeight: '700',
    color: Colors.text,
  },
  primaryButton: {
    minHeight: 50,
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'center',
    gap: 8,
    paddingHorizontal: 16,
    borderRadius: 12,
    backgroundColor: Colors.primary,
  },
  primaryButtonText: {
    fontSize: FontSizes.sm,
    fontWeight: '600',
    color: Colors.white,
  },
  cancelButton: {
    minHeight: 44,
    alignItems: 'center',
    justifyContent: 'center',
    borderRadius: 10,
    backgroundColor: Colors.surface,
  },
  cancelButtonText: {
    fontSize: FontSizes.sm,
    fontWeight: '600',
    color: Colors.textSecondary,
  },
  pressed: {
    opacity: 0.75,
  },
});
