import { useCallback, useEffect, useState } from 'react';
import { api } from '../services/api';

// Unread notifications for the tab badge, in buyer and seller mode.
// shortcut: badge refreshes on tab/screen change only; add polling or push if users need live counts.
export function useUnreadCount() {
  const [unreadCount, setUnreadCount] = useState(0);
  const refreshUnread = useCallback(() => {
    api.myNotifications().then(({ data }) => setUnreadCount(data.unreadCount)).catch(() => {});
  }, []);
  useEffect(refreshUnread, [refreshUnread]);
  return { unreadCount, refreshUnread };
}
