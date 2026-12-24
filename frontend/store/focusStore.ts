import { create } from 'zustand';
import { createJSONStorage, persist } from 'zustand/middleware';
import AsyncStorage from '@react-native-async-storage/async-storage';
import { cancelFocusEnd, scheduleFocusEnd } from '../services/notifications';
import type { Todo } from '../services/todos.api';

export interface FocusSession {
  todoId: string;
  userId: string;
  title: string;
  startedAt: number;
  endsAt: number;
}

interface FocusState {
  session: FocusSession | null;
  start: (todo: Todo, minutes: number) => void;
  extend: (minutes: number) => void;
  stop: () => void;
  /** Ends the session only if it belongs to this task. */
  stopFor: (todoId: string) => void;
}

// Stores the end time rather than a ticking counter, so the timer stays right
// while the app is in the background or has been closed.
export const useFocusStore = create<FocusState>()(
  persist(
    (set, get) => {
      function begin(session: FocusSession) {
        set({ session });
        void scheduleFocusEnd(session.userId, session.title, session.endsAt);
      }
      return {
        session: null,
        start: (todo, minutes) => {
          const now = Date.now();
          begin({ todoId: todo.id, userId: todo.user_id, title: todo.title, startedAt: now, endsAt: now + minutes * 60_000 });
        },
        extend: (minutes) => {
          const { session } = get();
          if (!session) return;
          const now = Date.now();
          const finished = session.endsAt <= now;
          begin({
            ...session,
            startedAt: finished ? now : session.startedAt,
            endsAt: (finished ? now : session.endsAt) + minutes * 60_000,
          });
        },
        stop: () => {
          const { session } = get();
          if (!session) return;
          set({ session: null });
          void cancelFocusEnd(session.userId);
        },
        stopFor: (todoId) => {
          if (get().session?.todoId === todoId) get().stop();
        },
      };
    },
    {
      name: 'focus-session',
      storage: createJSONStorage(() => AsyncStorage),
      partialize: ({ session }) => ({ session }),
    }
  )
);
