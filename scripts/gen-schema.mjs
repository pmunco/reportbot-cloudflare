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

    // Existing user profiles predate activity timestamps. Start their retention clock
    // at this additive migration so old rows are not deleted without a known last-use date.
    await DB.prepare("UPDATE users SET last_active_at = CAST(strftime('%s','now') AS INTEGER) WHERE last_active_at IS NULL").run();
    await DB.prepare("UPDATE members SET last_seen_at = CAST(strftime('%s','now') AS INTEGER) WHERE last_seen_at IS NULL").run();

    // Preserve still-active v2.7 translation quotas when moving from the old
    // JSON counters in bot_state to the atomic event table. Stable source keys
    // make this safe if more than one Worker isolate performs the migration.
    const usageMigration = await DB.prepare(
      "SELECT value FROM bot_state WHERE chat_id = 0 AND key = 'translation_usage_legacy_migrated_v272'"
    ).first();
    if (!usageMigration) {
      const cutoff = Date.now() - 86400000;
      const now = Date.now();
      await DB.prepare(
        "INSERT OR IGNORE INTO translation_usage_events (user_id, chat_id, created_at, source_key) " +
        "SELECT CAST(substr(s.key, length('translation_count_') + 1) AS INTEGER), 0, " +
        "CAST(j.value AS INTEGER), 'legacy-user:' || substr(s.key, length('translation_count_') + 1) || ':' || j.key " +
        "FROM bot_state s, json_each(CASE WHEN json_valid(s.value) AND json_type(s.value) = 'array' THEN s.value ELSE '[]' END) j " +
        "WHERE s.chat_id = 0 AND s.key GLOB 'translation_count_[0-9]*' " +
        "AND CAST(j.value AS INTEGER) BETWEEN ? AND ?"
      ).bind(cutoff, now).run();
      await DB.prepare(
        "INSERT OR IGNORE INTO translation_usage_events (user_id, chat_id, created_at, source_key) " +
        "SELECT 0, CAST(substr(s.key, length('translation_count_group_') + 1) AS INTEGER), " +
        "CAST(j.value AS INTEGER), 'legacy-group:' || substr(s.key, length('translation_count_group_') + 1) || ':' || j.key " +
        "FROM bot_state s, json_each(CASE WHEN json_valid(s.value) AND json_type(s.value) = 'array' THEN s.value ELSE '[]' END) j " +
        "WHERE s.chat_id = 0 AND s.key LIKE 'translation_count_group_%' " +
        "AND CAST(j.value AS INTEGER) BETWEEN ? AND ?"
      ).bind(cutoff, now).run();
      await DB.prepare(
        "INSERT OR IGNORE INTO bot_state (chat_id, key, value) " +
        "VALUES (0, 'translation_usage_legacy_migrated_v272', '1')"
      ).run();
    }
  })();
  initialized.set(DB, pending);
  try { await pending; } catch (e) { initialized.delete(DB); throw e; }
}
`;
fs.writeFileSync(new URL('../src/schema.js', import.meta.url), js);
console.log(stmts.length, 'statements');
