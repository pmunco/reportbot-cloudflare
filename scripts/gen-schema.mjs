// Regenerates src/schema.js from schema.sql
import fs from 'fs';
const sql = fs.readFileSync(new URL('../schema.sql', import.meta.url), 'utf8').replace(/--[^\n]*/g, '');
const stmts = sql.split(';').map((s) => s.trim()).filter(Boolean);
const js = `// AUTO-GENERATED from schema.sql – tables are created automatically at startup.
// Re-generate after editing schema.sql:  node scripts/gen-schema.mjs
export const SCHEMA = ${JSON.stringify(stmts, null, 2)};

const initialized = new WeakMap();

export async function ensureSchema(DB) {
  if (initialized.has(DB)) return initialized.get(DB);
  const pending = (async () => {
    const tables = SCHEMA.filter(s => /^CREATE TABLE/i.test(s));
    const indexes = SCHEMA.filter(s => /^CREATE (UNIQUE )?INDEX/i.test(s));
    await DB.batch(tables.map(s => DB.prepare(s)));
    await DB.batch(indexes.map(s => DB.prepare(s)));
    for (const stmt of SCHEMA.filter(s => /^ALTER/i.test(s))) {
      const match = stmt.match(/^ALTER TABLE (\\w+) ADD COLUMN (\\w+)/i);
      if (!match) throw new Error('Unsupported migration');
      const [, table, column] = match;
      const hasColumn = async () => (await DB.prepare('PRAGMA table_info(' + table + ')').all()).results.some(c => c.name === column);
      if (!await hasColumn()) {
        try { await DB.prepare(stmt).run(); }
        catch (e) { if (!await hasColumn()) throw e; }
      }
    }
  })();
  initialized.set(DB, pending);
  try { await pending; } catch (e) { initialized.delete(DB); throw e; }
}
`;
fs.writeFileSync(new URL('../src/schema.js', import.meta.url), js);
console.log(stmts.length, 'statements');
