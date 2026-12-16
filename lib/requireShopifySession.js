const fs = require('fs');
const path = require('path');
const { getShopify } = require('./shopify');
const { RequestedTokenType } = require('@shopify/shopify-api');
const { getOfflineToken, saveOfflineToken, deleteOfflineToken, databaseConfigured } = require('./sessionStore');

function getSessionToken(req) {
  const authHeader = req.headers['authorization'];
  if (authHeader) return authHeader.replace(/^Bearer\s+/i, '');
  if (req.query.id_token) return req.query.id_token;
  return null;
}

// The client_id in shopify.app.toml is public; comparing it with SHOPIFY_API_KEY
// catches the most common setup mistake (keys from another app).
function tomlClientId() {
  try {
    const toml = fs.readFileSync(path.join(__dirname, '..', 'shopify.app.toml'), 'utf8');
    const m = /^client_id\s*=\s*"([^"]+)"/m.exec(toml);
    return m ? m[1] : null;
  } catch {
    return null;
  }
}

// Reads a token's claims without checking the signature, only to explain a failure.
function peekClaims(token) {
  try {
    return JSON.parse(Buffer.from(String(token).split('.')[1], 'base64url').toString('utf8'));
  } catch {
    return null;
  }
}

function fail(res, status, code, error) {
  return res.status(status).json({ error, code });
}

async function exchangeToken(shopify, shop, sessionToken) {
  const { session } = await shopify.auth.tokenExchange({
    shop,
    sessionToken,
    requestedTokenType: RequestedTokenType.OfflineAccessToken,
  });
  const stored = { accessToken: session.accessToken, scope: session.scope };
  await saveOfflineToken(shop, stored.accessToken, stored.scope);
  return stored;
}

async function requireShopifySession(req, res, next) {
  const sessionToken = getSessionToken(req);
  if (!sessionToken) return fail(res, 401, 'missing_token', 'Missing Shopify session token');

  let shopify;
  try {
    shopify = getShopify();
  } catch (err) {
    console.error('Shopify config error:', err.message);
    return fail(res, 500, 'app_not_configured', 'The app is missing SHOPIFY_API_KEY or SHOPIFY_API_SECRET on the server.');
  }

  // 1. Check the session token App Bridge sent.
  let payload;
  try {
    payload = await shopify.session.decodeSessionToken(sessionToken);
  } catch (err) {
    const claims = peekClaims(sessionToken);
    const key = process.env.SHOPIFY_API_KEY;
    console.error('Session token rejected:', String(err.message).replace(/'[^']{20,}'/, "'…'"), claims ? `aud=${claims.aud}` : '');
    if (claims && claims.aud && claims.aud !== key) {
      return fail(res, 401, 'api_key_mismatch',
        `SHOPIFY_API_KEY on the server does not match this app. Set it to the Client ID ${claims.aud} and SHOPIFY_API_SECRET to that app's secret.`);
    }
    if (claims && claims.exp && claims.exp * 1000 < Date.now()) {
      return fail(res, 401, 'token_expired', 'Your Shopify session expired. Reload the app.');
    }
    return fail(res, 401, 'bad_signature',
      'Shopify session token could not be verified. SHOPIFY_API_SECRET on the server is probably not this app\'s Client secret.');
  }

  const shop = new URL(payload.dest).hostname;

  // 2. Load or create the shop's offline access token.
  if (!databaseConfigured()) {
    console.error('No database configured');
    return fail(res, 500, 'database_missing', 'The app\'s database is not set up. Add SUPABASE_POOLER_URL on the server.');
  }

  let stored;
  try {
    stored = await getOfflineToken(shop);
  } catch (err) {
    console.error('Database error:', err.message);
    return fail(res, 500, 'database_error', 'The app could not reach its database. Check SUPABASE_POOLER_URL on the server.');
  }

  if (!stored) {
    try {
      stored = await exchangeToken(shopify, shop, sessionToken);
    } catch (err) {
      console.error('Token exchange failed:', err.message);
      return fail(res, 401, 'token_exchange_failed',
        'Shopify did not give the app access to your store. Open the app again from your Shopify admin and approve any new permissions.');
    }
  }

  req.shopifySession = { shop, accessToken: stored.accessToken };
  next();
}

// Names the kind of database failure without echoing hosts, users or passwords.
function describeDbError(err) {
  const code = err && err.code;
  const msg = String((err && err.message) || '');
  if (code === 'ENOTFOUND' || code === 'EAI_AGAIN') return 'host not found (' + code + '): check the host in SUPABASE_POOLER_URL';
  if (code === 'ECONNREFUSED' || code === 'ETIMEDOUT' || code === 'ECONNRESET') return 'could not connect (' + code + '): the Supabase project may be paused';
  if (code === '28P01' || /password authentication failed/i.test(msg)) return 'wrong database password (28P01)';
  if (/tenant or user not found/i.test(msg)) return 'Supabase did not recognise the user or project in the URL (tenant or user not found)';
  if (code === '3D000') return 'database name not found (3D000)';
  if (/self.signed|certificate/i.test(msg)) return 'SSL certificate problem';
  if (/invalid url|invalid connection|ERR_INVALID_URL/i.test(msg) || code === 'ERR_INVALID_URL') return 'SUPABASE_POOLER_URL is not a valid connection string';
  const safe = msg
    .replace(/"[^"]*"|'[^']*'/g, '"…"')
    .replace(/postgres(ql)?:\/\/\S+/gi, '…')
    .replace(/\b[\w.-]+\.(supabase\.(co|com)|pooler\.supabase\.com)\b/gi, '…')
    .replace(/postgres\.[a-z0-9]+/gi, 'postgres.…')
    .slice(0, 160);
  return 'database error' + (code ? ' (' + code + ')' : '') + (safe ? ': ' + safe : '');
}

// A config report for /healthz: whether things are set, never their values.
async function configReport() {
  const key = process.env.SHOPIFY_API_KEY || '';
  const clientId = tomlClientId();
  let database = databaseConfigured() ? 'ok' : 'missing';
  let databaseProblem;
  if (database === 'ok') {
    try {
      await getOfflineToken('healthcheck.invalid');
    } catch (err) {
      database = 'error';
      databaseProblem = describeDbError(err);
    }
  }
  return {
    shopifyApiKey: key ? (clientId ? (key === clientId ? 'matches app' : 'does not match shopify.app.toml client_id') : 'set') : 'missing',
    shopifyApiSecret: process.env.SHOPIFY_API_SECRET ? 'set' : 'missing',
    appUrl: process.env.SHOPIFY_APP_URL ? 'set' : 'missing',
    database,
    ...(databaseProblem ? { databaseProblem } : {}),
  };
}

module.exports = { requireShopifySession, configReport };
