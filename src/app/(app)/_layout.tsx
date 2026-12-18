import { Redirect, Stack, usePathname } from 'expo-router';
import { AppShell } from '@/components/AppShell';
import { useAuth } from '@/contexts/AuthContext';
import { getTcknRouteRedirect } from '@/services/tcknRegistrationValidation';

export default function AppLayout() {
  const pathname = usePathname();
  const { status, tcknRegistered } = useAuth();
  const redirect = getTcknRouteRedirect(pathname, status, tcknRegistered);

  if (redirect) {
    return <Redirect href={redirect} />;
  }

  return (
    <AppShell>
      <Stack screenOptions={{ headerShown: false }} />
    </AppShell>
  );
}
