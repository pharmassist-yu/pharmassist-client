import { Stack } from 'expo-router';
import { ReminderPreviewProvider } from '@/contexts/ReminderPreviewContext';

export default function RemindersLayout() {
  return (
    <ReminderPreviewProvider>
      <Stack screenOptions={{ headerShown: false }} />
    </ReminderPreviewProvider>
  );
}
