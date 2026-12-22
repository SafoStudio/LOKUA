import type { NotificationTargetType, NotificationType } from '../../domain/index.js';

export interface NotificationRecord {
  id: string;
  type: NotificationType;
  targetType: NotificationTargetType;
  targetId: string;
  eventSlug: string | null;
  title: string;
  message: string;
  isRead: boolean;
  createdAt: Date;
}

export interface NotificationPreferences {
  emailEnabled: boolean;
}

export interface NotificationReader {
  list(userId: string, limit: number, cursor?: string): Promise<NotificationRecord[]>;
  countUnread(userId: string): Promise<number>;
  getPreferences(userId: string): Promise<NotificationPreferences | undefined>;
  setPreferences(
    userId: string,
    emailEnabled: boolean
  ): Promise<NotificationPreferences | undefined>;
  markRead(userId: string, id: string): Promise<boolean>;
}
