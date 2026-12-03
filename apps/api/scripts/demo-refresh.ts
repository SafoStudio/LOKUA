import 'dotenv/config';
import { Client } from 'pg';
import { assertDemoTarget, refreshDemoData } from './demo-data.js';

async function main() {
  const args = process.argv.slice(2);
  if (args.length === 1 && args[0] === '--help') {
    console.log(
      'Usage: pnpm --filter api demo:refresh\nAdds missing current demo scenarios. Existing data is preserved. Local lokua/lokua_test databases only.'
    );
    return;
  }
  if (args.length) throw new Error('Unknown arguments. Use --help.');
  const url = process.env.DATABASE_URL_DIRECT ?? process.env.DATABASE_URL;
  if (!url)
    throw new Error(
      'DATABASE_URL is required. Run from the api package with apps/api/.env configured.'
    );
  assertDemoTarget(url, process.env.NODE_ENV);
  const target = new URL(url);
  console.log(
    `Refreshing demo scenarios on ${target.hostname}:${target.port || '5432'}${target.pathname}`
  );
  const client = new Client({ connectionString: url, connectionTimeoutMillis: 5000 });
  try {
    await client.connect();
    const result = await refreshDemoData(client);
    console.log(
      `Reference date: ${result.referenceDate}. Added: ${result.created.length}. Quota skips: ${result.skipped.length}.`
    );
    for (const event of result.created) console.log(`${event.scenario}: ${event.id}`);
    if (result.skipped.length)
      console.log(`Organizer limit reached for: ${result.skipped.join(', ')}`);
    console.log('Existing events, accounts and passwords were preserved. See README: Demo data.');
  } finally {
    await client.end();
  }
}

main().catch((error: unknown) => {
  // Do not print connection strings or PostgreSQL parameters from errors.
  console.error(error instanceof Error ? error.message : 'Demo refresh failed');
  process.exitCode = 1;
});
