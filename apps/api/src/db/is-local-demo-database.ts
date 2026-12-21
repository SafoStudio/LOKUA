import type { QueryRunner } from 'typeorm';

export function isLocalDemoDatabase(db: QueryRunner) {
  const options = db.connection.options;
  if (process.env.NODE_ENV === 'production' || options.type !== 'postgres' || !options.url)
    return false;
  const target = new URL(options.url);
  return (
    ['localhost', '127.0.0.1', '[::1]'].includes(target.hostname) &&
    ['/lokua', '/lokua_test'].includes(target.pathname)
  );
}
