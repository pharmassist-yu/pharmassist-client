import { Ionicons } from '@expo/vector-icons';
import { router } from 'expo-router';
import { Pressable, ScrollView, StyleSheet, Text, View } from 'react-native';
import { SafeAreaView } from 'react-native-safe-area-context';
import { Colors } from '@/constants/colors';
import { FontSizes } from '@/constants/typography';
import { useAuth } from '@/contexts/AuthContext';

export default function WelcomeScreen() {
  const { authFeedback, retryLogout } = useAuth();
  return (
    <SafeAreaView style={styles.safeArea}>
      <ScrollView contentContainerStyle={styles.scrollContent}>
        <View style={styles.container}>
          <View style={styles.brandBlock}>
            <Text style={styles.brand}>PharmAssist</Text>
            <Text style={styles.tagline}>İlaç Yönetimi ve Bilgilendirme</Text>
          </View>

          {authFeedback ? (
            <View style={styles.feedbackBlock}>
              <Text accessibilityRole="alert" style={styles.feedbackText}>
                {authFeedback}
              </Text>
              {authFeedback.includes('kapatılamadı') || authFeedback.includes('silinemedi') ? (
                <Pressable
                  accessibilityRole="button"
                  onPress={() => void retryLogout()}
                  style={({ pressed }) => [styles.retryButton, pressed && styles.pressed]}
                >
                  <Text style={styles.retryButtonText}>Çıkış işlemini tekrar dene</Text>
                </Pressable>
              ) : null}
            </View>
          ) : null}

          <View style={styles.welcomeCard}>
            <View style={styles.welcomeIconContainer}>
              <Ionicons name="medical-outline" size={24} color={Colors.primary} />
            </View>
            <Text style={styles.welcomeTitle}>Hoş Geldiniz</Text>
            <Text style={styles.welcomeDescription}>
              Sağlık profilinizi oluşturun, ilaç bilgilerini inceleyin ve onayladığınız ürünler için
              kayıtlı etken madde alerji kontrolü yapın.
            </Text>
            <View style={styles.welcomeActions}>
              <Pressable
                accessibilityRole="button"
                accessibilityLabel="Giriş Yap"
                onPress={() => router.push('/login')}
                style={({ pressed }) => [styles.primaryButton, pressed && styles.pressed]}
              >
                <Text style={styles.primaryButtonText}>Giriş Yap</Text>
              </Pressable>

              <Pressable
                accessibilityRole="button"
                accessibilityLabel="Kayıt Ol"
                onPress={() => router.push('/register')}
                style={({ pressed }) => [styles.secondaryButton, pressed && styles.pressed]}
              >
                <Text style={styles.secondaryButtonText}>Kayıt Ol</Text>
              </Pressable>
            </View>
          </View>

          <View style={styles.previewSection}>
            <View style={styles.divider} />
            <Pressable
              accessibilityRole="button"
              accessibilityLabel="Sağlık Profesyoneli Önizlemesi (Örnek Veri)"
              onPress={() => router.push('/professional-preview')}
              style={({ pressed }) => [styles.previewLinkCard, pressed && styles.pressed]}
            >
              <View style={styles.previewLinkTextBlock}>
                <Text style={styles.previewLinkTitle}>
                  Sağlık Profesyoneli Önizlemesi (Örnek Veri)
                </Text>
                <Text style={styles.previewLinkSubtitle}>
                  Salt okunur önizleme akışı • Gerçek hasta verisi içermez
                </Text>
              </View>
              <Ionicons name="arrow-forward" size={18} color={Colors.textSecondary} />
            </Pressable>
          </View>
        </View>
      </ScrollView>
    </SafeAreaView>
  );
}

const styles = StyleSheet.create({
  safeArea: {
    flex: 1,
    backgroundColor: Colors.background,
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
    gap: 24,
  },
  brandBlock: {
    alignItems: 'center',
    gap: 6,
  },
  feedbackBlock: {
    alignItems: 'center',
    gap: 8,
  },
  feedbackText: {
    color: Colors.danger,
    fontSize: FontSizes.sm,
    lineHeight: 20,
    textAlign: 'center',
  },
  retryButton: {
    minHeight: 44,
    justifyContent: 'center',
    paddingHorizontal: 16,
  },
  retryButtonText: {
    color: Colors.primary,
    fontSize: FontSizes.sm,
    fontWeight: '600',
  },
  brand: {
    fontSize: FontSizes.xxl,
    fontWeight: '700',
    color: Colors.primary,
  },
  tagline: {
    fontSize: FontSizes.sm,
    color: Colors.textSecondary,
  },
  welcomeCard: {
    backgroundColor: Colors.surface,
    borderRadius: 16,
    borderWidth: 1,
    borderColor: Colors.border,
    padding: 20,
    gap: 10,
  },
  welcomeIconContainer: {
    width: 44,
    height: 44,
    borderRadius: 12,
    backgroundColor: Colors.primarySoft,
    alignItems: 'center',
    justifyContent: 'center',
    marginBottom: 4,
  },
  welcomeTitle: {
    fontSize: FontSizes.lg,
    fontWeight: '600',
    color: Colors.text,
  },
  welcomeDescription: {
    fontSize: FontSizes.sm,
    color: Colors.textSecondary,
    lineHeight: 20,
  },
  welcomeActions: {
    marginTop: 8,
    gap: 10,
  },
  primaryButton: {
    backgroundColor: Colors.primary,
    paddingVertical: 14,
    borderRadius: 12,
    alignItems: 'center',
  },
  primaryButtonText: {
    fontSize: FontSizes.md,
    fontWeight: '600',
    color: Colors.white,
  },
  secondaryButton: {
    backgroundColor: Colors.surface,
    borderWidth: 1,
    borderColor: Colors.border,
    paddingVertical: 14,
    borderRadius: 12,
    alignItems: 'center',
  },
  secondaryButtonText: {
    fontSize: FontSizes.md,
    fontWeight: '600',
    color: Colors.primary,
  },
  previewSection: {
    gap: 14,
  },
  divider: {
    height: 1,
    backgroundColor: Colors.border,
  },
  previewLinkCard: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    gap: 12,
    backgroundColor: Colors.surface,
    borderWidth: 1,
    borderColor: Colors.border,
    borderRadius: 12,
    paddingHorizontal: 14,
    paddingVertical: 12,
  },
  previewLinkTextBlock: {
    flex: 1,
    gap: 2,
  },
  previewLinkTitle: {
    fontSize: FontSizes.sm,
    fontWeight: '600',
    color: Colors.textSecondary,
  },
  previewLinkSubtitle: {
    fontSize: FontSizes.xs,
    color: Colors.textMuted,
  },
  pressed: {
    opacity: 0.8,
  },
});
