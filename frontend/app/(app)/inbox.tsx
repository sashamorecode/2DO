import { AppDialog } from '../../services/appDialog';
import React, { useMemo } from 'react';
import Animated, { LayoutAnimationConfig } from 'react-native-reanimated';
import { disclosureExit, gentleEnter, gentleExit, gentleLayout, listLayout, rowEnter } from '../../constants/motion';
import { useReducedMotion } from '../../hooks/useReducedMotion';
import { StyleSheet, ScrollView, RefreshControl } from 'react-native';
import { useQuery, useMutation, useQueryClient } from '@tanstack/react-query';
import { Inbox } from 'lucide-react-native';
import { colors } from '../../constants/colors';
import { space } from '../../constants/layout';
import { AnimatedSection } from '../../components/ui/AnimatedSection';
import { EmptyState } from '../../components/ui/EmptyState';
import { OfflineBanner } from '../../components/ui/OfflineBanner';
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
            <OfflineBanner message="You're offline — inbox is unavailable." />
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
            <EmptyState Icon={Inbox} title="All clear" description="No pending friend requests or body double invitations." />
          )}

          {invitations.length > 0 && (
            <AnimatedSection title="Body Double Invitations" count={invitations.length}>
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
            </AnimatedSection>
          )}

          {incoming.length > 0 && (
            <AnimatedSection title="Friend Requests" count={incoming.length}>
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
            </AnimatedSection>
          )}
        </ScrollView>
      </LayoutAnimationConfig>
    </Screen>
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
  list: { paddingHorizontal: space.lg, paddingTop: space.xs, paddingBottom: space.xxl },
});
