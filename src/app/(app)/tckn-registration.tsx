import { useEffect, useRef, useState } from 'react';
import { Ionicons } from '@expo/vector-icons';
import { router } from 'expo-router';
import {
  ActivityIndicator,
  Keyboard,
  KeyboardAvoidingView,
  Platform,
  Pressable,
  ScrollView,
  StyleSheet,
  Text,
  TextInput,
  View,
  type ScrollViewInstance,
} from 'react-native';
import { SafeAreaView } from 'react-native-safe-area-context';
import { ScreenHeader } from '@/components/ScreenHeader';
import { Colors } from '@/constants/colors';
import { useAuth } from '@/contexts/AuthContext';
import { FontSizes } from '@/constants/typography';
import { ApiError, registerTckn } from '@/services/api';
import { validateTckn, type TcknValidationError } from '@/services/tcknRegistrationValidation';

function getValidationMessage(error: TcknValidationError): string {
  if (error === 'required') {
    return 'T.C. Kimlik Numarası alanı zorunludur.';
  }
  if (error === 'format') {
    return 'T.C. Kimlik Numarası 0 ile başlamayan 11 rakamdan oluşmalıdır.';
  }
  return 'T.C. Kimlik Numarasının kontrol basamakları geçersiz.';
}

function getErrorCode(error: ApiError): string | null {
  if (error.data && typeof error.data === 'object') {
    const code = (error.data as Record<string, unknown>).code;
    return typeof code === 'string' ? code : null;
  }
  return null;
}

export default function TcknRegistrationScreen() {
  const { updateTcknRegistered } = useAuth();
  const tcknRef = useRef('');
  const isTcknInputFocused = useRef(false);
  const scrollViewRef = useRef<ScrollViewInstance | null>(null);
  const submissionInProgress = useRef(false);
  const [inputKey, setInputKey] = useState(0);
  const [digitCount, setDigitCount] = useState(0);
  const [validationMessage, setValidationMessage] = useState<string | null>(null);
  const [feedback, setFeedback] = useState<string | null>(null);
  const [isSubmitting, setIsSubmitting] = useState(false);
  const [retryAfterSeconds, setRetryAfterSeconds] = useState(0);

  useEffect(
    () => () => {
      tcknRef.current = '';
    },
    [],
  );

  useEffect(() => {
    if (Platform.OS !== 'ios') {
      return;
    }

    const showSubscription = Keyboard.addListener('keyboardDidShow', () => {
      if (isTcknInputFocused.current) {
        requestAnimationFrame(() => scrollViewRef.current?.scrollToEnd({ animated: true }));
      }
    });
    const hideSubscription = Keyboard.addListener('keyboardDidHide', () => {
      requestAnimationFrame(() => scrollViewRef.current?.scrollTo({ x: 0, y: 0, animated: true }));
    });

    return () => {
      showSubscription.remove();
      hideSubscription.remove();
    };
  }, []);

  useEffect(() => {
    if (retryAfterSeconds === 0) {
      return;
    }
    const timer = setTimeout(
      () => setRetryAfterSeconds((remaining) => Math.max(remaining - 1, 0)),
      1000,
    );
    return () => clearTimeout(timer);
  }, [retryAfterSeconds]);

  const updateTckn = (value: string) => {
    tcknRef.current = value;
    setDigitCount(value.length);
    setValidationMessage(null);
    if (retryAfterSeconds === 0) {
      setFeedback(null);
    }
  };

  const handleSubmit = async () => {
    if (submissionInProgress.current || retryAfterSeconds > 0) {
      return;
    }

    const validationError = validateTckn(tcknRef.current);
    if (validationError) {
      setValidationMessage(getValidationMessage(validationError));
      setFeedback(null);
      return;
    }

    submissionInProgress.current = true;
    setIsSubmitting(true);
    setValidationMessage(null);
    setFeedback(null);

    try {
      const result = await registerTckn(tcknRef.current);
      if (!result.success) {
        setFeedback(
          'Bu T.C. Kimlik Numarası ile kayıt tamamlanamadı. Güvenlik nedeniyle kayıt ayrıntıları paylaşılmaz. Bilgilerinizi kontrol edip tekrar deneyin.',
        );
        return;
      }

      tcknRef.current = '';
      setInputKey((key) => key + 1);
      setDigitCount(0);
      updateTcknRegistered(true);
      router.replace('/health-profile');
    } catch (error) {
      if (error instanceof ApiError && error.status === 429) {
        const retryAfter = error.retryAfterSeconds ?? 900;
        setRetryAfterSeconds(retryAfter);
        setFeedback('Çok fazla deneme yapıldı. Lütfen bekleyip yeniden deneyin.');
      } else if (error instanceof ApiError && getErrorCode(error) === 'INVALID_TCKN') {
        setValidationMessage('T.C. Kimlik Numarası doğrulanamadı. Bilgilerinizi kontrol edin.');
      } else if (error instanceof ApiError && error.status === 401) {
        setFeedback('Oturumunuz doğrulanamadı. Lütfen yeniden giriş yapın.');
      } else if (
        error instanceof ApiError &&
        (error.code === 'NETWORK_ERROR' || error.code === 'TIMEOUT')
      ) {
        setFeedback('Bağlantı kurulamadı. İnternet bağlantınızı kontrol edip yeniden deneyin.');
      } else if (error instanceof ApiError && error.status !== undefined && error.status >= 500) {
        setFeedback('Sunucu şu anda kullanılamıyor. Lütfen biraz sonra yeniden deneyin.');
      } else {
        setFeedback('Kayıt şu anda tamamlanamadı. Lütfen tekrar deneyin.');
      }
    } finally {
      submissionInProgress.current = false;
      setIsSubmitting(false);
    }
  };

  return (
    <SafeAreaView style={styles.safeArea}>
      <KeyboardAvoidingView
        behavior={Platform.OS === 'android' ? 'height' : undefined}
        style={styles.keyboardAvoidingView}
      >
        <ScrollView
          automaticallyAdjustKeyboardInsets={Platform.OS === 'ios'}
          contentContainerStyle={styles.scrollContent}
          keyboardShouldPersistTaps="handled"
          ref={scrollViewRef}
        >
          <View style={styles.container}>
            <Text style={styles.brand}>PharmAssist</Text>
            <ScreenHeader
              title="T.C. Kimlik Numarası Kaydı"
              subtitle="Sağlık profilinize erişebilmek için kimlik numarası kaydınızı tamamlayın."
            />

            <View style={styles.privacyNotice}>
              <Ionicons name="lock-closed-outline" size={20} color={Colors.primary} />
              <Text style={styles.privacyText}>
                Numaranız yalnızca güvenli kayıt isteği için kullanılır; cihazınıza kaydedilmez.
              </Text>
            </View>

            <View style={styles.form}>
              <View style={styles.fieldGroup}>
                <View style={styles.labelRow}>
                  <Text style={styles.label}>T.C. Kimlik Numarası</Text>
                  <Text style={styles.counter}>{digitCount}/11</Text>
                </View>
                <TextInput
                  key={inputKey}
                  accessibilityLabel="T.C. Kimlik Numarası"
                  accessibilityHint="0 ile başlamayan 11 rakam girin."
                  autoCapitalize="none"
                  autoComplete="off"
                  autoCorrect={false}
                  importantForAutofill="no"
                  keyboardType="number-pad"
                  maxLength={11}
                  onChangeText={updateTckn}
                  onFocus={() => {
                    isTcknInputFocused.current = true;
                  }}
                  onBlur={() => {
                    isTcknInputFocused.current = false;
                  }}
                  onSubmitEditing={() => void handleSubmit()}
                  placeholder="11 haneli numaranız"
                  placeholderTextColor={Colors.textSecondary}
                  returnKeyType="done"
                  style={[styles.input, validationMessage && styles.inputError]}
                  textContentType="none"
                />
                {validationMessage ? (
                  <Text accessibilityRole="alert" style={styles.fieldError}>
                    {validationMessage}
                  </Text>
                ) : null}
              </View>

              {feedback ? (
                <Text accessibilityRole="alert" style={styles.feedback}>
                  {retryAfterSeconds > 0
                    ? `${feedback} ${retryAfterSeconds} saniye sonra yeniden deneyebilirsiniz.`
                    : feedback}
                </Text>
              ) : null}

              <Pressable
                accessibilityRole="button"
                accessibilityLabel="Kaydet ve devam et"
                accessibilityState={{
                  disabled: isSubmitting || retryAfterSeconds > 0,
                  busy: isSubmitting,
                }}
                disabled={isSubmitting || retryAfterSeconds > 0}
                onPress={() => void handleSubmit()}
                style={({ pressed }) => [
                  styles.primaryButton,
                  pressed && !isSubmitting && styles.pressed,
                  (isSubmitting || retryAfterSeconds > 0) && styles.disabledButton,
                ]}
              >
                {isSubmitting ? (
                  <ActivityIndicator color={Colors.white} />
                ) : (
                  <Text style={styles.primaryButtonText}>Kaydet ve devam et</Text>
                )}
              </Pressable>
            </View>
          </View>
        </ScrollView>
      </KeyboardAvoidingView>
    </SafeAreaView>
  );
}

const styles = StyleSheet.create({
  safeArea: {
    flex: 1,
    backgroundColor: Colors.background,
  },
  keyboardAvoidingView: {
    flex: 1,
  },
  scrollContent: {
    flexGrow: 1,
    justifyContent: 'center',
    padding: 20,
  },
  container: {
    width: '100%',
    maxWidth: 480,
    alignSelf: 'center',
    gap: 20,
  },
  brand: {
    color: Colors.primary,
    fontSize: FontSizes.xl,
    fontWeight: '700',
    textAlign: 'center',
  },
  privacyNotice: {
    flexDirection: 'row',
    alignItems: 'flex-start',
    gap: 10,
    padding: 14,
    borderRadius: 10,
    borderWidth: 1,
    borderColor: Colors.border,
    backgroundColor: Colors.surface,
  },
  privacyText: {
    flex: 1,
    color: Colors.textSecondary,
    fontSize: FontSizes.sm,
    lineHeight: 20,
  },
  form: {
    gap: 16,
  },
  fieldGroup: {
    gap: 6,
  },
  labelRow: {
    flexDirection: 'row',
    justifyContent: 'space-between',
    alignItems: 'center',
  },
  label: {
    color: Colors.text,
    fontSize: FontSizes.sm,
    fontWeight: '600',
  },
  counter: {
    color: Colors.textSecondary,
    fontSize: FontSizes.xs,
  },
  input: {
    minHeight: 48,
    borderWidth: 1,
    borderColor: Colors.border,
    borderRadius: 10,
    backgroundColor: Colors.surface,
    color: Colors.text,
    fontSize: FontSizes.md,
    paddingHorizontal: 14,
    paddingVertical: 12,
  },
  inputError: {
    borderColor: Colors.danger,
  },
  fieldError: {
    color: Colors.danger,
    fontSize: FontSizes.sm,
  },
  feedback: {
    borderRadius: 10,
    backgroundColor: Colors.dangerSoft,
    color: Colors.danger,
    fontSize: FontSizes.sm,
    lineHeight: 20,
    padding: 12,
  },
  primaryButton: {
    minHeight: 48,
    alignItems: 'center',
    justifyContent: 'center',
    borderRadius: 10,
    backgroundColor: Colors.primary,
    paddingHorizontal: 16,
  },
  primaryButtonText: {
    color: Colors.white,
    fontSize: FontSizes.md,
    fontWeight: '600',
  },
  disabledButton: {
    opacity: 0.6,
  },
  pressed: {
    opacity: 0.8,
  },
});
