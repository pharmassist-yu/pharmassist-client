import { Ionicons } from '@expo/vector-icons';
import { StyleSheet, Text, View } from 'react-native';
import { Colors } from '@/constants/colors';
import { FontSizes } from '@/constants/typography';

export function ProfessionalPreviewBanner() {
  return (
    <View style={styles.banner} accessibilityRole="summary">
      <View style={styles.inner}>
        <Ionicons name="warning-outline" size={18} color={Colors.warning} />
        <Text style={styles.text}>
          <Text style={styles.bold}>ÖNİZLEME MODU</Text> • Örnek hasta verisi • Salt okunur (canlı
          personel hesabı ve gerçek hasta verisi içermez)
        </Text>
      </View>
    </View>
  );
}

const styles = StyleSheet.create({
  banner: {
    backgroundColor: Colors.warningSoft,
    borderBottomWidth: 1,
    borderBottomColor: Colors.border,
    paddingHorizontal: 16,
    paddingVertical: 10,
  },
  inner: {
    width: '100%',
    maxWidth: 960,
    alignSelf: 'center',
    flexDirection: 'row',
    alignItems: 'center',
    gap: 8,
  },
  text: {
    flex: 1,
    fontSize: FontSizes.xs,
    color: Colors.text,
    lineHeight: 18,
  },
  bold: {
    fontWeight: '700',
    color: Colors.warning,
  },
});
