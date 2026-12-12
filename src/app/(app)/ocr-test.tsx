import { useState } from 'react';
import {
  View,
  Text,
  Button,
  Image,
  ScrollView,
  Platform,
} from 'react-native';
import * as ImagePicker from 'expo-image-picker';
import { Redirect } from 'expo-router';
import { isOCRAvailable } from '../../services/ocrAvailability';

export default function OCRTestScreen() {
  const [image, setImage] = useState('');
  const [result, setResult] = useState('');
  const [duration, setDuration] = useState(0);
  const [loading, setLoading] = useState(false);
  const [resolution, setResolution] = useState('');

  async function processImage(camera: boolean) {
    try {
      if (Platform.OS === 'web') {
        setResult('OCR testi mobil cihaz gerektirir.');
        return;
      }

      if (camera) {
        const permission =
          await ImagePicker.requestCameraPermissionsAsync();

        if (!permission.granted) {
          setResult('Kamera izni verilmedi.');
          return;
        }
      }

      const photo = camera
        ? await ImagePicker.launchCameraAsync({ quality: 1 })
        : await ImagePicker.launchImageLibraryAsync({ quality: 1 });

      if (photo.canceled) return;

      const uri = photo.assets[0].uri;

      setImage(uri);
      setResolution(
        `${photo.assets[0].width} x ${photo.assets[0].height}`
      );
      setResult('');
      setDuration(0);
      setLoading(true);

      const { extractTextFromImage, isSupported } =
        await import('expo-text-extractor');

      if (!isSupported) {
        setResult('OCR bu cihazda desteklenmiyor.');
        return;
      }

      const start = performance.now();
      const lines = await extractTextFromImage(uri);

      setDuration(Math.round(performance.now() - start));
      setResult(lines.join('\n') || 'Metin bulunamadı.');
    } catch (error) {
      setResult(String(error));
    } finally {
      setLoading(false);
    }
  }

  if (!isOCRAvailable()) {
    return <Redirect href="/medication-search" />;
  }

  return (
    <ScrollView contentContainerStyle={{ padding: 20, gap: 16 }}>
      <Text style={{ fontSize: 24, fontWeight: 'bold' }}>
        OCR Fizibilite Testi
      </Text>

      <Button
        title="Fotoğraf Çek"
        onPress={() => processImage(true)}
        disabled={loading}
      />

      <Button
        title="Galeriden Seç"
        onPress={() => processImage(false)}
        disabled={loading}
      />

      {image !== '' && (
        <Image
          source={{ uri: image }}
          style={{ width: '100%', height: 240 }}
          resizeMode="contain"
        />
      )}

      <Text>
        {loading ? 'Metin okunuyor...' : `İşlem süresi: ${duration} ms`}
      </Text>
      <Text>Görüntü çözünürlüğü: {resolution} px</Text>

      <Text style={{ fontWeight: 'bold' }}>OCR Sonucu</Text>

      <View style={{ padding: 12, backgroundColor: '#eeeeee' }}>
        <Text selectable>{result}</Text>
      </View>
    </ScrollView>
  );
}