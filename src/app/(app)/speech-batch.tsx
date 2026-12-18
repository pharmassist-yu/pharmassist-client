// Spike P-19a (SCRUM-122): developer-only batch test. Transcribes recorded or synthetic WAV clips with the
// phone's own recognizer (file input, no microphone) and produces a results CSV for spike/speech-eval/score.mjs.
// Needs a development build, Android 13+ or iOS, and 16 kHz mono 16-bit PCM WAV clips.
import { useRef, useState } from 'react';
import { Redirect } from 'expo-router';
import * as DocumentPicker from 'expo-document-picker';
import type { ExpoSpeechRecognitionOptions } from 'expo-speech-recognition';
import {
  Platform,
  Pressable,
  ScrollView,
  Share,
  StyleSheet,
  Text,
  TextInput,
  View,
} from 'react-native';
import { ScreenHeader } from '@/components/ScreenHeader';
import { Colors } from '@/constants/colors';
import { CONTEXTUAL_STRINGS } from '@/constants/speechVocabulary';
import { FontSizes } from '@/constants/typography';
import { isSpeechRecognitionAvailable } from '@/services/speechRecognitionAvailability';
import { SpeechRecognitionUnavailable } from '@/components/SpeechRecognitionUnavailable';

const LOCALE = 'tr-TR';
const TIMEOUT_MS = 30000;
const sleep = (ms: number) => new Promise((resolve) => setTimeout(resolve, ms));
const csvCell = (value: string) =>
  /[",\n]/.test(value) ? `"${value.replace(/"/g, '""')}"` : value;

type FileResult = { text: string; ms: number; note: string };

async function transcribeFile(
  uri: string,
  useHints: boolean,
  onDevice: boolean,
): Promise<FileResult> {
  const { AudioEncodingAndroid, ExpoSpeechRecognitionModule } =
    await import('expo-speech-recognition');
  return new Promise((resolve) => {
    const startedAt = Date.now();
    let text = '';
    let note = '';
    let finished = false;
    const subscriptions: { remove: () => void }[] = [];
    const finish = () => {
      if (finished) return;
      finished = true;
      clearTimeout(timer);
      subscriptions.forEach((s) => s.remove());
      resolve({ text: text.trim(), ms: Date.now() - startedAt, note });
    };
    const timer = setTimeout(() => {
      note = note || 'timeout';
      ExpoSpeechRecognitionModule.abort();
      finish();
    }, TIMEOUT_MS);
    subscriptions.push(
      ExpoSpeechRecognitionModule.addListener('result', (event) => {
        // Several final results can arrive for one file, so join them.
        if (event.isFinal && event.results[0]) text += ` ${event.results[0].transcript}`;
      }),
      ExpoSpeechRecognitionModule.addListener('error', (event) => {
        note = `${event.error}: ${event.message}`;
        finish();
      }),
      ExpoSpeechRecognitionModule.addListener('end', finish),
    );
    const options: ExpoSpeechRecognitionOptions = {
      lang: LOCALE,
      interimResults: false,
      continuous: false,
      requiresOnDeviceRecognition: onDevice,
      contextualStrings: useHints ? CONTEXTUAL_STRINGS : undefined,
      audioSource: {
        uri,
        audioChannels: 1,
        audioEncoding: AudioEncodingAndroid.ENCODING_PCM_16BIT,
        sampleRate: 16000,
      },
    };
    ExpoSpeechRecognitionModule.start(options);
  });
}

function SpeechBatchScreenContent() {
  const [files, setFiles] = useState<DocumentPicker.DocumentPickerAsset[]>([]);
  const [progress, setProgress] = useState('');
  const [csv, setCsv] = useState('');
  const [running, setRunning] = useState(false);
  const [onDevice, setOnDevice] = useState(false);
  const cancelRef = useRef(false);

  const unsupported =
    Platform.OS === 'web'
      ? 'File input is not available on web. Use the Chrome script in spike/speech-eval instead.'
      : Platform.OS === 'android' && Number(Platform.Version) < 33
        ? 'File transcription needs Android 13 or newer.'
        : null;

  const pickFiles = async () => {
    const result = await DocumentPicker.getDocumentAsync({
      type: ['audio/wav', 'audio/x-wav', 'audio/*'],
      multiple: true,
      copyToCacheDirectory: true,
    });
    if (result.canceled) return;
    setFiles([...result.assets].sort((a, b) => a.name.localeCompare(b.name)));
    setCsv('');
    setProgress(`${result.assets.length} clips selected`);
  };

  const run = async () => {
    const { ExpoSpeechRecognitionModule } = await import('expo-speech-recognition');
    const permission = await ExpoSpeechRecognitionModule.requestPermissionsAsync();
    if (!permission.granted) {
      setProgress('Permission not granted (the recognizer needs it even for files).');
      return;
    }
    cancelRef.current = false;
    setRunning(true);
    const engine = `${Platform.OS}-file${onDevice ? '-ondevice' : ''}`;
    const lines = ['file,engine,hints,transcript,latency_ms,note'];
    let done = 0;
    const total = files.length * 2;
    for (const file of files) {
      for (const hints of ['no', 'yes'] as const) {
        if (cancelRef.current) break;
        const r = await transcribeFile(file.uri, hints === 'yes', onDevice);
        lines.push(
          [`clips/${file.name}`, engine, hints, r.text, String(r.ms), r.note]
            .map(csvCell)
            .join(','),
        );
        done += 1;
        setProgress(`${done}/${total}  ${file.name} hints=${hints} -> "${r.text}" ${r.note}`);
        await sleep(400); // avoid "busy" between recognitions
      }
    }
    setCsv(lines.join('\n') + '\n');
    setRunning(false);
  };

  return (
    <ScrollView contentContainerStyle={styles.scrollContent}>
      <View style={styles.container}>
        <ScreenHeader
          title="Toplu Ses Testi"
          subtitle="P-19a geliştirici ekranı: WAV dosyalarını cihazın tanıyıcısıyla çevirir."
          showBack
          backFallback="/speech-poc"
        />
        {unsupported ? (
          <View style={styles.warn}>
            <Text style={styles.warnText}>{unsupported}</Text>
          </View>
        ) : null}
        <Pressable style={styles.button} onPress={pickFiles} disabled={running}>
          <Text style={styles.buttonText}>1. Choose WAV clips (16 kHz mono)</Text>
        </Pressable>
        <Pressable
          style={styles.secondary}
          onPress={() => setOnDevice((v) => !v)}
          disabled={running}
        >
          <Text style={styles.secondaryText}>
            On-device only: {onDevice ? 'ON' : 'off'} (tap to change)
          </Text>
        </Pressable>
        <Pressable
          style={[
            styles.button,
            (files.length === 0 || running || !!unsupported) && styles.disabled,
          ]}
          onPress={run}
          disabled={files.length === 0 || running || !!unsupported}
        >
          <Text style={styles.buttonText}>
            {running ? 'Running…' : `2. Run ${files.length * 2} transcriptions`}
          </Text>
        </Pressable>
        {running ? (
          <Pressable style={styles.secondary} onPress={() => (cancelRef.current = true)}>
            <Text style={styles.secondaryText}>Stop after the current clip</Text>
          </Pressable>
        ) : null}
        <Text style={styles.mono}>{progress}</Text>
        {csv ? (
          <>
            <Pressable
              style={styles.button}
              onPress={() => Share.share({ message: csv, title: 'results-live.csv' })}
            >
              <Text style={styles.buttonText}>3. Share results CSV</Text>
            </Pressable>
            <TextInput
              style={styles.csv}
              value={csv}
              multiline
              editable={false}
              selectTextOnFocus
            />
          </>
        ) : null}
      </View>
    </ScrollView>
  );
}

const styles = StyleSheet.create({
  scrollContent: { padding: 20, paddingBottom: 32 },
  container: { width: '100%', maxWidth: 880, alignSelf: 'center', gap: 12 },
  button: {
    backgroundColor: Colors.primary,
    borderRadius: 10,
    paddingVertical: 14,
    alignItems: 'center',
  },
  buttonText: { color: Colors.white, fontSize: FontSizes.md, fontWeight: '600' },
  disabled: { opacity: 0.4 },
  secondary: {
    borderColor: Colors.primary,
    borderWidth: 1,
    borderRadius: 10,
    paddingVertical: 10,
    alignItems: 'center',
  },
  secondaryText: { color: Colors.primary, fontSize: FontSizes.sm },
  warn: { backgroundColor: Colors.warningSoft, borderRadius: 8, padding: 12 },
  warnText: { color: Colors.warning, fontSize: FontSizes.sm },
  mono: { fontSize: FontSizes.xs, color: Colors.textSecondary },
  csv: {
    minHeight: 200,
    borderColor: Colors.border,
    borderWidth: 1,
    borderRadius: 8,
    padding: 8,
    fontSize: FontSizes.xs,
    color: Colors.text,
    textAlignVertical: 'top',
  },
});

export default function SpeechBatchScreen() {
  // Developer-only screen: block direct navigation (URL or deep link) in production.
  if (!__DEV__) {
    return <Redirect href="/medication-search" />;
  }
  if (!isSpeechRecognitionAvailable()) {
    return (
      <SpeechRecognitionUnavailable
        title="Toplu Ses Testi"
        backFallback="/medication-search"
      />
    );
  }
  return <SpeechBatchScreenContent />;
}
