import type { Repository } from 'typeorm';
import type { UserProfile, UserProfileProvider } from '../../../application/index.js';
import type { UserEntity } from '../entities/user.entity.js';

interface UserProfileRow {
  id: string;
  email: string;
  name: string;
  cityId: string | null;
  onboardingCompleted: boolean;
  createdAt: Date;
  avatarUrl: string | null;
  photoUrls: string[];
  interestIds: string[] | null;
  status: UserProfile['status'];
  birthDate: string | null;
  bio: string | null;
  languages: string[] | null;
  socialLinks: Record<string, string> | null;
}

const SQL = `
  SELECT
    u.id,
    u.email,
    u.name,
    u.status,
    to_char(u.birth_date, 'YYYY-MM-DD') AS "birthDate",
    u.bio,
    u.languages,
    u.social_links AS "socialLinks",
    u.city_id AS "cityId",
    u.onboarding_completed AS "onboardingCompleted",
    u.created_at AS "createdAt",
    photo.urls[1] AS "avatarUrl",
    photo.urls AS "photoUrls",
    interests.ids AS "interestIds"
  FROM users u
  LEFT JOIN LATERAL (
    SELECT ARRAY(
      SELECT p.url FROM user_photos p WHERE p.user_id = u.id
      ORDER BY p.is_primary DESC, p.order_num ASC, p.created_at ASC, p.id ASC
      LIMIT 3
    ) AS urls
  ) photo ON TRUE
  LEFT JOIN LATERAL (
    SELECT array_agg(ui.interest_id) AS ids
    FROM user_interests ui
    WHERE ui.user_id = u.id
  ) interests ON TRUE
  WHERE u.id = ANY($1::uuid[])
`;

export class UserProfileProviderAdapter implements UserProfileProvider {
  constructor(private readonly repo: Repository<UserEntity>) {}

  async findByUserId(userId: string): Promise<UserProfile | null> {
    return (await this.findByUserIds([userId])).get(userId) ?? null;
  }

  async findByUserIds(userIds: readonly string[]): Promise<Map<string, UserProfile>> {
    if (userIds.length === 0) return new Map();
    const rows = await this.repo.manager.query<UserProfileRow[]>(SQL, [[...new Set(userIds)]]);
    const profiles = new Map(rows.map((row) => [row.id, this.toProfile(row)]));
    return new Map(
      [...new Set(userIds)].flatMap((id) => {
        const profile = profiles.get(id.toLowerCase());
        return profile ? [[id, profile] as const] : [];
      })
    );
  }

  private toProfile(row: UserProfileRow): UserProfile {
    return {
      id: row.id,
      email: row.email,
      name: row.name,
      status: row.status,
      birthDate: row.birthDate ? new Date(`${row.birthDate}T00:00:00Z`) : null,
      bio: row.bio,
      languages: row.languages,
      socialLinks: row.socialLinks,
      avatarUrl: row.avatarUrl,
      photoUrls: row.photoUrls,
      cityId: row.cityId,
      interestIds: row.interestIds ?? [],
      onboardingCompleted: row.onboardingCompleted,
      createdAt: row.createdAt
    };
  }
}
