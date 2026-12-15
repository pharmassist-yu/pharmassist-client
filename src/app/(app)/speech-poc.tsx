// Spike P-19a (SCRUM-122): developer-only route. Without EXPO_PUBLIC_ENABLE_SPEECH_POC=true in a development
// build it just redirects, and the screen (and its native speech module) is never loaded.
import type { ComponentType } from 'react';
import { Redirect } from 'expo-router';
import { SPEECH_POC_ENABLED } from '@/constants/devFeatures';

export default function SpeechPocScreenRoute() {
  if (!SPEECH_POC_ENABLED) {
    return <Redirect href="/home" />;
  }
  // eslint-disable-next-line @typescript-eslint/no-require-imports
  const Screen = require('@/dev/SpeechPocScreen').default as ComponentType;
  return <Screen />;
}
