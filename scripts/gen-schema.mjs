// Regenerates src/schema.js from schema.sql
import fs from 'fs';
const sql = fs.readFileSync(new URL('../schema.sql', import.meta.url), 'utf8').replace(/--[^\n]*/g, '');
const stmts = sql.split(';').map((s) => s.trim()).filter(Boolean);
const js = `// AUTO-GENERATED from schema.sql – tables are created automatically at startup.
// Re-generate after editing schema.sql:  node scripts/gen-schema.mjs
export const SCHEMA = ${JSON.stringify(stmts, null, 2)};

let ready = false;
let lastTry = 0;

/** Creates missing tables once per Worker instance (idempotent). */
export async function ensureSchema(DB) {
  if (ready) return;
  if (Date.now() - lastTry < 60000) return;   // after a failure retry at most once a minute
  lastTry = Date.now();
  try {
    await DB.batch(SCHEMA.map((s) => DB.prepare(s)));
    ready = true;
  } catch (e) {
    console.error('ensureSchema failed', e);
  }
}
`;
fs.writeFileSync(new URL('../src/schema.js', import.meta.url), js);
console.log(stmts.length, 'statements');
