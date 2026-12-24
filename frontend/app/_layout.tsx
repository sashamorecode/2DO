import { useEffect, useSyncExternalStore } from 'react';
import { View } from 'react-native';
import { StatusBar } from 'expo-status-bar';
import { Slot, useRouter, useSegments } from 'expo-router';
import { KeyboardProvider } from 'react-native-keyboard-controller';
import { QueryClientProvider } from '@tanstack/react-query';
import { persistQueryClient } from '@tanstack/react-query-persist-client';
import { colors } from '../constants/colors';
import { useAuthStore } from '../store/authStore';
import { AppDialogHost } from '../components/ui/AppDialogHost';
import { AppViewport } from '../components/ui/AppViewport';
import { useNotifications } from '../hooks/useNotifications';
import { configureGoogleSignIn } from '../services/googleSignIn';
import { CelebrationHost } from '../components/completion/Celebration';
import { asyncStoragePersister } from '../services/queryPersister';
import { queryClient } from '../services/queryClient';
import { processSyncQueue } from '../services/sync';
import { getIsOnline } from '../services/networkStatus';

function AuthGuard() {
  const { token, user, isLoaded, setUser } = useAuthStore();
  const segments = useSegments();
  const router = useRouter();
  useNotifications();

  useEffect(() => {
    if (!isLoaded) return;
    const segs = segments as string[];
    const inAuth = segs[0] === '(auth)';
    const onOnboarding = inAuth && segs[1] === 'onboarding';
    const needsUsername = !!token && !!user && !user.username;

    if (!token) {
      if (!inAuth) router.replace('/(auth)/login');
      return;
    }

    if (needsUsername) {
      if (!onOnboarding) router.replace('/(auth)/onboarding');
      return;
    }

    if (inAuth) {
      router.replace('/(app)');
    }
  }, [token, user, isLoaded, segments]);

  // Sync device timezone to backend when it changes (or is unset).
  useEffect(() => {
    if (!token || !user || !user.username) return;
    const deviceTz = Intl.DateTimeFormat().resolvedOptions().timeZone;
    if (!deviceTz || deviceTz === user.timezone) return;
    import('../services/auth.api').then(({ authApi }) => {
      authApi
        .updateProfile({ timezone: deviceTz })
        .then((updated) => setUser(updated))
        .catch(() => {});
    });
  }, [token, user?.id, user?.timezone]);

  return <Slot />;
}

export default function RootLayout() {
  const loadFromStorage = useAuthStore((s) => s.loadFromStorage);
  const token = useAuthStore((s) => s.token);
  // The static web export is rendered at build time, without the visitor's
  // window size, locale, date or account, so its markup can never match theirs.
  // Export an empty page and render in the browser instead. Always true on native.
  const inClient = useSyncExternalStore(() => () => {}, () => true, () => false);

  useEffect(() => {
    configureGoogleSignIn();
    loadFromStorage();
  }, []);

  // Persist the React Query cache to AsyncStorage so todos and tags
  // survive app restarts when offline.
  useEffect(() => {
    persistQueryClient({
      queryClient,
      persister: asyncStoragePersister,
      maxAge: 7 * 24 * 60 * 60 * 1000, // discard caches older than 7 days
      buster: 'v1', // bump this to invalidate all persisted caches
    });
  }, []);

  // When the auth token is loaded and we're online, replay any queued
  // offline mutations.
  useEffect(() => {
    if (token && getIsOnline()) {
      processSyncQueue();
    }
  }, [token]);

  if (!inClient) return <View style={{ flex: 1, backgroundColor: colors.bg }} />;

  return (
    <KeyboardProvider>
      <QueryClientProvider client={queryClient}>
        <StatusBar style="light" />
        <AppViewport>
          <AuthGuard />
          <CelebrationHost />
        </AppViewport>
        <AppDialogHost />
      </QueryClientProvider>
    </KeyboardProvider>
  );
}
