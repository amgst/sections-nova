require('dotenv').config();
const express = require('express');
const path = require('path');
const fs = require('fs');
const { getShopify } = require('./lib/shopify');
const { requireShopifySession, configReport } = require('./lib/requireShopifySession');
const { renderSectionPreview } = require('./lib/previewRenderer');
const { pageHtml } = require('./lib/previewPage');
const { catalog, getItem, sectionSource, compareVersions } = require('./lib/catalog');
const themes = require('./lib/themes');
const billing = require('./lib/billing');
const { webhookRouter } = require('./lib/webhooks');
const { deleteOfflineToken } = require('./lib/sessionStore');

const app = express();
const PORT = process.env.PORT || 3000;
const SHOP_DOMAIN_RE = /^[a-z0-9][a-z0-9-]*\.myshopify\.com$/i;

// Webhooks need the raw body, so they mount before any JSON parsing.
app.use('/webhooks', webhookRouter);

app.use(express.static(path.join(__dirname, 'public')));
app.use('/api', express.json({ limit: '100kb' }));

const gql = (req) => new (getShopify().clients.Graphql)({ session: req.shopifySession });

// Wraps async route handlers and turns thrown errors into JSON.
const route = (fn) => async (req, res) => {
  try {
    await fn(req, res);
  } catch (err) {
    const shopifyStatus = err.response && err.response.code;
    if (shopifyStatus === 401 && req.shopifySession) {
      // The saved access token was revoked (for example after a reinstall): drop it so the next request gets a new one.
      await deleteOfflineToken(req.shopifySession.shop);
      return res.status(401).json({ error: 'Your store access was refreshed. Please try again.', code: 'access_refreshed' });
    }
    const status = err.status || 502;
    console.error(`${req.method} ${req.path} failed:`, err.message);
    res.status(status).json({ error: status === 502 ? 'Could not reach Shopify. Please try again.' : err.message });
  }
};

function findItem(req, res) {
  const item = getItem(req.params.id);
  if (!item) res.status(404).json({ error: 'Section not found' });
  return item;
}

function themeIdFrom(value, res) {
  const id = String(value || '');
  if (!themes.THEME_ID_RE.test(id)) {
    res.status(400).json({ error: 'Choose a theme first' });
    return null;
  }
  return id;
}

app.get('/healthz', async (_req, res) => {
  res.set('Cache-Control', 'no-store').json({ ok: true, sections: catalog().length, config: await configReport() });
});

// ---- Public: catalog and previews ----------------------------------------

app.get('/api/catalog', (_req, res) => {
  res.json({
    sections: catalog(),
    plan: { name: billing.PLAN.name, amount: billing.PLAN.amount, currencyCode: billing.PLAN.currencyCode, trialDays: billing.PLAN.trialDays },
  });
});

const previewCache = new Map();
app.get('/preview/:id', async (req, res) => {
  const item = getItem(req.params.id);
  if (!item) return res.status(404).send('Section not found');
  try {
    if (!previewCache.has(item.id)) {
      const rendered = await renderSectionPreview(item.handle);
      previewCache.set(item.id, pageHtml(item, rendered));
    }
    res
      .set('Content-Type', 'text/html; charset=utf-8')
      .set('Cache-Control', 'public, max-age=300')
      .set('Content-Security-Policy', "frame-ancestors 'self' https://admin.shopify.com https://*.myshopify.com")
      .send(previewCache.get(item.id));
  } catch (err) {
    console.error('Preview render error:', err);
    res.status(500).send('Could not render this preview.');
  }
});

// ---- Embedded admin API (session token required) --------------------------

app.get('/api/state', requireShopifySession, route(async (req, res) => {
  const client = gql(req);
  const [themeList, ent] = await Promise.all([themes.listThemes(client), billing.entitlements(client)]);
  res.json({
    shop: req.shopifySession.shop,
    themes: themeList,
    entitlements: ent,
    themeWrites: themes.themeWritesEnabled(),
    billingTest: billing.isTest(),
  });
}));

app.get('/api/themes/:themeId/installed', requireShopifySession, route(async (req, res) => {
  const themeId = themeIdFrom(req.params.themeId, res);
  if (!themeId) return;
  const found = await themes.installedSections(gql(req), themeId);
  res.json({
    installed: found.map((f) => {
      const item = getItem(f.id);
      return { ...f, latestVersion: item.version, updateAvailable: compareVersions(item.version, f.version) > 0 };
    }),
  });
}));

app.post('/api/sections/:id/install', requireShopifySession, route(async (req, res) => {
  const item = findItem(req, res);
  if (!item) return;
  const themeId = themeIdFrom(req.body && req.body.themeId, res);
  if (!themeId) return;
  const client = gql(req);
  const ent = await billing.entitlements(client);
  if (!billing.canUse(item, ent)) return res.status(402).json({ error: 'Unlock this section first', code: 'needs_purchase' });

  const shop = req.shopifySession.shop;
  const fallback = {
    appBlockUrl: item.appBlock ? themes.editorUrl(shop, themeId, { appBlockHandle: item.handle }) : null,
    downloadable: true,
  };
  if (!themes.themeWritesEnabled()) {
    return res.status(409).json({ error: 'Direct theme install is not switched on yet', code: 'theme_writes_unavailable', ...fallback });
  }
  await themes.writeSection(client, themeId, item, sectionSource(item));
  res.json({ ok: true, version: item.version, editorUrl: themes.editorUrl(shop, themeId) });
}));

app.delete('/api/sections/:id', requireShopifySession, route(async (req, res) => {
  const item = findItem(req, res);
  if (!item) return;
  const themeId = themeIdFrom(req.query.themeId, res);
  if (!themeId) return;
  if (!themes.themeWritesEnabled()) {
    return res.status(409).json({ error: 'Remove it from Online Store, Themes, Edit code', code: 'theme_writes_unavailable' });
  }
  await themes.removeSection(gql(req), themeId, item);
  res.json({ ok: true });
}));

app.get('/api/sections/:id/code', requireShopifySession, route(async (req, res) => {
  const item = findItem(req, res);
  if (!item) return;
  const ent = await billing.entitlements(gql(req));
  if (!billing.canUse(item, ent)) return res.status(402).json({ error: 'Unlock this section first', code: 'needs_purchase' });
  res
    .set('Content-Type', 'text/plain; charset=utf-8')
    .set('Content-Disposition', `attachment; filename="${item.handle}.liquid"`)
    .send(sectionSource(item));
}));

app.get('/api/sections/:id/app-block-link', requireShopifySession, route(async (req, res) => {
  const item = findItem(req, res);
  if (!item) return;
  if (!item.appBlock) return res.status(400).json({ error: 'This section is not available as an app block' });
  const client = gql(req);
  const themeId = req.query.themeId ? themeIdFrom(req.query.themeId, res) : await themes.mainThemeId(client);
  if (!themeId) return res.headersSent ? undefined : res.status(404).json({ error: 'No published theme found' });
  res.json({ editorUrl: themes.editorUrl(req.shopifySession.shop, themeId, { appBlockHandle: item.handle }) });
}));

// ---- Billing --------------------------------------------------------------

app.post('/api/billing/subscribe', requireShopifySession, route(async (req, res) => {
  const confirmationUrl = await billing.startSubscription(gql(req), req.shopifySession.shop);
  res.json({ confirmationUrl });
}));

app.post('/api/billing/cancel', requireShopifySession, route(async (req, res) => {
  const client = gql(req);
  const ent = await billing.entitlements(client);
  if (!ent.subscriptionId) return res.status(400).json({ error: 'There is no active plan to cancel' });
  res.json({ status: await billing.cancelSubscription(client, ent.subscriptionId) });
}));

app.post('/api/billing/buy/:id', requireShopifySession, route(async (req, res) => {
  const item = findItem(req, res);
  if (!item) return;
  if (item.tier === 'free') return res.status(400).json({ error: 'This section is free' });
  const ent = await billing.entitlements(gql(req));
  if (billing.canUse(item, ent)) return res.status(409).json({ error: 'You already have this section' });
  res.json({ confirmationUrl: await billing.buySection(gql(req), req.shopifySession.shop, item) });
}));

// ---- Pages ----------------------------------------------------------------

const adminTemplate = () => fs.readFileSync(path.join(__dirname, 'views', 'admin.html'), 'utf8');

app.get('/admin', (req, res) => {
  const shopParam = typeof req.query.shop === 'string' ? req.query.shop : '';
  const shop = SHOP_DOMAIN_RE.test(shopParam) ? shopParam : '';
  const frameAncestors = shop ? `https://${shop} https://admin.shopify.com` : 'https://admin.shopify.com';
  res
    .set('Content-Type', 'text/html; charset=utf-8')
    .set('Content-Security-Policy', `frame-ancestors ${frameAncestors};`)
    .send(adminTemplate().replace('%%SHOPIFY_API_KEY%%', process.env.SHOPIFY_API_KEY || ''));
});

app.get('/', (_req, res) => res.sendFile(path.join(__dirname, 'public', 'index.html')));

if (require.main === module) {
  app.listen(PORT, () => console.log(`Sectionova running at http://localhost:${PORT}`));
}

module.exports = app;
