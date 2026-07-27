/**
 * tsc only emits JavaScript, so the SQL schema has to be copied into `dist`
 * alongside it for `migrate()` to find after a production build.
 */
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

const serverRoot = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');
const assets = [['src/db/schema.sql', 'dist/db/schema.sql']];

for (const [from, to] of assets) {
  const target = path.join(serverRoot, to);
  fs.mkdirSync(path.dirname(target), { recursive: true });
  fs.copyFileSync(path.join(serverRoot, from), target);
  console.log(`copied ${from} → ${to}`);
}
