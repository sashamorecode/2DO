import React, { useEffect, useRef, useState } from 'react';
import { View, Text, StyleSheet, ActivityIndicator } from 'react-native';
import { colors } from '../../constants/colors';
import { font, space } from '../../constants/layout';
import { friendsApi } from '../../services/friends.api';
import { Button } from '../ui/Button';
import { Input } from '../ui/Input';

interface Props {
  onSendRequest: (userId: string) => Promise<unknown>;
  disabled?: boolean;
}

export function FriendSearch({ onSendRequest, disabled }: Props) {
  const [query, setQuery] = useState('');
  const [results, setResults] = useState<{ id: string; username: string }[]>([]);
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState('');
  const [sent, setSent] = useState<Set<string>>(new Set());
  const [pending, setPending] = useState<Set<string>>(new Set());
  const pendingRef = useRef(new Set<string>());

  useEffect(() => {
    let active = true;
    setResults([]);
    setError('');
    if (disabled || query.trim().length < 2) { setLoading(false); return; }
    setLoading(true);
    const timer = setTimeout(async () => {
      try {
        const data = await friendsApi.searchUsers(query.trim());
        if (active) setResults(data);
      } catch {
        if (active) setError("Couldn't search. Edit your search to try again.");
      } finally {
        if (active) setLoading(false);
      }
    }, 250);
    return () => { active = false; clearTimeout(timer); };
  }, [query, disabled]);

  async function handleSend(id: string) {
    if (disabled || pendingRef.current.has(id) || sent.has(id)) return;
    pendingRef.current.add(id);
    setPending(new Set(pendingRef.current));
    try {
      await onSendRequest(id);
      setSent((current) => new Set(current).add(id));
    } catch {
      // The parent presents the error. Keep Add available for retry.
    } finally {
      pendingRef.current.delete(id);
      setPending(new Set(pendingRef.current));
    }
  }

  return (
    <View>
      <Input
        accessibilityLabel="Find a friend"
        placeholder="Add a friend by username…"
        autoCapitalize="none"
        autoCorrect={false}
        editable={!disabled}
        value={query}
        onChangeText={setQuery}
        error={error}
      />
      {loading ? <ActivityIndicator accessibilityLabel="Searching for friends" color={colors.accent} /> : null}
      {!disabled && !loading && !error && query.trim().length >= 2 && results.length === 0 ? (
        <Text style={styles.hint}>No matching usernames. Try another name.</Text>
      ) : null}
      {results.map((u) => {
        const busy = pending.has(u.id);
        const isSent = sent.has(u.id);
        return (
          <View key={u.id} style={styles.result}>
            <Text style={styles.username}>{u.username}</Text>
            <Button
              size="sm"
              variant={isSent ? 'secondary' : 'primary'}
              title={isSent ? 'Sent' : '+ Add'}
              accessibilityLabel={isSent ? `Request sent to ${u.username}` : `Add ${u.username}`}
              onPress={() => { void handleSend(u.id); }}
              loading={busy}
              disabled={disabled || isSent}
              style={styles.add}
            />
          </View>
        );
      })}
    </View>
  );
}

const styles = StyleSheet.create({
  result: { flexDirection: 'row', alignItems: 'center', paddingVertical: space.sm, gap: space.md, borderBottomWidth: 1, borderBottomColor: colors.border },
  username: { flex: 1, color: colors.text, fontSize: font.title, fontWeight: '600' },
  add: { minWidth: 72 },
  hint: { color: colors.textMuted, fontSize: font.body },
});
