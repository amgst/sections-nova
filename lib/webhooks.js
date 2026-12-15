// Webhooks: app/uninstalled plus the three mandatory privacy topics.
// The body must be the raw bytes Shopify sent, so this router mounts
// express.raw() before any JSON parser sees the request.
const crypto = require('crypto');
const express = require('express');
const { deleteOfflineToken } = require('./sessionStore');

function validHmac(raw, header) {
  const secret = process.env.SHOPIFY_API_SECRET;
  if (!secret || !header || !Buffer.isBuffer(raw)) return false;
  const digest = crypto.createHmac('sha256', secret).update(raw).digest();
  let given;
  try { given = Buffer.from(String(header), 'base64'); } catch { return false; }
  return given.length === digest.length && crypto.timingSafeEqual(given, digest);
}

const router = express.Router();
router.use(express.raw({ type: '*/*', limit: '1mb' }));

router.post('/', async (req, res) => {
  if (!validHmac(req.body, req.get('X-Shopify-Hmac-Sha256'))) return res.status(401).send('Invalid HMAC');
  const topic = String(req.get('X-Shopify-Topic') || '');
  const shop = String(req.get('X-Shopify-Shop-Domain') || '');
  try {
    switch (topic) {
      case 'app/uninstalled':
      case 'shop/redact':
        if (/^[a-z0-9][a-z0-9-]*\.myshopify\.com$/i.test(shop)) await deleteOfflineToken(shop);
        break;
      case 'customers/data_request':
      case 'customers/redact':
        // The app stores no customer data, so there is nothing to return or erase.
        break;
      default:
        break;
    }
    res.status(200).send('ok');
  } catch (err) {
    console.error(`Webhook ${topic} failed:`, err.message);
    res.status(500).send('error');
  }
});

module.exports = { webhookRouter: router, validHmac };
