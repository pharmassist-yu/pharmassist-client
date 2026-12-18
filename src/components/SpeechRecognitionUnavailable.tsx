import { ScrollView, StyleSheet, Text, View } from 'react-native';
import { ScreenHeader } from '@/components/ScreenHeader';
import { Colors } from '@/constants/colors';
import { FontSizes } from '@/constants/typography';

interface SpeechRecognitionUnavailableProps {
  title: string;
  backFallback: '/medication-search' | '/speech-poc';
}

export function SpeechRecognitionUnavailable({
  title,
  backFallback,
}: SpeechRecognitionUnavailableProps) {
  return (
    <ScrollView contentContainerStyle={styles.content}>
      <View style={styles.container}>
        <ScreenHeader title={title} showBack backFallback={backFallback} />
        <View style={styles.notice}>
          <Text style={styles.noticeText}>
            Bu ekran Expo Go&apos;da kullanılamaz. Konuşma tanıma için uygulamayı bir development
            build ile açın.
          </Text>
        </View>
      </View>
    </ScrollView>
  );
}

const styles = StyleSheet.create({
  content: {
    flexGrow: 1,
    padding: 20,
  },
  container: {
    width: '100%',
    maxWidth: 880,
    alignSelf: 'center',
    gap: 16,
  },
  notice: {
    borderRadius: 10,
    backgroundColor: Colors.warningSoft,
    padding: 14,
  },
  noticeText: {
    color: Colors.warning,
    fontSize: FontSizes.sm,
    lineHeight: 20,
  },
});
