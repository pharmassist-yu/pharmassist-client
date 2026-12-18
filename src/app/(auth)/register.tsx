import { router } from 'expo-router';
import { useState } from 'react';
import { Ionicons } from '@expo/vector-icons';
import {
  ActivityIndicator,
  KeyboardAvoidingView,
  Pressable,
  Platform,
  ScrollView,
  StyleSheet,
  Text,
  TextInput,
  View,
} from 'react-native';
import { SafeAreaView } from 'react-native-safe-area-context';
import { ScreenHeader } from '@/components/ScreenHeader';
import { Colors } from '@/constants/colors';
import { FontSizes } from '@/constants/typography';
import { ApiError, register } from '@/services/api';
import {
  MIN_PASSWORD_LENGTH,
  type RegistrationFieldErrors,
  type RegistrationFormValues,
  validateRegistration,
} from '@/services/registrationValidation';

const EMPTY_FORM: RegistrationFormValues = {
  fullName: '',
  email: '',
  password: '',
  passwordConfirmation: '',
};

export default function RegisterScreen() {
  const [values, setValues] = useState(EMPTY_FORM);
  const [errors, setErrors] = useState<RegistrationFieldErrors>({});
  const [hasSubmitted, setHasSubmitted] = useState(false);
  const [isSubmitting, setIsSubmitting] = useState(false);
  const [isPasswordVisible, setIsPasswordVisible] = useState(false);
  const [isPasswordConfirmationVisible, setIsPasswordConfirmationVisible] = useState(false);
  const [feedback, setFeedback] = useState<{ message: string; success: boolean } | null>(null);

  const updateField = (field: keyof RegistrationFormValues, value: string) => {
    const updatedValues = { ...values, [field]: value };
    setValues(updatedValues);
    setFeedback(null);
    if (hasSubmitted) {
      setErrors(validateRegistration(updatedValues));
    }
  };

  const handleSubmit = async () => {
    if (isSubmitting) return;
    setHasSubmitted(true);
    setFeedback(null);

    const validationErrors = validateRegistration(values);
    setErrors(validationErrors);
    if (Object.keys(validationErrors).length > 0) {
      return;
    }

    setIsSubmitting(true);
    try {
      const result = await register({
        fullName: values.fullName.trim(),
        email: values.email.trim().toLowerCase(),
        password: values.password,
      });

      if (result.success) {
        setFeedback({ message: 'Hesabınız başarıyla oluşturuldu.', success: true });
        setValues((currentValues) => ({
          ...currentValues,
          password: '',
          passwordConfirmation: '',
        }));
        setIsPasswordVisible(false);
        setIsPasswordConfirmationVisible(false);
      } else {
        setFeedback({
          message: 'Bu e-posta adresi zaten kayıtlı veya kayıt tamamlanamadı.',
          success: false,
        });
      }
    } catch (error) {
      if (error instanceof ApiError) {
        const message =
          error.status === 429
            ? 'Çok fazla kayıt denemesi yapıldı. Lütfen daha sonra tekrar deneyin.'
            : error.status === 503
              ? 'Kimlik doğrulama hizmeti şu anda kullanılamıyor.'
              : error.code === 'NETWORK_ERROR' || error.code === 'TIMEOUT'
                ? error.userMessage
                : 'Kayıt sırasında beklenmeyen bir hata oluştu. Lütfen tekrar deneyin.';
        setFeedback({ message, success: false });
      } else {
        setFeedback({
          message: 'Kayıt sırasında beklenmeyen bir hata oluştu. Lütfen tekrar deneyin.',
          success: false,
        });
      }
    } finally {
      setIsSubmitting(false);
    }
  };

  const renderFieldError = (error?: string) =>
    error ? (
      <Text accessibilityRole="alert" style={styles.fieldError}>
        {error}
      </Text>
    ) : null;

  return (
    <SafeAreaView style={styles.safeArea}>
      <KeyboardAvoidingView
        behavior={
          Platform.OS === 'ios' ? 'padding' : Platform.OS === 'android' ? 'height' : undefined
        }
        style={styles.keyboardAvoidingView}
      >
        <ScrollView
          contentContainerStyle={styles.scrollContent}
          keyboardShouldPersistTaps="handled"
        >
          <View style={styles.container}>
            <Text style={styles.brand}>PharmAssist</Text>

            <ScreenHeader
              title="Kayıt Ol"
              subtitle="Yeni bir PharmAssist hesabı oluşturun."
              showBack
              backFallback="/welcome"
            />

            <View style={styles.form}>
              <View style={styles.fieldGroup}>
                <Text style={styles.label}>Ad Soyad</Text>
                <TextInput
                  accessibilityLabel="Ad Soyad"
                  accessibilityHint="Adınızı ve soyadınızı girin."
                  autoComplete="name"
                  autoCapitalize="words"
                  onChangeText={(value) => updateField('fullName', value)}
                  placeholder="Adınız Soyadınız"
                  placeholderTextColor={Colors.textSecondary}
                  returnKeyType="next"
                  style={[styles.input, errors.fullName && styles.inputError]}
                  value={values.fullName}
                />
                {renderFieldError(errors.fullName)}
              </View>

              <View style={styles.fieldGroup}>
                <Text style={styles.label}>E-posta</Text>
                <TextInput
                  accessibilityLabel="E-posta"
                  accessibilityHint="E-posta adresinizi girin."
                  autoComplete="email"
                  autoCapitalize="none"
                  keyboardType="email-address"
                  onChangeText={(value) => updateField('email', value)}
                  placeholder="ornek@eposta.com"
                  placeholderTextColor={Colors.textSecondary}
                  returnKeyType="next"
                  style={[styles.input, errors.email && styles.inputError]}
                  value={values.email}
                />
                {renderFieldError(errors.email)}
              </View>

              <View style={styles.fieldGroup}>
                <Text style={styles.label}>Şifre</Text>
                <View style={[styles.passwordInputRow, errors.password && styles.inputError]}>
                  <TextInput
                    accessibilityLabel="Şifre"
                    accessibilityHint={`En az ${MIN_PASSWORD_LENGTH} karakter uzunluğunda bir şifre girin.`}
                    autoComplete="new-password"
                    onChangeText={(value) => updateField('password', value)}
                    placeholder="Şifreniz"
                    placeholderTextColor={Colors.textSecondary}
                    secureTextEntry={!isPasswordVisible}
                    style={styles.passwordInput}
                    value={values.password}
                  />
                  <Pressable
                    accessibilityRole="button"
                    accessibilityLabel={isPasswordVisible ? 'Şifreyi gizle' : 'Şifreyi göster'}
                    accessibilityState={{ selected: isPasswordVisible }}
                    onPress={() => setIsPasswordVisible((visible) => !visible)}
                    style={({ pressed }) => [
                      styles.passwordVisibilityButton,
                      pressed && styles.pressed,
                    ]}
                  >
                    <Ionicons
                      name={isPasswordVisible ? 'eye-off-outline' : 'eye-outline'}
                      size={22}
                      color={Colors.textSecondary}
                    />
                  </Pressable>
                </View>
                {renderFieldError(errors.password)}
              </View>

              <View style={styles.fieldGroup}>
                <Text style={styles.label}>Şifre Tekrarı</Text>
                <View
                  style={[
                    styles.passwordInputRow,
                    errors.passwordConfirmation && styles.inputError,
                  ]}
                >
                  <TextInput
                    accessibilityLabel="Şifre Tekrarı"
                    accessibilityHint="Şifrenizi tekrar girin."
                    autoComplete="new-password"
                    onChangeText={(value) => updateField('passwordConfirmation', value)}
                    placeholder="Şifrenizi tekrar girin"
                    placeholderTextColor={Colors.textSecondary}
                    secureTextEntry={!isPasswordConfirmationVisible}
                    style={styles.passwordInput}
                    value={values.passwordConfirmation}
                  />
                  <Pressable
                    accessibilityRole="button"
                    accessibilityLabel={
                      isPasswordConfirmationVisible
                        ? 'Şifre tekrarını gizle'
                        : 'Şifre tekrarını göster'
                    }
                    accessibilityState={{ selected: isPasswordConfirmationVisible }}
                    onPress={() => setIsPasswordConfirmationVisible((visible) => !visible)}
                    style={({ pressed }) => [
                      styles.passwordVisibilityButton,
                      pressed && styles.pressed,
                    ]}
                  >
                    <Ionicons
                      name={isPasswordConfirmationVisible ? 'eye-off-outline' : 'eye-outline'}
                      size={22}
                      color={Colors.textSecondary}
                    />
                  </Pressable>
                </View>
                {renderFieldError(errors.passwordConfirmation)}
              </View>

              {feedback ? (
                <Text
                  accessibilityRole="alert"
                  style={[
                    styles.feedback,
                    feedback.success ? styles.successFeedback : styles.errorFeedback,
                  ]}
                >
                  {feedback.message}
                </Text>
              ) : null}

              <Pressable
                accessibilityRole="button"
                accessibilityLabel="Kayıt Ol"
                accessibilityState={{ disabled: isSubmitting, busy: isSubmitting }}
                disabled={isSubmitting}
                onPress={handleSubmit}
                style={({ pressed }) => [
                  styles.primaryButton,
                  pressed && !isSubmitting && styles.pressed,
                  isSubmitting && styles.disabledButton,
                ]}
              >
                {isSubmitting ? (
                  <ActivityIndicator color={Colors.white} />
                ) : (
                  <Text style={styles.primaryButtonText}>Kayıt Ol</Text>
                )}
              </Pressable>

              <Pressable
                accessibilityRole="button"
                accessibilityLabel="Giriş Yap ekranına git"
                onPress={() => router.replace('/login')}
                style={({ pressed }) => [styles.linkButton, pressed && styles.pressed]}
              >
                <Text style={styles.linkText}>Zaten hesabınız var mı? Giriş Yap</Text>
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
    maxWidth: 440,
    alignSelf: 'center',
  },
  brand: {
    fontSize: FontSizes.xl,
    fontWeight: '700',
    color: Colors.primary,
    textAlign: 'center',
    marginBottom: 20,
  },
  form: {
    gap: 16,
  },
  fieldGroup: {
    gap: 6,
  },
  label: {
    color: Colors.text,
    fontSize: FontSizes.sm,
    fontWeight: '600',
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
  passwordInputRow: {
    minHeight: 48,
    flexDirection: 'row',
    alignItems: 'center',
    borderWidth: 1,
    borderColor: Colors.border,
    borderRadius: 10,
    backgroundColor: Colors.surface,
  },
  passwordInput: {
    flex: 1,
    minHeight: 48,
    color: Colors.text,
    fontSize: FontSizes.md,
    paddingLeft: 14,
    paddingRight: 0,
    paddingVertical: 12,
  },
  passwordVisibilityButton: {
    minWidth: 48,
    minHeight: 48,
    alignItems: 'center',
    justifyContent: 'center',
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
    fontSize: FontSizes.sm,
    lineHeight: 20,
    padding: 12,
  },
  successFeedback: {
    backgroundColor: Colors.successSoft,
    color: Colors.success,
  },
  errorFeedback: {
    backgroundColor: Colors.dangerSoft,
    color: Colors.danger,
  },
  primaryButton: {
    backgroundColor: Colors.primary,
    minHeight: 48,
    paddingHorizontal: 16,
    borderRadius: 10,
    alignItems: 'center',
    justifyContent: 'center',
  },
  primaryButtonText: {
    fontSize: FontSizes.md,
    fontWeight: '600',
    color: Colors.white,
  },
  linkButton: {
    minHeight: 48,
    paddingHorizontal: 8,
    alignItems: 'center',
    justifyContent: 'center',
  },
  linkText: {
    fontSize: FontSizes.sm,
    fontWeight: '600',
    color: Colors.primary,
  },
  pressed: {
    opacity: 0.8,
  },
  disabledButton: {
    opacity: 0.7,
  },
});
