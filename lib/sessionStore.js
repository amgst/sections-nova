// Offline access tokens, one per shop. Supabase keeps them across restarts;
// a memory cache in front means the app keeps working (by exchanging a fresh
// token when needed) even when the database is missing or unreachable.
const { Pool } = require('pg');

const connectionString = process.env.SUPABASE_POOLER_URL || process.env.SUPABASE_DIRECT_URL;

const pool = connectionString
  ? new Pool({ connectionString, ssl: { rejectUnauthorized: false } })
  : null;

// An idle client error must not crash the server.
if (pool) pool.on('error', (err) => console.error('Database pool error:', err.code || '', String(err.message).slice(0, 120)));

const memory = new Map();
let ensureTablePromise = null;

function databaseConfigured() {
  return Boolean(pool);
}

function ensureTable() {
  if (!pool) {
    throw new Error('No Supabase connection string configured (SUPABASE_POOLER_URL / SUPABASE_DIRECT_URL)');
  }
  if (!ensureTablePromise) {
    ensureTablePromise = pool.query(`
      CREATE TABLE IF NOT EXISTS shopify_sessions (
        shop TEXT PRIMARY KEY,
        access_token TEXT NOT NULL,
        scope TEXT,
        updated_at TIMESTAMPTZ NOT NULL DEFAULT now()
      )
    `).catch((err) => {
      ensureTablePromise = null; // try again on the next call
      throw err;
    });
  }
  return ensureTablePromise;
}

// Throws on database errors; used by the health check.
async function readFromDatabase(shop) {
  await ensureTable();
  const { rows } = await pool.query(
    'SELECT access_token, scope FROM shopify_sessions WHERE shop = $1',
    [shop]
  );
  if (!rows[0]) return null;
  return { accessToken: rows[0].access_token, scope: rows[0].scope };
}

async function getOfflineToken(shop) {
  if (memory.has(shop)) return memory.get(shop);
  if (!pool) return null;
  try {
    const stored = await readFromDatabase(shop);
    if (stored) memory.set(shop, stored);
    return stored;
  } catch (err) {
    console.error('Session store read failed, continuing without it:', err.code || '', String(err.message).slice(0, 120));
    return null;
  }
}

async function saveOfflineToken(shop, accessToken, scope) {
  memory.set(shop, { accessToken, scope });
  if (!pool) return;
  try {
    await ensureTable();
    await pool.query(
      `INSERT INTO shopify_sessions (shop, access_token, scope, updated_at)
       VALUES ($1, $2, $3, now())
       ON CONFLICT (shop) DO UPDATE SET access_token = $2, scope = $3, updated_at = now()`,
      [shop, accessToken, scope]
    );
  } catch (err) {
    console.error('Session store write failed, token kept in memory only:', err.code || '', String(err.message).slice(0, 120));
  }
}

async function deleteOfflineToken(shop) {
  memory.delete(shop);
  if (!pool) return;
  try {
    await ensureTable();
    await pool.query('DELETE FROM shopify_sessions WHERE shop = $1', [shop]);
  } catch (err) {
    console.error('Session store delete failed:', err.code || '', String(err.message).slice(0, 120));
  }
}

module.exports = { getOfflineToken, saveOfflineToken, deleteOfflineToken, databaseConfigured, readFromDatabase };
