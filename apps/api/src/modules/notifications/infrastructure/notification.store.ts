import type { DataSource, Repository } from 'typeorm';
import { IsNull } from 'typeorm';
import { logger, toEntityManager } from '../../../common/index.js';
import type { TransactionContext } from '../../../common/index.js';
import { notificationCopy } from '../notification-copy.js';
import type { NotificationInput, NotificationPublisher } from '../index.js';
import type {
  NotificationPreferences,
  NotificationReader,
  NotificationRecord
} from '../application/index.js';
import { NotificationEntity } from './index.js';
import { safeError } from '../../../common/safe-error.js';

export type NotificationEmailSender = (email: {
  to: string;
  title: string;
  message: string;
}) => Promise<void>;

interface DeliveryRow {
  id: string;
  type: keyof typeof notificationCopy;
  title: string;
  message: string;
  email: string;
  statusEmailAllowed: boolean;
  allowed: boolean;
  attempts: number;
  recipientId: string;
  deletionRequestedAt: Date | null;
}

const maxDeliveryAttempts = 8;
const deliveryBatchSize = 5;

function getDeliveryErrorCode(error: unknown): string {
  const safe = safeError(error);
  return safe.code ?? safe.type;
}

function visibleTarget(table: 'notification' | 'notifications'): string {
  return `(${table}.target_type <> 'EVENT' OR EXISTS (
    SELECT 1 FROM events event
    WHERE event.id = ${table}.target_id AND NOT event.is_hidden_by_admin
  ))`;
}

export type AccountRecoveryLink = (userId: string, requestedAt: Date) => Promise<string>;

export class NotificationStore implements NotificationPublisher, NotificationReader {
  private readonly repository: Repository<NotificationEntity>;

  constructor(
    private readonly dataSource: DataSource,
    private readonly sendEmail: NotificationEmailSender,
    private readonly accountRecoveryLink?: AccountRecoveryLink,
    private readonly clock: () => Date = () => new Date()
  ) {
    this.repository = dataSource.getRepository(NotificationEntity);
  }

  async publish(tx: TransactionContext, ...notifications: NotificationInput[]) {
    if (notifications.length === 0) return;
    const now = this.clock();
    const values = notifications.map((notification) => {
      const copy = notificationCopy[notification.type];
      const message = [
        copy.message,
        notification.eventTitle ? `Подія: ${notification.eventTitle}` : null,
        notification.reason ? `Причина: ${notification.reason}` : null
      ]
        .filter(Boolean)
        .join('\n');
      return {
        type: notification.type,
        targetType: notification.targetType,
        targetId: notification.targetId,
        recipientId: notification.recipientId,
        deduplicationKey: notification.deduplicationKey ?? null,
        title: copy.title,
        message,
        emailDueAt: copy.email ? now : null
      };
    });
    const manager = toEntityManager(tx);
    for (let offset = 0; offset < values.length; offset += 500) {
      await manager
        .createQueryBuilder()
        .insert()
        .into(NotificationEntity)
        .values(values.slice(offset, offset + 500))
        .orIgnore()
        .execute();
    }
  }

  list(userId: string, limit: number, cursor?: string): Promise<NotificationRecord[]> {
    const builder = this.repository
      .createQueryBuilder('notification')
      .select('notification.id', 'id')
      .addSelect('notification.type', 'type')
      .addSelect('notification.targetType', 'targetType')
      .addSelect('notification.targetId', 'targetId')
      .addSelect(
        "(SELECT event.slug FROM events event WHERE notification.target_type = 'EVENT' AND event.id = notification.target_id)",
        'eventSlug'
      )
      .addSelect('notification.title', 'title')
      .addSelect('notification.message', 'message')
      .addSelect('notification.isRead', 'isRead')
      .addSelect('notification.createdAt', 'createdAt')
      .where('notification.recipient_id = :userId', { userId })
      .andWhere(visibleTarget('notification'))
      .orderBy('notification.createdAt', 'DESC')
      .addOrderBy('notification.id', 'DESC')
      .limit(limit);
    if (cursor) {
      builder.andWhere(
        `(notification.created_at, notification.id) < (
           SELECT anchor.created_at, anchor.id FROM notifications anchor
           WHERE anchor.id = :cursor AND anchor.recipient_id = :userId
         )`,
        { cursor }
      );
    }
    return builder.getRawMany<NotificationRecord>();
  }

  countUnread(userId: string): Promise<number> {
    return this.repository
      .createQueryBuilder('notification')
      .where('notification.recipient_id = :userId AND NOT notification.is_read', { userId })
      .andWhere(visibleTarget('notification'))
      .getCount();
  }

  async getPreferences(userId: string): Promise<NotificationPreferences | undefined> {
    const [preferences] = await this.dataSource.query<NotificationPreferences[]>(
      'SELECT email_notifications_enabled AS "emailEnabled" FROM users WHERE id = $1',
      [userId]
    );
    return preferences;
  }

  async setPreferences(
    userId: string,
    emailEnabled: boolean
  ): Promise<NotificationPreferences | undefined> {
    const [preferences] = await this.dataSource.query<NotificationPreferences[]>(
      `WITH updated AS (
         UPDATE users SET email_notifications_enabled = $2 WHERE id = $1
         RETURNING email_notifications_enabled AS "emailEnabled"
       ) SELECT "emailEnabled" FROM updated`,
      [userId, emailEnabled]
    );
    return preferences;
  }

  async markRead(userId: string, id: string): Promise<boolean> {
    const result = await this.repository
      .createQueryBuilder()
      .update()
      .set({ isRead: true })
      .where('id = :id AND recipient_id = :userId', { id, userId })
      .andWhere(visibleTarget('notifications'))
      .execute();
    return Boolean(result.affected);
  }

  async processDelivery(): Promise<boolean> {
    const {
      rows: [row],
      exhausted
    } = await this.claimDeliveries(1);
    if (!row) return exhausted;
    await this.deliver(row);
    return true;
  }

  async processDeliveryBatch(): Promise<boolean> {
    const { rows, exhausted } = await this.claimDeliveries(deliveryBatchSize);
    if (rows.length === 0) return exhausted;
    await Promise.all(rows.map((row) => this.deliver(row)));
    return true;
  }

  private async deliver(row: DeliveryRow): Promise<void> {
    const recoveryRequestedAt =
      row.type === 'ACCOUNT_DELETION_REQUESTED' ? row.deletionRequestedAt : null;
    const canSend = row.type === 'ACCOUNT_STATUS_CHANGED' ? row.statusEmailAllowed : row.allowed;
    let nextAttempt: Date | null = null;
    let failedAt: Date | null = null;
    let lastErrorCode: string | null = null;
    if (
      recoveryRequestedAt ||
      (row.type !== 'ACCOUNT_DELETION_REQUESTED' && notificationCopy[row.type].email && canSend)
    ) {
      try {
        let message = row.message;
        if (recoveryRequestedAt) {
          if (!this.accountRecoveryLink) throw new Error('Account recovery link unavailable');
          const link = await this.accountRecoveryLink(row.recipientId, recoveryRequestedAt);
          message = `${message}\nВідновити акаунт: ${link}`;
        }
        await this.sendEmail({ to: row.email, title: row.title, message });
      } catch (error) {
        const attempt = row.attempts;
        const delay = Math.min(60 * 2 ** (attempt - 1), 3600);
        lastErrorCode = getDeliveryErrorCode(error);
        if (attempt >= maxDeliveryAttempts) {
          failedAt = this.clock();
          logger.warn(
            { notificationId: row.id, attempt, errorCode: lastErrorCode },
            'Notification email retries exhausted'
          );
        } else {
          nextAttempt = new Date(this.clock().getTime() + delay * 1000);
          logger.warn(
            { notificationId: row.id, attempt, errorCode: lastErrorCode },
            'Notification email retry scheduled'
          );
        }
      }
    }

    await this.repository.update(
      { id: row.id, emailAttempts: row.attempts, emailFailedAt: IsNull() },
      { emailDueAt: nextAttempt, emailFailedAt: failedAt, emailLastErrorCode: lastErrorCode }
    );
  }

  private claimDeliveries(limit: number): Promise<{ rows: DeliveryRow[]; exhausted: boolean }> {
    return this.dataSource.transaction(async (manager) => {
      // PostgreSQL time governs leases across workers; the injected clock timestamps publication/retries.
      const rows = await manager.query<DeliveryRow[]>(
        `SELECT notification.id, notification.type, notification.title, notification.message,
                recipient.id AS "recipientId", recipient.email,
                recipient.email_verified
                  AND recipient.status IN ('ACTIVE', 'BLOCKED_TEMPORARY', 'BLOCKED_PERMANENT')
                  AS "statusEmailAllowed",
                CASE WHEN recipient.status = 'PENDING_DELETION'
                  AND recipient.deletion_requested_at > now() - interval '720 hours'
                  AND notification.deduplication_key = concat(
                    'account-deletion:', recipient.id, ':',
                    (extract(epoch FROM recipient.deletion_requested_at) * 1000)::bigint
                  ) THEN recipient.deletion_requested_at
                END AS "deletionRequestedAt",
                recipient.email_notifications_enabled AND recipient.email_verified
                   AND recipient.status = 'ACTIVE'
                   AND ${visibleTarget('notification')}
                   AND (
                     notification.type <> 'EVENT_REMINDER_24H' OR EXISTS (
                       SELECT 1 FROM events event
                       JOIN event_participations participation ON participation.event_id = event.id
                       WHERE event.id = notification.target_id
                         AND event.status IN ('PUBLISHED', 'FULL')
                         AND event.first_starts_at > now()
                         AND participation.user_id = recipient.id AND participation.status = 'APPROVED'
                         AND notification.deduplication_key = concat(
                           'start:', event.id, ':', recipient.id, ':', extract(epoch FROM event.first_starts_at)
                         )
                     )
                   )
                   AS allowed, notification.email_attempts AS attempts
         FROM notifications notification
         JOIN users recipient ON recipient.id = notification.recipient_id
          WHERE notification.email_due_at <= now()
            AND notification.email_failed_at IS NULL
         ORDER BY notification.email_due_at, notification.id
          LIMIT $1 FOR UPDATE OF notification SKIP LOCKED`,
        [limit]
      );
      // Inspect only the locked batch; a separate exhausted-only scan would traverse the pending queue.
      const expiredIds = rows
        .filter((row) => row.attempts >= maxDeliveryAttempts)
        .map((row) => row.id);
      if (expiredIds.length) {
        await manager.query(
          `UPDATE notifications SET email_due_at = NULL, email_failed_at = $2,
             email_last_error_code = 'DELIVERY_LEASE_EXPIRED'
           WHERE id = ANY($1::uuid[])`,
          [expiredIds, this.clock()]
        );
      }
      const claimable = rows.filter((row) => row.attempts < maxDeliveryAttempts);
      const exhausted = expiredIds.length > 0;
      if (claimable.length === 0) return { rows: [], exhausted };

      // A stopped worker leaves these deliveries available again after the lease expires.
      await manager.query(
        `UPDATE notifications
         SET email_due_at = now() + interval '5 minutes', email_attempts = email_attempts + 1
         WHERE id = ANY($1::uuid[])`,
        [claimable.map(({ id }) => id)]
      );
      return {
        rows: claimable.map((row) => ({ ...row, attempts: row.attempts + 1 })),
        exhausted
      };
    });
  }
}
