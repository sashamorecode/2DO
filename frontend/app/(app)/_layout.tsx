import { View } from 'react-native';
import { Tabs, useGlobalSearchParams } from 'expo-router';
import { Users, ListChecks, UserRound, Inbox } from 'lucide-react-native';
import { useSafeAreaInsets } from 'react-native-safe-area-context';
import { colors } from '../../constants/colors';
import { font, space } from '../../constants/layout';
import { AnimatedTabIcon } from '../../components/ui/AnimatedTabIcon';
import { BackButton } from '../../components/ui/BackButton';
import { CommitBadge } from '../../components/ui/CommitBadge';
import { DetailMotion, useContainerTransform } from '../../components/ui/ContainerTransform';
import { useTodoReminderSync } from '../../hooks/useTodoReminderSync';
import { useDynamicAppIcon } from '../../hooks/useDynamicAppIcon';
import { useReducedMotion } from '../../hooks/useReducedMotion';
import { useInboxCount } from '../../hooks/useInboxCount';
import { gentleDuration, navEaseOut } from '../../constants/motion';

function BackToTask() {
  const { todoId } = useGlobalSearchParams<{ todoId?: string }>();
  return todoId ? <BackButton to={`/(app)/todo/${todoId}`} label="Back to task" /> : <BackButton to="/(app)" label="Back to tasks" />;
}

export default function AppLayout() {
  useTodoReminderSync();
  useDynamicAppIcon();
  const inboxCount = useInboxCount();
  const reducedMotion = useReducedMotion();
  // Detail routes are hidden tabs, which cut by default; a short fade keeps
  // open/back from teleporting without slowing a tens-per-day path.
  const detailFade = (duration: number) => ({
    animation: 'fade' as const,
    transitionSpec: {
      animation: 'timing' as const,
      config: { duration: reducedMotion ? gentleDuration : duration, easing: navEaseOut },
    },
  });
  const backToTasks = { headerLeft: () => <BackButton to="/(app)" label="Back to tasks" /> };
  // Edge-to-edge Android draws behind the system navigation bar. Add its
  // inset to the tab bar height/padding so the tab buttons stay tappable.
  const insets = useSafeAreaInsets();
  const tabBarHeight = 58 + insets.bottom;
  const { flight, overlay } = useContainerTransform(tabBarHeight);
  return (
    <View style={{ flex: 1, backgroundColor: colors.bg }}>
      <Tabs
        initialRouteName="index"
        screenLayout={({ route, children }) => (
          <DetailMotion.Provider value={flight?.detail === route.name ? flight.motion : null}>
            {children}
          </DetailMotion.Provider>
        )}
        screenOptions={({ route }) => ({
          ...(flight?.detail === route.name && { sceneStyleInterpolator: () => ({ sceneStyle: flight.detailStyle }) }),
          tabBarHideOnKeyboard: true,
          tabBarStyle: {
            backgroundColor: colors.surface,
            borderTopColor: colors.border,
            borderTopWidth: 1,
            height: tabBarHeight,
            paddingBottom: insets.bottom,
            paddingTop: space.xs,
          },
          tabBarActiveTintColor: colors.accent,
          tabBarInactiveTintColor: colors.textDim,
          tabBarLabelStyle: { fontSize: font.badge, fontWeight: '700' },
          // On web even the inactive tabs are behind the list. Only the two
          // interpolated scenes should be visible through each other.
          sceneStyle: { backgroundColor: colors.bg, opacity: flight ? 0 : 1 },
          headerStyle: { backgroundColor: colors.bg },
          headerTintColor: colors.text,
          headerTitleStyle: { fontWeight: '800', fontSize: font.heading },
          headerShadowVisible: false,
        })}
      >
        <Tabs.Screen
          name="index"
          options={{
            title: 'Tasks',
            headerShown: false,
            // A tab without an animation is removed at once. Holding the list still
            // underneath lets the next screen fade in over it.
            animation: 'fade',
            sceneStyleInterpolator: () => ({ sceneStyle: flight?.listStyle ?? {} }),
            // Keep both scenes attached for the whole native motion.
            transitionSpec: { animation: 'timing', config: { duration: flight ? 500 : gentleDuration } },
            tabBarIcon: ({ color, focused }) => (
              <AnimatedTabIcon Icon={ListChecks} color={color} focused={focused} />
            ),
          }}
        />
        <Tabs.Screen
          name="social"
          options={{
            title: 'Social',
            tabBarIcon: ({ color, focused }) => (
              <AnimatedTabIcon Icon={Users} color={color} focused={focused} />
            ),
          }}
        />
        <Tabs.Screen
          name="inbox"
          options={{
            title: 'Inbox',
            tabBarBadge: inboxCount || undefined,
            tabBarBadgeStyle: { backgroundColor: colors.accent, color: colors.onAccent, fontSize: font.badge, fontWeight: '800' },
            headerRight: () => <CommitBadge />,
            tabBarIcon: ({ color, focused }) => (
              <AnimatedTabIcon Icon={Inbox} color={color} focused={focused} />
            ),
          }}
        />
        <Tabs.Screen
          name="profile"
          options={{
            title: 'Profile',
            tabBarIcon: ({ color, focused }) => (
              <AnimatedTabIcon Icon={UserRound} color={color} focused={focused} />
            ),
          }}
        />
        {/* Not lazy: a card fills these in while it is pressed, before they are opened. */}
        <Tabs.Screen name="focus" options={{ href: null, lazy: false, title: 'Focus', headerTitleAlign: 'left', headerTitleContainerStyle: { flex: 1, maxWidth: '100%' }, headerRightContainerStyle: { flexGrow: 0, flexBasis: 'auto' }, ...backToTasks, ...detailFade(160) }} />
        <Tabs.Screen name="todo/new" options={{ href: null, title: 'New Task', ...backToTasks, ...detailFade(160) }} />
        <Tabs.Screen name="todo/[id]" options={{ href: null, lazy: false, title: 'Edit Task', headerTitleAlign: 'left', ...backToTasks, ...detailFade(160) }} />
        <Tabs.Screen name="todo/friend/[id]" options={{ href: null, lazy: false, title: 'Friend Task', ...backToTasks, ...detailFade(160) }} />
        <Tabs.Screen name="body-double/request" options={{ href: null, title: 'Body Double', headerLeft: () => <BackToTask />, ...detailFade(200) }} />
      </Tabs>
      {overlay}
    </View>
  );
}
