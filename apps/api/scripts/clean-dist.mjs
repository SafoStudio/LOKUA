import { rm } from 'node:fs/promises';
import { fileURLToPath } from 'node:url';
import { relative, resolve } from 'node:path';

const apiRoot = fileURLToPath(new URL('../', import.meta.url));
const target = resolve(apiRoot, 'dist');
if (relative(apiRoot, target) !== 'dist') throw new Error('Unsafe build output path');
await rm(target, { recursive: true, force: true });
