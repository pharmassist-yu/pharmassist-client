// Spike P-19a (SCRUM-122): developer-only proof of concept for Turkish speech recognition.
// Not part of the production UI. Needs a development build (does not run in Expo Go).
import { useCallback, useMemo, useRef, useState } from 'react';
import { ExpoSpeechRecognitionModule, useSpeechRecognitionEvent } from 'expo-speech-recognition';
import { Redirect, router, type Href } from 'expo-router';
import { Platform, Pressable, ScrollView, StyleSheet, Switch, Text, View } from 'react-native';
import { ScreenHeader } from '@/components/ScreenHeader';
import { Colors } from '@/constants/colors';
import { CONTEXTUAL_STRINGS, SPEECH_VOCABULARY } from '@/constants/speechVocabulary';
import { FontSizes } from '@/constants/typography';
import { rankMatches, UNCERTAIN_THRESHOLD } from '@/services/speechMatching';

const LOCALE = 'tr-TR';

type Timing = {
  startedAt?: number;
  firstPartialMs?: number;
  finalMs?: number;
  afterStopMs?: number;
};

function SpeechPocScreenContent() {
  const [listening, setListening] = useState(false);
  const [partial, setPartial] = useState('');
  const [finalText, setFinalText] = useState('');
  const [confidence, setConfidence] = useState<number | null>(null);
  const [alternatives, setAlternatives] = useState<string[]>([]);
  const [error, setError] = useState<string | null>(null);
  const [timing, setTiming] = useState<Timing>({});
  const [useHints, setUseHints] = useState(true);
  const [onDevice, setOnDevice] = useState(false);
  const [info, setInfo] = useState<string[]>([]);
  const [log, setLog] = useState<string[]>([]);
  const t = useRef<{ start?: number; stop?: number; firstPartial?: boolean }>({});

  const addLog = useCallback((line: string) => {
    setLog((prev) => [`${new Date().toISOString().slice(11, 23)} ${line}`, ...prev].slice(0, 40));
  }, []);

  useSpeechRecognitionEvent('start', () => {
    setListening(true);
    addLog('start');
  });
  useSpeechRecognitionEvent('speechend', () => addLog('speechend'));
  useSpeechRecognitionEvent('end', () => {
    setListening(false);
    addLog('end');
  });
  useSpeechRecognitionEvent('result', (event) => {
    const top = event.results[0];
    if (!top) return;
    const elapsed = t.current.start ? Date.now() - t.current.start : undefined;
    if (!event.isFinal) {
      setPartial(top.transcript);
      if (!t.current.firstPartial && elapsed !== undefined) {
        t.current.firstPartial = true;
        setTiming((prev) => ({ ...prev, firstPartialMs: elapsed }));
      }
      return;
    }
    setFinalText(top.transcript);
    setPartial('');
    setConfidence(top.confidence ?? null);
    setAlternatives(event.results.slice(1).map((r) => r.transcript));
    setTiming((prev) => ({
      ...prev,
      finalMs: elapsed,
      afterStopMs: t.current.stop ? Date.now() - t.current.stop : undefined,
    }));
    addLog(`final: "${top.transcript}" conf=${top.confidence?.toFixed(2) ?? 'n/a'}`);
  });
  useSpeechRecognitionEvent('error', (event) => {
    // Typical codes: not-allowed, no-speech, network, language-not-supported, busy, audio-capture.
    setError(`${event.error}: ${event.message}`);
    setListening(false);
    addLog(`error ${event.error} (${event.message})`);
  });

  const matches = useMemo(
    () => (finalText ? rankMatches(finalText, SPEECH_VOCABULARY).slice(0, 3) : []),
    [finalText],
  );

  const handleCheckSupport = async () => {
    const lines: string[] = [`Platform: ${Platform.OS}`];
    try {
      lines.push(`isRecognitionAvailable: ${ExpoSpeechRecognitionModule.isRecognitionAvailable()}`);
      if (Platform.OS !== 'web') {
        lines.push(
          `supportsOnDeviceRecognition: ${ExpoSpeechRecognitionModule.supportsOnDeviceRecognition()}`,
        );
      }
      const { locales, installedLocales } = await ExpoSpeechRecognitionModule.getSupportedLocales(
        {},
      );
      lines.push(`${LOCALE} supported: ${locales.includes(LOCALE)}`);
      lines.push(`${LOCALE} installed (on-device): ${installedLocales.includes(LOCALE)}`);
      lines.push(`locale count: ${locales.length}`);
    } catch (e) {
      lines.push(`check failed: ${e instanceof Error ? e.message : String(e)}`);
    }
    setInfo(lines);
  };

  const handleStart = async () => {
    setError(null);
    setPartial('');
    setFinalText('');
    setConfidence(null);
    setAlternatives([]);
    setTiming({});
    t.current = {};
    const permission = await ExpoSpeechRecognitionModule.requestPermissionsAsync();
    if (!permission.granted) {
      setError(
        permission.canAskAgain
          ? 'Mikrofon veya konuşma tanıma izni verilmedi.'
          : 'İzin kalıcı olarak reddedildi. Cihaz ayarlarından izin verin.',
      );
      addLog(`permission denied canAskAgain=${permission.canAskAgain}`);
      return;
    }
    t.current.start = Date.now();
    setTiming({ startedAt: t.current.start });
    ExpoSpeechRecognitionModule.start({
      lang: LOCALE,
      interimResults: true,
      maxAlternatives: 3,
      continuous: false,
      requiresOnDeviceRecognition: onDevice,
      contextualStrings: useHints ? CONTEXTUAL_STRINGS : undefined,
      iosTaskHint: 'search',
    });
  };

  const handleStop = () => {
    t.current.stop = Date.now();
    ExpoSpeechRecognitionModule.stop();
  };

  const best = matches[0];
  const uncertain = !best || best.score < UNCERTAIN_THRESHOLD;

  return (
    <ScrollView contentContainerStyle={styles.scrollContent}>
      <View style={styles.container}>
        <ScreenHeader
          title="Sesli Arama Denemesi"
          subtitle="P-19a geliştirici ekranı. Üretimde kullanılmaz."
          showBack
          backFallback="/medication-search"
        />

        <View style={styles.card}>
          <View style={styles.row}>
            <Text style={styles.label}>Vocabulary hints (contextualStrings)</Text>
            <Switch value={useHints} onValueChange={setUseHints} disabled={listening} />
          </View>
          <View style={styles.row}>
            <Text style={styles.label}>On-device only</Text>
            <Switch value={onDevice} onValueChange={setOnDevice} disabled={listening} />
          </View>
          <Pressable style={styles.secondaryButton} onPress={handleCheckSupport}>
            <Text style={styles.secondaryText}>Check support ({LOCALE})</Text>
          </Pressable>
          {info.map((line) => (
            <Text key={line} style={styles.mono}>
              {line}
            </Text>
          ))}
        </View>

        <Pressable
          style={styles.secondaryButton}
          onPress={() => router.push('/speech-batch' as Href)}
        >
          <Text style={styles.secondaryText}>Batch test with WAV files (Android 13+/iOS)</Text>
        </Pressable>

        <Pressable
          style={[styles.micButton, listening && styles.micButtonActive]}
          onPress={listening ? handleStop : handleStart}
          accessibilityRole="button"
          accessibilityLabel={listening ? 'Dinlemeyi durdur' : 'Dinlemeyi başlat'}
        >
          <Text style={styles.micText}>{listening ? 'Durdur' : 'Konuş'}</Text>
        </Pressable>

        {error ? (
          <View style={styles.errorBox}>
            <Text style={styles.errorText}>{error}</Text>
          </View>
        ) : null}

        <View style={styles.card}>
          <Text style={styles.sectionTitle}>Transcript</Text>
          <Text style={styles.transcript}>{finalText || partial || '—'}</Text>
          {confidence !== null ? (
            <Text style={styles.mono}>confidence: {confidence.toFixed(2)}</Text>
          ) : null}
          {alternatives.map((alt) => (
            <Text key={alt} style={styles.mono}>
              alt: {alt}
            </Text>
          ))}
          <Text style={styles.mono}>
            first partial: {timing.firstPartialMs ?? '—'} ms · final: {timing.finalMs ?? '—'} ms ·
            after stop: {timing.afterStopMs ?? '—'} ms
          </Text>
        </View>

        <View style={styles.card}>
          <Text style={styles.sectionTitle}>Match against local product list</Text>
          {finalText ? (
            <>
              <Text style={[styles.transcript, uncertain && styles.uncertain]}>
                {uncertain ? 'Emin değil / eşleşme yok' : best?.name}
              </Text>
              {matches.map((m) => (
                <Text key={m.id} style={styles.mono}>
                  {m.name}: {m.score.toFixed(2)} (“{m.matchedText}”)
                </Text>
              ))}
            </>
          ) : (
            <Text style={styles.mono}>—</Text>
          )}
        </View>

        <View style={styles.card}>
          <Text style={styles.sectionTitle}>Event log</Text>
          {log.map((line, i) => (
            <Text key={`${i}-${line}`} style={styles.mono}>
              {line}
            </Text>
          ))}
        </View>
      </View>
    </ScrollView>
  );
}

const styles = StyleSheet.create({
  scrollContent: { padding: 20, paddingBottom: 32 },
  container: { width: '100%', maxWidth: 880, alignSelf: 'center', gap: 16 },
  card: {
    backgroundColor: Colors.surface,
    borderColor: Colors.border,
    borderWidth: 1,
    borderRadius: 12,
    padding: 16,
    gap: 8,
  },
  row: { flexDirection: 'row', justifyContent: 'space-between', alignItems: 'center' },
  label: { fontSize: FontSizes.md, color: Colors.text },
  sectionTitle: { fontSize: FontSizes.md, fontWeight: '600', color: Colors.text },
  transcript: { fontSize: FontSizes.lg, color: Colors.text },
  uncertain: { color: Colors.warning },
  mono: {
    fontSize: FontSizes.xs,
    color: Colors.textSecondary,
    fontFamily: Platform.select({ ios: 'Menlo', android: 'monospace', default: 'monospace' }),
  },
  micButton: {
    backgroundColor: Colors.primary,
    borderRadius: 999,
    paddingVertical: 18,
    alignItems: 'center',
  },
  micButtonActive: { backgroundColor: Colors.danger },
  micText: { color: Colors.white, fontSize: FontSizes.lg, fontWeight: '600' },
  secondaryButton: {
    borderColor: Colors.primary,
    borderWidth: 1,
    borderRadius: 8,
    paddingVertical: 10,
    alignItems: 'center',
  },
  secondaryText: { color: Colors.primary, fontSize: FontSizes.sm },
  errorBox: { backgroundColor: Colors.dangerSoft, borderRadius: 8, padding: 12 },
  errorText: { color: Colors.danger, fontSize: FontSizes.sm },
});

export default function SpeechPocScreen() {
  // Developer-only screen: block direct navigation (URL or deep link) in production.
  if (!__DEV__) {
    return <Redirect href="/medication-search" />;
  }
  return <SpeechPocScreenContent />;
}
