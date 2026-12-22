import { apiClient } from "./client";

export interface AppNotification {
  id: string;
  type: "credentials" | "info";
  title: string;
  body: string;
  url: string;
  read: boolean;
  createdAt: string;
}

export interface NotificationFeed {
  unread: number;
  pushDevices: number;
  items: AppNotification[];
}

export function getNotifications(): Promise<NotificationFeed> {
  return apiClient<NotificationFeed>("/notifications");
}

export function markNotificationsRead(): Promise<{ success: boolean }> {
  return apiClient<{ success: boolean }>("/notifications/read", { method: "POST", body: JSON.stringify({}) });
}

export function getPushKey(): Promise<{ enabled: boolean; publicKey: string }> {
  return apiClient<{ enabled: boolean; publicKey: string }>("/notifications/push/key");
}

export function savePushSubscription(subscription: PushSubscriptionJSON): Promise<{ success: boolean }> {
  return apiClient<{ success: boolean }>("/notifications/push/subscribe", {
    method: "POST",
    body: JSON.stringify({ subscription }),
  });
}

export function removePushSubscription(endpoint: string): Promise<{ success: boolean }> {
  return apiClient<{ success: boolean }>("/notifications/push/unsubscribe", {
    method: "POST",
    body: JSON.stringify({ endpoint }),
  });
}
