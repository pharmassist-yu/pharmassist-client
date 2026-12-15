// Developer-only features. They are off by default, so they never show up in the app UI.
//
// To turn on the P-19a speech recognition test screens on your own machine:
//   1. use a development build (they need native modules; they do not run in Expo Go),
//   2. add EXPO_PUBLIC_ENABLE_SPEECH_POC=true to your local .env (never commit it) and restart Expo.
// `__DEV__` is false in production builds, so these screens can never be enabled there.
export const SPEECH_POC_ENABLED = __DEV__ && process.env.EXPO_PUBLIC_ENABLE_SPEECH_POC === 'true';
