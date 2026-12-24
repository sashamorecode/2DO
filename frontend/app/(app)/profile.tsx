import { AppDialog } from '../../services/appDialog';
import React, { useState } from 'react';
import { View, Text, StyleSheet, Platform, TouchableOpacity } from 'react-native';
import { useForm, Controller } from 'react-hook-form';
import { z } from 'zod';
import { zodResolver } from '@hookform/resolvers/zod';
import { Pencil } from 'lucide-react-native';
import { colors } from '../../constants/colors';
import { font, icon, space } from '../../constants/layout';
import { Avatar } from '../../components/ui/Avatar';
import { Screen } from '../../components/ui/Screen';
import { Input } from '../../components/ui/Input';
import { Button } from '../../components/ui/Button';
import { KeyboardAwareScrollView } from '../../components/ui/KeyboardAwareScrollView';
import { authApi } from '../../services/auth.api';
import { useAuthStore } from '../../store/authStore';
import { signOutGoogle } from '../../services/googleSignIn';
import { presentTestNotification } from '../../services/notifications';
import { resetLocalState } from '../../services/queryClient';
import { useOfflineStore } from '../../store/offlineStore';

const schema = z.object({
  username: z
    .string()
    .min(3, 'At least 3 characters')
    .max(50)
    .regex(/^[a-zA-Z0-9_]+$/, 'Letters, digits, and underscores only'),
});
type FormData = z.infer<typeof schema>;

export default function ProfileScreen() {
  const user = useAuthStore((s) => s.user);
  const setUser = useAuthStore((s) => s.setUser);
  const clearAuth = useAuthStore((s) => s.clearAuth);
  const pendingChanges = useOfflineStore((s) => s.pendingChanges);
  const [editing, setEditing] = useState(false);

  const { control, handleSubmit, reset, formState: { errors, isSubmitting } } = useForm<FormData>({
    resolver: zodResolver(schema),
    defaultValues: { username: user?.username ?? '' },
  });

  async function onSave(data: FormData) {
    try {
      const updated = await authApi.updateProfile(data.username);
      await setUser(updated);
      setEditing(false);
    } catch (e: any) {
      AppDialog.alert('Could Not Save', e?.response?.data?.error ?? 'Try a different username');
    }
  }

  function onCancel() {
    reset({ username: user?.username ?? '' });
    setEditing(false);
  }

  function onLogout() {
    const message =
      pendingChanges > 0
        ? `You have ${pendingChanges} unsynced change${pendingChanges === 1 ? '' : 's'}. ` +
          'Logging out discards them. Cancel to stay logged in and keep them.'
        : 'You will need to sign in again to access your tasks.';

    AppDialog.alert('Log Out?', message, [
      { text: 'Cancel', style: 'cancel' },
      {
        text: 'Log Out',
        style: 'destructive',
        onPress: async () => {
          await authApi.clearPushToken().catch(() => {});
          await signOutGoogle();
          await resetLocalState().catch((e) =>
            console.warn('[logout] failed to reset local state:', e)
          );
          await clearAuth();
        },
      },
    ]);
  }

  return (
    <Screen>
      <KeyboardAwareScrollView contentContainerStyle={styles.container}>
        {editing ? (
          <View style={{ gap: space.sm }}>
            <Controller
              control={control}
              name="username"
              render={({ field: { onChange, value } }) => (
                <Input
                  label="Username"
                  value={value}
                  onChangeText={onChange}
                  autoCapitalize="none"
                  error={errors.username?.message}
                />
              )}
            />
            <Button title="Save" onPress={handleSubmit(onSave)} loading={isSubmitting} />
            <Button title="Cancel" variant="secondary" onPress={onCancel} />
          </View>
        ) : (
          <View style={styles.identity}>
            <Avatar username={user?.username ?? '?'} size={48} />
            <View style={{ flex: 1, minWidth: 0 }}>
              <Text style={styles.name}>{user?.username ?? '—'}</Text>
              <Text style={styles.email}>{user?.email ?? ''}</Text>
            </View>
            <TouchableOpacity accessibilityRole="button" accessibilityLabel="Edit username" onPress={() => setEditing(true)} style={styles.edit}>
              <Pencil size={icon.md} color={colors.accentLight} strokeWidth={2.2} />
            </TouchableOpacity>
          </View>
        )}

        {Platform.OS !== 'web' && (
          <Button
            title="Send test notification"
            variant="secondary"
            onPress={async () => {
              if (!user?.id) {
                AppDialog.alert('Not signed in', 'Sign in before sending a test notification.');
                return;
              }
              try {
                await presentTestNotification(user.id);
                AppDialog.alert('Test scheduled', 'A test notification will appear in about 3 seconds.');
              } catch (e) {
                AppDialog.alert('Test failed', String((e as Error)?.message ?? e));
              }
            }}
          />
        )}

        <Button title="Log Out" variant="danger" onPress={onLogout} />
      </KeyboardAwareScrollView>
    </Screen>
  );
}

const styles = StyleSheet.create({
  container: { paddingHorizontal: space.lg, paddingTop: space.xs, gap: space.lg },
  identity: { flexDirection: 'row', alignItems: 'center', gap: space.md },
  name: { color: colors.text, fontSize: font.heading, fontWeight: '800' },
  email: { color: colors.textMuted, fontSize: font.body },
  edit: { width: 44, height: 44, alignItems: 'center', justifyContent: 'center' },
});
