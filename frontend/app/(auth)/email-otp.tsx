import { AppDialog } from '../../services/appDialog';
import React, { useState, useEffect } from 'react';
import { View, Text, StyleSheet, Platform, TouchableOpacity } from 'react-native';
import { useLocalSearchParams } from 'expo-router';
import { colors } from '../../constants/colors';
import { font, radius, space } from '../../constants/layout';
import { Input } from '../../components/ui/Input';
import { Button } from '../../components/ui/Button';
import { KeyboardAwareScrollView } from '../../components/ui/KeyboardAwareScrollView';
import { authApi } from '../../services/auth.api';
import { useAuthStore } from '../../store/authStore';

export default function EmailOTPScreen() {
  const params = useLocalSearchParams<{ email: string; devCode?: string }>();
  const email = params.email ?? '';
  const devCode = params.devCode ?? '';
  const setAuth = useAuthStore((s) => s.setAuth);

  const [code, setCode] = useState(devCode);

  useEffect(() => {
    if (devCode) {
      setCode(devCode);
    }
  }, [devCode]);
  const [verifying, setVerifying] = useState(false);
  const [resending, setResending] = useState(false);

  async function onVerify() {
    if (code.length !== 6) {
      AppDialog.alert('Invalid Code', 'Enter the 6-digit code from your email');
      return;
    }
    setVerifying(true);
    try {
      const res = await authApi.verifyEmailOTP(email, code);
      await setAuth(res.token, res.user);
    } catch (e: any) {
      AppDialog.alert('Sign In Failed', e?.response?.data?.error ?? 'Invalid or expired code');
    } finally {
      setVerifying(false);
    }
  }

  async function onResend() {
    setResending(true);
    try {
      await authApi.startEmailOTP(email);
      AppDialog.alert('Code Sent', 'Check your inbox for a new code');
    } catch (e: any) {
      AppDialog.alert('Could Not Send Code', e?.response?.data?.error ?? 'Try again in a moment');
    } finally {
      setResending(false);
    }
  }

  return (
    <KeyboardAwareScrollView contentContainerStyle={styles.container}>
        <Text style={styles.title}>Check your email</Text>
        <Text style={styles.subtitle}>
          We sent a 6-digit code to <Text style={styles.email}>{email}</Text>
        </Text>

        {devCode !== '' && (
          <View style={styles.devBanner}>
            <Text style={styles.devBannerLabel}>DEV MODE — code:</Text>
            <Text style={styles.devBannerCode}>{devCode}</Text>
          </View>
        )}

        <Input
          label="Code"
          value={code}
          onChangeText={(v) => setCode(v.replace(/\D/g, '').slice(0, 6))}
          keyboardType="number-pad"
          autoFocus
          maxLength={6}
          textContentType="oneTimeCode"
        />

        <Button title="Verify & Sign In" onPress={onVerify} loading={verifying} style={{ marginTop: space.sm }} />

        <TouchableOpacity onPress={onResend} disabled={resending} style={styles.resend}>
          <Text style={styles.resendText}>
            {resending ? 'Sending…' : "Didn't get it? "}
            {!resending && <Text style={styles.resendBold}>Resend</Text>}
          </Text>
        </TouchableOpacity>
    </KeyboardAwareScrollView>
  );
}

const styles = StyleSheet.create({
  container: { paddingHorizontal: space.xl, paddingVertical: space.xxl, flexGrow: 1 },
  title: { fontSize: font.display, fontWeight: '800', color: colors.text, marginBottom: space.sm },
  subtitle: { color: colors.textMuted, fontSize: font.body, marginBottom: space.xxl },
  email: { color: colors.text, fontWeight: '600' },
  resend: { marginTop: space.xl, alignItems: 'center' },
  resendText: { color: colors.textMuted, fontSize: font.body },
  resendBold: { color: colors.accentLight, fontWeight: '700' },
  devBanner: {
    backgroundColor: '#fef3c7',
    borderRadius: radius.md,
    padding: space.lg,
    marginBottom: space.xl,
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'center',
    gap: space.sm,
  },
  devBannerLabel: { color: '#92400e', fontSize: font.body, fontWeight: '600' },
  devBannerCode: { color: '#92400e', fontSize: font.hero, fontWeight: '800', letterSpacing: 4, fontFamily: Platform.OS === 'ios' ? 'Menlo' : 'monospace' },
});
