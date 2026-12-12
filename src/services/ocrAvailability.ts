import { isRunningInExpoGo, requireOptionalNativeModule } from 'expo';
import { Platform } from 'react-native';

export function isOCRAvailable(): boolean {
  return (
    __DEV__ &&
    (Platform.OS === 'ios' || Platform.OS === 'android') &&
    !isRunningInExpoGo() &&
    requireOptionalNativeModule('ExpoTextExtractor') !== null
  );
}