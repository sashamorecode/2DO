import { AppDialog } from '../../services/appDialog';
import React, { useMemo } from 'react';
import Animated, { LayoutAnimationConfig } from 'react-native-reanimated';
import { disclosureExit, gentleEnter, gentleExit, gentleLayout, listLayout, rowEnter } from '../../constants/motion';
import { useReducedMotion } from '../../hooks/useReducedMotion';
import { View, Text, StyleSheet, ScrollView, RefreshControl } from 'react-native';
import { useQuery, useMutation, useQueryClient } from '@tanstack/react-query';
import { WifiOff } from 'lucide-react-native';
import { colors } from '../../constants/colors';
import { LoadState } from '../../components/ui/LoadState';
import { Screen } from '../../components/ui/Screen';
import { FriendRequestCard } from '../../components/friends/FriendRequestCard';
import { BodyDoubleInvitationCard } from '../../components/bodyDouble/BodyDoubleInvitationCard';
import { friendsApi, FriendRequest } from '../../services/friends.api';
import { bodyDoubleApi } from '../../services/bodyDouble.api';
import { formatDateTimeInTimeZone } from '../../services/timezone';
import { useAuthStore } from '../../store/authStore';
import { useOfflineStore } from '../../store/offlineStore';
import { useBodyDoubleSessions } from '../../hooks/useBodyDoubleSessions';
import { useTodayKey } from '../../hooks/useTodayKey';
import { pendingInvitations } from '../../services/bodyDoubleVisibility';

export default function InboxScreen() {
  const reduced = useReducedMotion();
  const qc = useQueryClient();
  const user = useAuthStore((s) => s.user);
  const timezone = user?.timezone;
  const today = useTodayKey(timezone);
  const isOnline = useOfflineStore((s) => s.isOnline);

  const {
    data: incoming = [],
    isLoading: friendsLoading,
    isError: friendsFailed,
    refetch: refetchFriends,
  } = useQuery({
    queryKey: ['friends-incoming'],
    queryFn: friendsApi.incoming,
    enabled: isOnline,
  });

  const {
    data: sessions = [],
    isLoading: sessionsLoading,
    isError: sessionsFailed,
    refetch: refetchSessions,
  } = useBodyDoubleSessions(true, 'invitee');

  const invitations = useMemo(
    () => pendingInvitations(sessions, today, user?.id, timezone),
    [sessions, today, user?.id, timezone]
  );

  const acceptFriendMutation = useMutation({
    mutationFn: friendsApi.accept,
    onSuccess: () => {
      qc.invalidateQueries({ queryKey: ['friends'] });
      qc.invalidateQueries({ queryKey: ['friends-incoming'] });
      qc.invalidateQueries({ queryKey: ['feed'] });
    },
  });

  const declineFriendMutation = useMutation({
    mutationFn: friendsApi.decline,
    onSuccess: () => qc.invalidateQueries({ queryKey: ['friends-incoming'] }),
  });

  const respondMutation = useMutation({
    mutationFn: ({
      invitationId,
      status,
    }: {
      invitationId: string;
      status: 'accepted' | 'maybe' | 'declined';
    }) => bodyDoubleApi.respond(invitationId, status),
    onSuccess: (data, variables) => {
      qc.invalidateQueries({ queryKey: ['body-double-sessions'] });
      qc.invalidateQueries({ queryKey: ['todos'] });
      if (variables.status === 'accepted' || variables.status === 'maybe') {
        AppDialog.alert(
          'Session Added',
          'The body doubling session has been added to your calendar.'
        );
      }
    },
    onError: (error: any) => {
      AppDialog.alert('Error', error?.response?.data?.error ?? 'Failed to respond.');
    },
  });

  const isLoading = friendsLoading || sessionsLoading;
  const failed = friendsFailed || sessionsFailed;
  const hasContent = incoming.length > 0 || invitations.length > 0;

  return (
    <Screen>
      <LayoutAnimationConfig skipEntering skipExiting>
        <ScrollView
          contentContainerStyle={styles.list}
          refreshControl={
            <RefreshControl
              refreshing={isLoading}
              onRefresh={() => {
                refetchFriends();
                refetchSessions();
              }}
              tintColor={colors.accentLight}
            />
          }
        >
          {!isOnline ? (
            <View style={styles.offlineBanner}>
              <WifiOff size={16} color={colors.warning} strokeWidth={2.2} />
              <Text style={styles.offlineBannerText}>
                You're offline — inbox is unavailable.
              </Text>
            </View>
          ) : null}

          {failed && isOnline ? (
            <LoadState
              title="Couldn't load everything in your inbox"
              onRetry={() => {
                refetchFriends();
                refetchSessions();
              }}
            />
          ) : null}

          {!hasContent && !isLoading && !failed && isOnline && (
            <View style={styles.emptyContainer}>
              <Text style={styles.emptyTitle}>All clear!</Text>
              <Text style={styles.emptySub}>
                No pending friend requests or body double invitations.
              </Text>
            </View>
          )}

          {invitations.length > 0 && (
            <Section title={`Body Double Invitations (${invitations.length})`}>
              {invitations.map(({ session, invitation }) => (
                <Animated.View
                  key={invitation.id}
                  entering={reduced ? gentleEnter : rowEnter}
                  exiting={reduced ? gentleExit : disclosureExit}
                  layout={reduced ? gentleLayout : listLayout}
                >
                  <BodyDoubleInvitationCard
                    username={session.requester?.username ?? 'Someone'}
                    taskTitle={session.todo?.title}
                    message={session.message}
                    scheduledAt={formatDateTimeInTimeZone(session.scheduled_at, timezone, {
                      weekday: 'short',
                      month: 'short',
                      day: 'numeric',
                      hour: 'numeric',
                      minute: '2-digit',
                    })}
                    disabled={respondMutation.isPending || !isOnline}
                    onAccept={() =>
                      respondMutation.mutate({
                        invitationId: invitation.id,
                        status: 'accepted',
                      })
                    }
                    onMaybe={() =>
                      respondMutation.mutate({
                        invitationId: invitation.id,
                        status: 'maybe',
                      })
                    }
                    onDecline={() =>
                      respondMutation.mutate({
                        invitationId: invitation.id,
                        status: 'declined',
                      })
                    }
                  />
                </Animated.View>
              ))}
            </Section>
          )}

          {incoming.length > 0 && (
            <Section title={`Friend Requests (${incoming.length})`}>
              {incoming.map((request) => (
                <Animated.View
                  key={request.id}
                  entering={reduced ? gentleEnter : rowEnter}
                  exiting={reduced ? gentleExit : disclosureExit}
                  layout={reduced ? gentleLayout : listLayout}
                >
                  <IncomingRequestRow
                    item={request}
                    disabled={!isOnline}
                    onAccept={() => acceptFriendMutation.mutateAsync(request.id)}
                    onDecline={() => declineFriendMutation.mutateAsync(request.id)}
                  />
                </Animated.View>
              ))}
            </Section>
          )}
        </ScrollView>
      </LayoutAnimationConfig>
    </Screen>
  );
}

function Section({ title, children }: { title: string; children: React.ReactNode }) {
  const reduced = useReducedMotion();
  return (
    <Animated.View
      collapsable={false}
      layout={reduced ? gentleLayout : listLayout}
      exiting={reduced ? gentleExit : disclosureExit}
      style={styles.section}
    >
      <Text style={styles.sectionHeader}>{title}</Text>
      {children}
    </Animated.View>
  );
}

function IncomingRequestRow({
  item,
  onAccept,
  onDecline,
  disabled,
}: {
  item: FriendRequest;
  onAccept: () => Promise<unknown>;
  onDecline: () => Promise<unknown>;
  disabled?: boolean;
}) {
  return (
    <FriendRequestCard
      username={item.requester?.username ?? ''}
      disabled={disabled}
      onAccept={onAccept}
      onDecline={onDecline}
    />
  );
}

const styles = StyleSheet.create({
  list: { paddingHorizontal: 16, paddingBottom: 40, paddingTop: 0 },
  section: { marginBottom: 8 },
  sectionHeader: {
    fontSize: 13,
    fontWeight: '700',
    color: colors.textMuted,
    textTransform: 'uppercase',
    letterSpacing: 0.5,
    marginTop: 12,
    marginBottom: 8,
  },
  emptyContainer: {
    alignItems: 'center',
    paddingTop: 60,
  },
  emptyTitle: {
    color: colors.text,
    fontSize: 18,
    fontWeight: '800',
    marginBottom: 6,
  },
  emptySub: {
    color: colors.textMuted,
    fontSize: 14,
    textAlign: 'center',
    paddingHorizontal: 40,
  },
  offlineBanner: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 10,
    padding: 12,
    borderRadius: 14,
    backgroundColor: colors.warning + '18',
    borderWidth: 1,
    borderColor: colors.warning + '33',
    marginBottom: 12,
  },
  offlineBannerText: {
    color: colors.warning,
    fontSize: 13,
    fontWeight: '700',
    flex: 1,
  },
});
