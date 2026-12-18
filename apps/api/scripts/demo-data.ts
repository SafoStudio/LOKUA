import { randomUUID } from 'node:crypto';
import bcrypt from 'bcryptjs';
import type { Client } from 'pg';
import {
  demoId,
  demoPassword,
  demoScenarios,
  demoSchedule,
  demoUsers,
  scenarioTag
} from './demo-catalog.js';
import type { DemoScenario } from './demo-catalog.js';
import { EVENT_LIMITS } from '../src/modules/events/domain/event-limits.js';

type Database = Pick<Client, 'query'>;
interface City {
  id: string;
  slug: string;
  latitude: number;
  longitude: number;
}

export function assertDemoTarget(url: string, environment: string | undefined): void {
  const target = new URL(url);
  if (
    environment === 'production' ||
    !['postgres:', 'postgresql:'].includes(target.protocol) ||
    !['localhost', '127.0.0.1', '[::1]'].includes(target.hostname) ||
    !['/lokua', '/lokua_test'].includes(target.pathname)
  ) {
    throw new Error(
      'Demo data requires a local lokua or lokua_test database and a non-production environment.'
    );
  }
}

async function ensureUsers(db: Database, now: Date, cities: Map<string, City>) {
  const hash = await bcrypt.hash(demoPassword, 12);
  for (const user of demoUsers) {
    const id = demoId(`user-${user.key}`);
    const email = `${user.key}@lokua.test`;
    const city = cities.get(
      user.key === 'host-lviv' ? 'lviv' : user.key === 'host-odesa' ? 'odesa' : 'kyiv'
    )!;
    await db.query(
      `INSERT INTO users (
      id, email, name, role, status, email_verified, onboarding_completed, birth_date,
      city_id, bio, languages, terms_accepted_at, email_notifications_enabled, created_at, updated_at
    ) VALUES ($1,$2,$3,$4,'ACTIVE',true,true,$5,$6,$7,ARRAY['uk','en'], $8,false,$8,$8)
    ON CONFLICT (id) DO NOTHING`,
      [
        id,
        email,
        user.name,
        user.role,
        `${now.getUTCFullYear() - user.age}-01-01`,
        city.id,
        'Демонстраційний профіль LOKUA',
        now
      ]
    );
    const account = (
      await db.query<{
        email: string;
        role: string;
        status: string;
        email_verified: boolean;
        onboarding_completed: boolean;
        eligible_age: boolean;
      }>(
        `SELECT email, role, status, email_verified, onboarding_completed,
      birth_date <= ($2::date - interval '18 years') AS eligible_age FROM users WHERE id = $1`,
        [id, now]
      )
    ).rows[0];
    if (
      account.email !== email ||
      account.role !== user.role ||
      account.status !== 'ACTIVE' ||
      !account.email_verified ||
      !account.onboarding_completed ||
      (user.role === 'USER' && user.age >= 18 && !account.eligible_age)
    ) {
      throw new Error(
        `Demo account ${email} was changed. Restore its eligibility before refreshing; existing accounts are not overwritten.`
      );
    }
    await db.query(
      `INSERT INTO password_credentials (id,user_id,password_hash,created_at,updated_at)
      VALUES ($1,$2,$3,$4,$4) ON CONFLICT (user_id) DO NOTHING`,
      [demoId(`password-${user.key}`), id, hash, now]
    );
    // Add interests without removing choices made manually.
    await db.query(
      `INSERT INTO user_interests (user_id,interest_id)
      SELECT $1,id FROM interests WHERE is_active AND feed_key IN ('біг','настільні ігри','книги','кава')
      ON CONFLICT DO NOTHING`,
      [id]
    );
  }
}

function statusFor(scenario: DemoScenario) {
  if (scenario.timing === 'draft') return 'DRAFT';
  if (scenario.cancelled) return 'CANCELLED';
  if (['yesterday', 'three-days', 'ten-days'].includes(scenario.timing)) return 'COMPLETED';
  return scenario.full ? 'FULL' : 'PUBLISHED';
}

async function hasCurrentExample(
  db: Database,
  scenario: DemoScenario,
  organizerId: string,
  now: Date
) {
  let timing: string;
  if (scenario.timing === 'draft' || scenario.cancelled) timing = 'true';
  else if (scenario.timing === 'ongoing')
    timing = 'event.first_starts_at <= $4 AND event.first_ends_at > $4';
  else if (scenario.timing === 'yesterday')
    timing =
      "event.first_ends_at <= $4 AND event.first_ends_at > $4::timestamptz - interval '2 days'";
  else if (scenario.timing === 'three-days')
    timing =
      "event.first_ends_at <= $4::timestamptz - interval '1 day' AND event.first_ends_at > $4::timestamptz - interval '7 days'";
  else if (scenario.timing === 'ten-days')
    timing = "event.first_ends_at <= $4::timestamptz - interval '7 days'";
  else timing = "event.first_starts_at >= $4::timestamptz + interval '1 hour'";
  // Bind now even for timeless scenarios; PostgreSQL must infer a type for every parameter.
  const result = await db.query(
    `SELECT 1 FROM events event
    JOIN event_tags link ON link.event_id = event.id JOIN tags tag ON tag.id = link.tag_id
    WHERE event.organizer_id = $1 AND tag.name = $2 AND event.status = $3
      AND event.is_hidden_by_admin = $5 AND $4::timestamptz IS NOT NULL AND (${timing}) LIMIT 1`,
    [organizerId, scenarioTag(scenario), statusFor(scenario), now, scenario.hidden ?? false]
  );
  return result.rows.length > 0;
}

// Meeting points for fictional demo events. Public positions follow the district/city policy.
function demoVenue(scenario: DemoScenario): [string, string, number, number] {
  if (scenario.city === 'lviv') {
    if (scenario.key === 'lviv-art')
      return ['Парк Івана Франка', 'Львів, вул. Університетська', 24.0206, 49.8393];
    return ['Площа Ринок', 'Львів, площа Ринок', 24.0316, 49.8419];
  }
  if (scenario.city === 'odesa') {
    if (scenario.key === 'odesa-yoga')
      return ['Ланжерон', 'Одеса, набережна Ланжерон', 30.7652, 46.4759];
    return ['Міський сад', 'Одеса, вул. Дерибасівська', 30.7338, 46.4854];
  }
  if (['weekend', 'kyiv-books'].includes(scenario.key))
    return ['Контрактова площа', 'Київ, Контрактова площа', 30.5176, 50.4648];
  if (scenario.key === 'run')
    return ['Оболонська набережна', 'Київ, Оболонська набережна', 30.5214, 50.5008];
  if (scenario.key === 'full')
    return ['Маріїнський парк', 'Київ, вул. Михайла Грушевського', 30.5375, 50.4475];
  return ['Парк Тараса Шевченка', 'Київ, вул. Терещенківська', 30.5122, 50.4415];
}

async function prepareVenue(db: Database, scenario: DemoScenario, city: City) {
  const [name, address, longitude, latitude] = demoVenue(scenario);
  const {
    rows: [area]
  } = await db.query<{ district_id: string | null; public_point: string }>(
    `SELECT district.id AS district_id, COALESCE(district.center,
      ST_SetSRID(ST_MakePoint(c.longitude,c.latitude),4326)::geography)::text AS public_point
     FROM cities c LEFT JOIN districts district ON district.id = (
       SELECT id FROM districts WHERE city_id=c.id AND ST_Covers(boundary::geometry,
         ST_SetSRID(ST_MakePoint($2,$3),4326)) ORDER BY id LIMIT 1
     ) WHERE c.id=$1`,
    [city.id, longitude, latitude]
  );
  const venue = { name, address, longitude, latitude, ...area };
  // Repair only the old seeder's placeholders, keeping event and location IDs intact.
  await db.query(
    `WITH repaired AS (
      UPDATE locations l SET name=$1,address=$2,coordinates=ST_SetSRID(ST_MakePoint($3,$4),4326)::geography,
        district_id=$5,public_coordinates=$6::geography,updated_at=now()
      FROM events e WHERE e.primary_location_id=l.id AND l.city_id=$7 AND l.created_by=$8
        AND e.organizer_id=$8 AND l.address='Демонстраційна адреса, не реальне місце зустрічі'
        AND l.name LIKE 'Демо: %' AND EXISTS (SELECT 1 FROM event_tags et JOIN tags t ON t.id=et.tag_id
          WHERE et.event_id=e.id AND t.name=$9)
      RETURNING l.*,e.id AS event_id
    ) UPDATE event_location_snapshot s SET name=r.name,address=r.address,coordinates=r.coordinates,
        public_coordinates=r.public_coordinates,district_id=r.district_id
      FROM repaired r WHERE s.event_id=r.event_id AND s.location_id=r.id
        AND s.address='Демонстраційна адреса, не реальне місце зустрічі'`,
    [
      name,
      address,
      longitude,
      latitude,
      area.district_id,
      area.public_point,
      city.id,
      demoId(`user-host-${scenario.city}`),
      scenarioTag(scenario)
    ]
  );
  return venue;
}

async function addScenario(
  db: Database,
  scenario: DemoScenario,
  city: City,
  categoryId: string,
  venue: Awaited<ReturnType<typeof prepareVenue>> | null,
  now: Date
) {
  const eventId = randomUUID();
  const organizerId = demoId(`user-host-${scenario.city}`);
  const { start, end } = demoSchedule(scenario, now);
  const status = statusFor(scenario);
  const locationId = scenario.online ? null : randomUUID();
  const createdAt = start && start < now ? new Date(start.getTime() - 7 * 86_400_000) : now;
  if (locationId && venue) {
    await db.query(
      `INSERT INTO locations (
      id,name,address,city_id,country_code,coordinates,public_coordinates,provider,created_by,is_private,created_at,updated_at,district_id
    ) VALUES ($1,$2,$3,$4,'UA',ST_SetSRID(ST_MakePoint($5,$6),4326)::geography,
      $9::geography,'manual',$7,true,$8,$8,$10)`,
      [
        locationId,
        venue.name,
        venue.address,
        city.id,
        venue.longitude,
        venue.latitude,
        organizerId,
        createdAt,
        venue.public_point,
        venue.district_id
      ]
    );
  }
  await db.query(
    `INSERT INTO events (
    id,organizer_id,title,category_id,description,format,primary_location_id,online_url,
    hide_exact_address,capacity_limit,participation_mode,age_restriction,is_free,price_text,
    status,cancellation_reason,is_hidden_by_admin,first_starts_at,first_ends_at,timezone,
    published_at,has_approved_participants,created_at,updated_at
  ) VALUES ($1,$2,$3,$4,$5,$6,$7,$8,true,$9,$10,$11,$12,$13,$14,$15,$16,$17,$18,'Europe/Kyiv',$19,$20,$21,$22)`,
    [
      eventId,
      organizerId,
      scenario.title,
      categoryId,
      scenario.description ??
        `Збираємо невелику компанію за інтересом «${scenario.interest}». Познайомимося на початку зустрічі, тож можна приходити самому чи самій.`,
      scenario.online ? 'ONLINE' : 'OFFLINE',
      locationId,
      scenario.online ? `https://example.com/lokua-demo/${scenario.key}` : null,
      scenario.full ? 2 : scenario.key === 'month' ? null : 12,
      scenario.request ? 'REQUEST' : 'FREE',
      scenario.age ?? 'ALL',
      !scenario.paid,
      scenario.paid ? '200 грн' : null,
      status,
      scenario.cancelled ? 'Демонстраційна причина: зміна планів організатора' : null,
      scenario.hidden ?? false,
      start,
      end,
      status === 'DRAFT' ? null : createdAt,
      status !== 'DRAFT',
      createdAt,
      now
    ]
  );
  if (start) {
    await db.query(
      `INSERT INTO event_occurrences (event_id,location_id,starts_at,ends_at,timezone,status,created_at,updated_at)
      VALUES ($1,$2,$3,$4,'Europe/Kyiv',$5,$6,$7)`,
      [
        eventId,
        locationId,
        start,
        end,
        status === 'PUBLISHED' ? 'SCHEDULED' : status,
        createdAt,
        now
      ]
    );
  }
  if (locationId && status !== 'DRAFT') {
    await db.query(
      `INSERT INTO event_location_snapshot (
      event_id,location_id,city_id,district_id,country_code,name,address,coordinates,public_coordinates,snapshot_at
    ) SELECT $1,id,city_id,district_id,country_code,name,address,coordinates,public_coordinates,$3 FROM locations WHERE id = $2`,
      [eventId, locationId, createdAt]
    );
  }
  for (const name of [scenarioTag(scenario), scenario.interest]) {
    await db.query('INSERT INTO tags (name) VALUES ($1) ON CONFLICT (name) DO NOTHING', [name]);
    await db.query(
      `INSERT INTO event_tags (event_id,tag_id) SELECT $1,id FROM tags WHERE name = $2`,
      [eventId, name]
    );
  }
  if (status !== 'DRAFT')
    await addInteractions(db, scenario, eventId, organizerId, status, start!, end!, now, createdAt);
  return eventId;
}

async function addInteractions(
  db: Database,
  scenario: DemoScenario,
  eventId: string,
  organizerId: string,
  status: string,
  start: Date,
  end: Date,
  now: Date,
  createdAt: Date
) {
  const participants = status === 'COMPLETED' ? ['user', 'anna', 'bohdan'] : ['user', 'anna'];
  for (const key of participants) {
    const participationStatus =
      key === 'anna' && scenario.request && !scenario.full ? 'PENDING' : 'APPROVED';
    await db.query(
      `INSERT INTO event_participations (
      event_id,user_id,status,entry_mode,application_message,status_updated_at,created_at,updated_at
    ) VALUES ($1,$2,$3,$4,$5,$6,$6,$6)`,
      [
        eventId,
        demoId(`user-${key}`),
        participationStatus,
        scenario.request ? 'REQUEST' : 'FREE',
        scenario.request ? 'Хочу приєднатися до зустрічі!' : null,
        createdAt
      ]
    );
  }
  if (scenario.request) {
    await db.query(
      `INSERT INTO event_participations (event_id,user_id,status,entry_mode,application_message,status_updated_at,created_at,updated_at)
      VALUES ($1,$2,'REJECTED','REQUEST','Демонстраційна відхилена заявка',$3,$3,$3)`,
      [eventId, demoId('user-bohdan'), createdAt]
    );
  }
  if (scenario.key === 'lviv-coffee') {
    await db.query(
      `INSERT INTO event_participations (event_id,user_id,status,entry_mode,status_updated_at,created_at,updated_at)
      VALUES ($1,$2,'CANCELLED_BY_USER','FREE',$3,$3,$3)`,
      [eventId, demoId('user-bohdan'), createdAt]
    );
  }
  const rootId = randomUUID();
  await db.query(
    `INSERT INTO discussion_comments (id,event_id,author_id,text,is_archived,created_at,updated_at)
    VALUES ($1,$2,$3,'Чи потрібно щось узяти із собою?',$4,$5,$5)`,
    [
      rootId,
      eventId,
      demoId('user-user'),
      status === 'COMPLETED',
      new Date(Math.min(now.getTime(), start.getTime() - 3_600_000))
    ]
  );
  await db.query(
    `INSERT INTO discussion_comments (event_id,author_id,parent_id,text,is_archived,created_at,updated_at)
    VALUES ($1,$2,$3,'Достатньо гарного настрою. До зустрічі!',$4,$5,$5)`,
    [
      eventId,
      organizerId,
      rootId,
      status === 'COMPLETED',
      new Date(Math.min(now.getTime(), start.getTime() - 1_800_000))
    ]
  );
  if (status === 'COMPLETED') {
    for (const [index, key] of participants.entries()) {
      const reviewedAt = new Date(end.getTime() + 3_600_000);
      await db.query(
        `INSERT INTO event_reviews (
        event_id,author_id,rating,text,organizer_reply,organizer_reply_at,is_pinned,created_at,updated_at
      ) VALUES ($1,$2,$3,$4,$5,$6,
        ($7 AND (SELECT count(*) FROM event_reviews review JOIN events event ON event.id = review.event_id
          WHERE event.organizer_id = $9 AND review.is_pinned) < $10),$8,$8)`,
        [
          eventId,
          demoId(`user-${key}`),
          index === 2 ? 4 : 5,
          'Дякую за цікаву зустріч!',
          index === 0 ? 'Дякую за відгук!' : null,
          index === 0 ? reviewedAt : null,
          index === 0,
          reviewedAt,
          organizerId,
          EVENT_LIMITS.pinnedReviews
        ]
      );
    }
  }
  await db.query(
    `INSERT INTO notifications (recipient_id,type,target_type,target_id,title,message,is_read,created_at)
    VALUES ($1,$4,'EVENT',$2,'Демосповіщення','Нова участь у вашій події',false,$3)`,
    [organizerId, eventId, now, scenario.request ? 'NEW_APPLICATION' : 'FREE_PARTICIPATION']
  );
  if (scenario.hidden) {
    await db.query(
      `INSERT INTO reports (reporter_id,object_type,object_id,reason,text,status,created_at,updated_at)
      VALUES ($1,'EVENT',$2,'SPAM','Демонстраційна скарга для перевірки модерації','NEW',$3,$3)`,
      [demoId('user-user'), eventId, now]
    );
  }
}

// Existing event history and participation records retain their IDs.
export async function refreshDemoData(db: Database, now = new Date()) {
  if (!Number.isFinite(now.getTime())) throw new Error('Invalid demo reference date');
  await db.query('BEGIN');
  try {
    await db.query("SELECT pg_advisory_xact_lock(hashtext('lokua-demo-refresh'))");
    const cities = new Map(
      (
        await db.query<City>(`SELECT id,slug,latitude,longitude FROM cities
      WHERE country_code = 'UA' AND is_active AND slug IN ('kyiv','lviv','odesa')`)
      ).rows.map((city) => [city.slug, city])
    );
    const categories = new Map(
      (
        await db.query<{ id: string; slug: string }>(
          'SELECT id,slug FROM categories WHERE is_active'
        )
      ).rows.map((category) => [category.slug, category.id])
    );
    if (cities.size !== 3 || demoScenarios.some((scenario) => !categories.has(scenario.category))) {
      throw new Error(
        'Demo dictionaries are missing or inactive. Apply migrations and check the cities/categories first.'
      );
    }
    await ensureUsers(db, now, cities);
    const created: { scenario: string; id: string }[] = [];
    const skipped: string[] = [];
    for (const scenario of demoScenarios) {
      const organizerId = demoId(`user-host-${scenario.city}`);
      await db.query('SELECT pg_advisory_xact_lock(hashtext($1),hashtext($2))', [
        'events-organizer',
        organizerId
      ]);
      const venue = scenario.online
        ? null
        : await prepareVenue(db, scenario, cities.get(scenario.city)!);
      if (await hasCurrentExample(db, scenario, organizerId, now)) {
        if (scenario.description) {
          await db.query(
            `UPDATE events e SET description = $1
             WHERE organizer_id = $2 AND first_starts_at > $3
             AND description = 'Демонстраційна подія для перевірки LOKUA. Адреса та посилання є прикладами.'
             AND EXISTS (SELECT 1 FROM event_tags et JOIN tags t ON t.id = et.tag_id
                         WHERE et.event_id = e.id AND t.name = $4)`,
            [scenario.description, organizerId, now, scenarioTag(scenario)]
          );
        }
        continue;
      }
      const { start } = demoSchedule(scenario, now);
      if (['PUBLISHED', 'FULL'].includes(statusFor(scenario)) && start && start > now) {
        const count = (
          await db.query<{ count: number }>(
            `SELECT count(*)::int AS count FROM events
          WHERE organizer_id = $1 AND status IN ('PUBLISHED','FULL') AND first_starts_at > $2`,
            [organizerId, now]
          )
        ).rows[0].count;
        if (count >= EVENT_LIMITS.upcomingPerOrganizer) {
          skipped.push(scenario.key);
          continue;
        }
      }
      created.push({
        scenario: scenario.key,
        id: await addScenario(
          db,
          scenario,
          cities.get(scenario.city)!,
          categories.get(scenario.category)!,
          venue,
          now
        )
      });
    }
    await db.query('COMMIT');
    return { created, skipped, referenceDate: now.toISOString() };
  } catch (error) {
    await db.query('ROLLBACK');
    throw error;
  }
}
