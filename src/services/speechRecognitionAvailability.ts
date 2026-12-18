import { isRunningInExpoGo, requireOptionalNativeModule } from 'expo';
import { Platform } from 'react-native';

export function isSpeechRecognitionAvailable(): boolean {
  if (Platform.OS === 'web') {
    return true;
  }

  if (Platform.OS !== 'ios' && Platform.OS !== 'android') {
    return false;
  }

  return (
    __DEV__ &&
    !isRunningInExpoGo() &&
    requireOptionalNativeModule('ExpoSpeechRecognition') !== null
  );
}
