import { type Href, router } from 'expo-router';
import { Pressable, ScrollView, StyleSheet, Text, View } from 'react-native';
import { PlaceholderCard } from '@/components/PlaceholderCard';
import { Colors } from '@/constants/colors';
import { ScreenHeader } from '@/components/ScreenHeader';

export default function MedicationSearchScreen() {
  return (
    <ScrollView contentContainerStyle={styles.scrollContent}>
      <View style={styles.container}>
        <ScreenHeader
          title="İlaç Arama"
          subtitle="İlaç adı veya etken maddeye göre arama bu ekranda yapılacaktır."
          showBack
          backFallback="/home"
          hideBackOnDesktop
        />

        <PlaceholderCard
          icon="search-outline"
          title="İlaç Arama Yer Tutucu"
          description="Arama çubuğu, prospektüs özetleri ve muadil ilaç listesi iş mantığı eklendiğinde burada görüntülenecektir."
        />

        {__DEV__ ? (
          // P-19a spike: developer-only entry to the speech recognition proof of concept.
          <Pressable style={styles.devLink} onPress={() => router.push('/speech-poc' as Href)}>
            <Text style={styles.devLinkText}>[DEV] Sesli arama denemesi (P-19a)</Text>
          </Pressable>
        ) : null}
      </View>
    </ScrollView>
  );
}

const styles = StyleSheet.create({
  scrollContent: {
    padding: 20,
    paddingBottom: 32,
  },
  devLink: {
    marginTop: 16,
    padding: 12,
    borderRadius: 8,
    borderWidth: 1,
    borderStyle: 'dashed',
    borderColor: Colors.textMuted,
    alignItems: 'center',
  },
  devLinkText: { color: Colors.textSecondary },
  container: {
    width: '100%',
    maxWidth: 880,
    alignSelf: 'center',
  },
});
