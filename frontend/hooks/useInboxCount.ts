import { useQuery } from '@tanstack/react-query';
import { bodyDoubleApi } from '../services/bodyDouble.api';
import { pendingInvitations } from '../services/bodyDoubleVisibility';
import { friendsApi } from '../services/friends.api';
import { useAuthStore } from '../store/authStore';
import { useOfflineStore } from '../store/offlineStore';
import { useTodayKey } from './useTodayKey';

/** Friend requests and invitations waiting for an answer. Shares the inbox's queries. */
export function useInboxCount(): number {
  const user = useAuthStore((s) => s.user);
  const isOnline = useOfflineStore((s) => s.isOnline);
  const today = useTodayKey(user?.timezone);
  const options = { enabled: isOnline && !!user, refetchInterval: 60_000 };
  const requests = useQuery({ queryKey: ['friends-incoming'], queryFn: friendsApi.incoming, ...options });
  const sessions = useQuery({
    queryKey: ['body-double-sessions', 'invitee'],
    queryFn: () => bodyDoubleApi.listSessions('invitee'),
    ...options,
  });
  return (requests.data?.length ?? 0) + pendingInvitations(sessions.data ?? [], today, user?.id, user?.timezone).length;
}
