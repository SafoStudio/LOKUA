import {
  Entity,
  PrimaryGeneratedColumn,
  Column,
  CreateDateColumn,
  Index,
  ManyToOne,
  JoinColumn
} from 'typeorm';
import type { NotificationTargetType, NotificationType } from '../../../domain/index.js';

@Entity({ name: 'notifications' })
@Index('idx_notifications_is_read', ['recipientId', 'isRead'])
@Index('idx_notifications_recipient_feed', ['recipientId', 'createdAt', 'id'])
@Index('idx_notifications_deduplication', ['deduplicationKey'], { unique: true })
@Index('idx_notifications_email_due', ['emailDueAt', 'id'], {
  where: '"email_due_at" IS NOT NULL AND "email_failed_at" IS NULL'
})
export class NotificationEntity {
  @PrimaryGeneratedColumn('uuid')
  id!: string;

  @Column({ type: 'uuid', name: 'recipient_id' })
  recipientId!: string;

  @ManyToOne('UserEntity', { onDelete: 'CASCADE' })
  @JoinColumn({ name: 'recipient_id' })
  recipient?: unknown;

  @Column({ type: 'varchar', length: 50 })
  type!: NotificationType;

  @Column({ type: 'varchar', length: 50, name: 'target_type' })
  targetType!: NotificationTargetType;

  @Column({ type: 'uuid', name: 'target_id' })
  targetId!: string;

  @Column({ type: 'varchar', length: 255 })
  title!: string;

  @Column({ type: 'text' })
  message!: string;

  @Column({ type: 'boolean', name: 'is_read', default: false })
  isRead!: boolean;

  @Column({ type: 'varchar', length: 180, name: 'deduplication_key', nullable: true })
  deduplicationKey!: string | null;

  @Column({ type: 'timestamptz', name: 'email_due_at', nullable: true })
  emailDueAt!: Date | null;

  @Column({ type: 'integer', name: 'email_attempts', default: 0 })
  emailAttempts!: number;

  @Column({ type: 'timestamptz', name: 'email_failed_at', nullable: true })
  emailFailedAt!: Date | null;

  @Column({ type: 'varchar', length: 80, name: 'email_last_error_code', nullable: true })
  emailLastErrorCode!: string | null;

  @CreateDateColumn({ type: 'timestamptz', name: 'created_at' })
  createdAt!: Date;
}
