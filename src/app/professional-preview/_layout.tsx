import { Stack } from 'expo-router';
import { ProfessionalPreviewShell } from '@/components/ProfessionalPreviewShell';
import { Colors } from '@/constants/colors';

export default function ProfessionalPreviewLayout() {
  return (
    <ProfessionalPreviewShell>
      <Stack
        screenOptions={{
          headerShown: false,
          contentStyle: { backgroundColor: Colors.background },
        }}
      >
        <Stack.Screen name="index" />
        <Stack.Screen name="[patientId]" />
      </Stack>
    </ProfessionalPreviewShell>
  );
}
