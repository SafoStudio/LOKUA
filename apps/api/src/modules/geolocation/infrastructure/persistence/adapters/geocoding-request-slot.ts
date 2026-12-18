import type { DataSource } from 'typeorm';

export async function reserveGeocodingSlot(
  dataSource: DataSource,
  intervalMs = 1000
): Promise<boolean> {
  const rows = await dataSource.query<{ id: boolean }[]>(
    `INSERT INTO geocoding_request_slot (id, next_request_at)
     VALUES (true, clock_timestamp() + $1 * interval '1 millisecond')
     ON CONFLICT (id) DO UPDATE SET next_request_at = clock_timestamp() + $1 * interval '1 millisecond'
     WHERE geocoding_request_slot.next_request_at <= clock_timestamp()
     RETURNING id`,
    [intervalMs]
  );
  return rows.length === 1;
}
