import { Redirect } from 'expo-router';
import { useAuth } from '@/contexts/AuthContext';

export default function Index() {
  const { isAuthenticated, isInitializing } = useAuth();
  if (isInitializing) {
    return null;
  }
  return <Redirect href={isAuthenticated ? '/home' : '/welcome'} />;
}
