import { Stack } from 'expo-router';
import { StatusBar } from 'expo-status-bar';
import { SafeAreaProvider } from 'react-native-safe-area-context';
import { ActivityIndicator, StyleSheet, Text, View } from 'react-native';
import { AuthProvider, useAuth } from '@/contexts/AuthContext';
import { Colors } from '@/constants/colors';

export default function RootLayout() {
  return (
    <SafeAreaProvider>
      <StatusBar style="dark" />
      <AuthProvider>
        <RootStack />
      </AuthProvider>
    </SafeAreaProvider>
  );
}

function RootStack() {
  const { isAuthenticated, isInitializing, authFeedback, retrySessionRestore } = useAuth();

  if (isInitializing) {
    return (
      <View style={styles.loading}>
        {authFeedback ? (
          <>
            <Text accessibilityRole="alert" style={styles.feedback}>{authFeedback}</Text>
            <Text style={styles.retry} onPress={() => void retrySessionRestore()}>
              Yeniden dene
            </Text>
          </>
        ) : (
          <ActivityIndicator color={Colors.primary} />
        )}
      </View>
    );
  }

  return (
    <Stack screenOptions={{ headerShown: false }}>
      <Stack.Protected guard={isAuthenticated} redirectTo="/welcome">
        <Stack.Screen name="(app)" />
      </Stack.Protected>
      <Stack.Protected guard={!isAuthenticated} redirectTo="/home">
        <Stack.Screen name="(auth)" />
      </Stack.Protected>
      <Stack.Screen name="index" />
      <Stack.Screen name="professional-preview" />
    </Stack>
  );
}

const styles = StyleSheet.create({
  loading: {
    flex: 1,
    alignItems: 'center',
    justifyContent: 'center',
    backgroundColor: Colors.background,
  },
  feedback: {
    color: Colors.danger,
    marginBottom: 12,
    paddingHorizontal: 24,
    textAlign: 'center',
  },
  retry: {
    color: Colors.primary,
    fontWeight: '600',
  },
});
