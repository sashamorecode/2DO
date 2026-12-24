// Importing expo-notifications on web logs a warning and schedules nothing, so
// the web build leaves it out. Exports mirror the ones notifications.ts offers
// to code shared with web.
export async function ensureNotificationSetup(): Promise<boolean> {
  return false;
}

export async function syncTodoReminders(): Promise<void> {}

export async function cancelUserReminders(): Promise<void> {}

export async function scheduleFocusEnd(): Promise<void> {}

export async function cancelFocusEnd(): Promise<void> {}

export async function presentTestNotification(): Promise<void> {
  throw new Error('Notifications are not available in the browser.');
}
