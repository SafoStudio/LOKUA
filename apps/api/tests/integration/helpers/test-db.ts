import 'reflect-metadata';
import { ModerationHistory1795784659678 } from '../../../src/db/migrations/1795784659678-ModerationHistory.js';
import { AddEventSlug1795784659681 } from '../../../src/db/migrations/1795784659681-AddEventSlug.js';
import { ProtectGeodata1795784659677 } from '../../../src/db/migrations/1795784659677-ProtectGeodata.js';
import { ReleaseHiddenReviewPins1795784659676 } from '../../../src/db/migrations/1795784659676-ReleaseHiddenReviewPins.js';
import { HardenDictionaryIdentity1795784659675 } from '../../../src/db/migrations/1795784659675-HardenDictionaryIdentity.js';
import { AddTextModerationCache1795784659674 } from '../../../src/db/migrations/1795784659674-AddTextModerationCache.js';
import { FenceQueuedPasswordResetRequests1795784659669 } from '../../../src/db/migrations/1795784659669-FenceQueuedPasswordResetRequests.js';
import { DeferAuthEmailEligibility1795784659668 } from '../../../src/db/migrations/1795784659668-DeferAuthEmailEligibility.js';
import { ProtectAuditImageReferences1795784659667 } from '../../../src/db/migrations/1795784659667-ProtectAuditImageReferences.js';
import { AddImageLifecycle1795784659666 } from '../../../src/db/migrations/1795784659666-AddImageLifecycle.js';
import { AddAuthEmailOutbox1795784659665 } from '../../../src/db/migrations/1795784659665-AddAuthEmailOutbox.js';
import { DataSource } from 'typeorm';
import {
  UserBlockEntity,
  UserEntity,
  UserInterestEntity,
  UserPhotoEntity
} from '../../../src/modules/users/infrastructure/index.js';
import {
  PasswordCredentialEntity,
  GoogleCredentialEntity,
  PasskeyCredentialEntity,
  PasskeyChallengeEntity,
  EmailVerificationTokenEntity,
  PasswordResetTokenEntity,
  RefreshSessionEntity,
  SecurityEventEntity
} from '../../../src/modules/auth/infrastructure/index.js';
import {
  CategoryEntity,
  CityEntity,
  CountryEntity,
  InterestEntity
} from '../../../src/modules/dictionaries/infrastructure/index.js';
import {
  DiscussionCommentEntity,
  DiscussionCommentQuotaEntity,
  EventLocationSnapshotEntity,
  EventOccurrenceEntity,
  EventParticipationEntity,
  EventReviewEntity,
  EventTagEntity,
  EventEntity,
  TagEntity
} from '../../../src/modules/events/infrastructure/index.js';
import {
  DistrictEntity,
  GeocodingCacheEntity,
  LocationEntity
} from '../../../src/modules/geolocation/infrastructure/index.js';
import {
  AuditLogEntity,
  ReportEntity,
  StatusTransitionEntity
} from '../../../src/modules/moderation/infrastructure/index.js';
import { NotificationEntity } from '../../../src/modules/notifications/infrastructure/index.js';
import { OnboardingStateEntity } from '../../../src/modules/onboarding/infrastructure/index.js';

import { IndexCursorPagination1795784659670 } from '../../../src/db/migrations/1795784659670-IndexCursorPagination.js';
import { IndexLocationMapBounds1795784659671 } from '../../../src/db/migrations/1795784659671-IndexLocationMapBounds.js';
import { IndexModerationQueries1795784659672 } from '../../../src/db/migrations/1795784659672-IndexModerationQueries.js';
import { NarrowOrganizerPaginationIndex1795784659673 } from '../../../src/db/migrations/1795784659673-NarrowOrganizerPaginationIndex.js';
import { InitialSchema1794056977895 } from '../../../src/db/migrations/1794056977895-InitialSchema.js';
import { HardenAuthSessions1795784659656 } from '../../../src/db/migrations/1795784659656-HardenAuthSessions.js';
import { QueueDeletedAccountMedia1795784659657 } from '../../../src/db/migrations/1795784659657-QueueDeletedAccountMedia.js';
import { ProtectLocationPrivacyAndCache1795784659658 } from '../../../src/db/migrations/1795784659658-ProtectLocationPrivacyAndCache.js';
import { StabilizeEventInterestMatching1795784659659 } from '../../../src/db/migrations/1795784659659-StabilizeEventInterestMatching.js';
import { OptimizeNotificationDeliveryAndEventSearch1795784659660 } from '../../../src/db/migrations/1795784659660-OptimizeNotificationDeliveryAndEventSearch.js';
import { AddAssistantGenerationSlots1795784659661 } from '../../../src/db/migrations/1795784659661-AddAssistantGenerationSlots.js';
import { HardenPasskeyChallenges1795784659662 } from '../../../src/db/migrations/1795784659662-HardenPasskeyChallenges.js';
import { IndexAuthTokenExpiry1795784659663 } from '../../../src/db/migrations/1795784659663-IndexAuthTokenExpiry.js';
import { RequireEmailFirstSignup1795784659664 } from '../../../src/db/migrations/1795784659664-RequireEmailFirstSignup.js';
import { FullSchema1794817225368 } from '../../../src/db/migrations/1794817225368-FullSchema.js';
import { SeedDictionaries1794817300000 } from '../../../src/db/migrations/1794817300000-SeedDictionaries.js';
import { AddOnboardingSchema1794923437553 } from '../../../src/db/migrations/1794923437553-AddOnboardingSchema.js';

import { SeedEventsData1795000000000 } from '../../../src/db/migrations/1795000000000-SeedEventsData.js';

import { TrackApprovedEventParticipants1795010000000 } from '../../../src/db/migrations/1795010000000-TrackApprovedEventParticipants.js';
import { AddDiscussionCommentQuotas1795020000000 } from '../../../src/db/migrations/1795020000000-AddDiscussionCommentQuotas.js';
import { AddNotificationDelivery1795030000000 } from '../../../src/db/migrations/1795030000000-AddNotificationDelivery.js';
import { SeedKyivDistricts1795040000000 } from '../../../src/db/migrations/1795040000000-SeedKyivDistricts.js';
import { TrackParticipationEntryMode1795784659655 } from '../../../src/db/migrations/1795784659655-TrackParticipationEntryMode.js';

export const TEST_DATABASE_URL =
  process.env.TEST_DATABASE_URL ?? 'postgres://lokua:lokua@localhost:5433/lokua_test';

export function createTestDataSource(url: string = TEST_DATABASE_URL): DataSource {
  const parsed = new URL(url);
  const dbName = parsed.pathname.replace(/^\//, '');

  if (dbName !== 'lokua_test' || !['localhost', '127.0.0.1', '[::1]'].includes(parsed.hostname)) {
    throw new Error(
      'Integration tests require a loopback connection to the dedicated lokua_test database.'
    );
  }

  return new DataSource({
    type: 'postgres',
    url,
    synchronize: false,
    logging: false,

    entities: [
      UserEntity,
      UserBlockEntity,
      UserInterestEntity,
      UserPhotoEntity,

      PasswordCredentialEntity,
      GoogleCredentialEntity,
      PasskeyCredentialEntity,
      PasskeyChallengeEntity,
      EmailVerificationTokenEntity,
      PasswordResetTokenEntity,
      RefreshSessionEntity,
      SecurityEventEntity,

      CategoryEntity,
      CityEntity,
      CountryEntity,
      InterestEntity,

      DiscussionCommentEntity,
      DiscussionCommentQuotaEntity,
      EventLocationSnapshotEntity,
      EventOccurrenceEntity,
      EventParticipationEntity,
      EventReviewEntity,
      EventTagEntity,
      EventEntity,
      TagEntity,

      DistrictEntity,
      GeocodingCacheEntity,
      LocationEntity,

      AuditLogEntity,
      ReportEntity,
      StatusTransitionEntity,

      NotificationEntity,
      OnboardingStateEntity
    ],
    migrations: [
      InitialSchema1794056977895,
      FullSchema1794817225368,
      SeedDictionaries1794817300000,
      AddOnboardingSchema1794923437553,
      SeedEventsData1795000000000,
      TrackApprovedEventParticipants1795010000000,
      AddDiscussionCommentQuotas1795020000000,
      AddNotificationDelivery1795030000000,
      SeedKyivDistricts1795040000000,
      TrackParticipationEntryMode1795784659655,
      HardenAuthSessions1795784659656,
      QueueDeletedAccountMedia1795784659657,
      ProtectLocationPrivacyAndCache1795784659658,
      StabilizeEventInterestMatching1795784659659,
      OptimizeNotificationDeliveryAndEventSearch1795784659660,
      AddAssistantGenerationSlots1795784659661,
      HardenPasskeyChallenges1795784659662,
      IndexAuthTokenExpiry1795784659663,
      RequireEmailFirstSignup1795784659664,
      AddAuthEmailOutbox1795784659665,
      AddImageLifecycle1795784659666,
      ProtectAuditImageReferences1795784659667,
      DeferAuthEmailEligibility1795784659668,
      FenceQueuedPasswordResetRequests1795784659669,
      IndexCursorPagination1795784659670,
      IndexLocationMapBounds1795784659671,
      IndexModerationQueries1795784659672,
      NarrowOrganizerPaginationIndex1795784659673,
      AddTextModerationCache1795784659674,
      HardenDictionaryIdentity1795784659675,
      ReleaseHiddenReviewPins1795784659676,
      ProtectGeodata1795784659677,
      ModerationHistory1795784659678,
      AddEventSlug1795784659681
    ]
  });
}

export async function isDatabaseReachable(dataSource: DataSource): Promise<boolean> {
  try {
    await dataSource.initialize();
    await dataSource.destroy();
    return true;
  } catch {
    return false;
  }
}

export async function clearAllTables(dataSource: DataSource): Promise<void> {
  await dataSource.query(`
    TRUNCATE TABLE
      "auth_email_deliveries",
      "auth_rate_limits",
      "security_events",
      "refresh_sessions",
      "password_reset_tokens",
      "email_verification_tokens",
      "passkey_challenges",
      "passkey_credentials",
      "password_credentials",
      "google_credentials",
      "users"
    CASCADE;
  `);
}
