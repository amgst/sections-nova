// Billing through Shopify: a monthly Pro plan that unlocks every section,
// or a one-time purchase per premium section. Free sections need neither.
//
// Prices here are placeholders: change them before you submit the app.
// BILLING_TEST defaults to on so development stores are never charged;
// set BILLING_TEST=false in production.
const PLAN = {
  name: 'Pro',
  amount: Number(process.env.PRO_PLAN_PRICE || 9.99),
  currencyCode: 'USD',
  trialDays: Number(process.env.PRO_TRIAL_DAYS || 7),
};

const purchaseName = (id) => `Section: ${id}`;

function isTest() {
  return process.env.BILLING_TEST !== 'false';
}

function returnUrl(shop) {
  return `https://${shop}/admin/apps/${process.env.SHOPIFY_API_KEY}`;
}

async function entitlements(client) {
  const { data } = await client.request(`
    query {
      currentAppInstallation {
        activeSubscriptions { id name status test }
        oneTimePurchases(first: 100, sortKey: CREATED_AT, reverse: true) {
          nodes { name status test }
        }
      }
    }
  `);
  const inst = data.currentAppInstallation;
  const counts = (charge) => isTest() || !charge.test;
  const subscription = inst.activeSubscriptions.find((s) => s.status === 'ACTIVE' && s.name === PLAN.name && counts(s)) || null;
  const owned = inst.oneTimePurchases.nodes
    .filter((p) => p.status === 'ACTIVE' && p.name.startsWith('Section: ') && counts(p))
    .map((p) => p.name.slice('Section: '.length));
  return { pro: Boolean(subscription), subscriptionId: subscription ? subscription.id : null, owned: [...new Set(owned)] };
}

function canUse(item, ent) {
  return item.tier === 'free' || ent.pro || ent.owned.includes(item.id);
}

async function startSubscription(client, shop) {
  const { data } = await client.request(
    `
      mutation Subscribe($name: String!, $returnUrl: URL!, $test: Boolean, $trialDays: Int, $lineItems: [AppSubscriptionLineItemInput!]!) {
        appSubscriptionCreate(name: $name, returnUrl: $returnUrl, test: $test, trialDays: $trialDays, lineItems: $lineItems) {
          confirmationUrl
          userErrors { field message }
        }
      }
    `,
    {
      variables: {
        name: PLAN.name,
        returnUrl: returnUrl(shop),
        test: isTest(),
        trialDays: PLAN.trialDays,
        lineItems: [{ plan: { appRecurringPricingDetails: { price: { amount: PLAN.amount, currencyCode: PLAN.currencyCode }, interval: 'EVERY_30_DAYS' } } }],
      },
    }
  );
  const r = data.appSubscriptionCreate;
  if (r.userErrors.length) throw Object.assign(new Error(r.userErrors.map((e) => e.message).join('; ')), { status: 422 });
  return r.confirmationUrl;
}

async function cancelSubscription(client, id) {
  const { data } = await client.request(
    `mutation Cancel($id: ID!) { appSubscriptionCancel(id: $id) { appSubscription { status } userErrors { message } } }`,
    { variables: { id } }
  );
  const r = data.appSubscriptionCancel;
  if (r.userErrors.length) throw Object.assign(new Error(r.userErrors.map((e) => e.message).join('; ')), { status: 422 });
  return r.appSubscription.status;
}

async function buySection(client, shop, item) {
  const { data } = await client.request(
    `
      mutation Buy($name: String!, $price: MoneyInput!, $returnUrl: URL!, $test: Boolean) {
        appPurchaseOneTimeCreate(name: $name, price: $price, returnUrl: $returnUrl, test: $test) {
          confirmationUrl
          userErrors { field message }
        }
      }
    `,
    {
      variables: {
        name: purchaseName(item.id),
        price: { amount: item.price, currencyCode: 'USD' },
        returnUrl: returnUrl(shop),
        test: isTest(),
      },
    }
  );
  const r = data.appPurchaseOneTimeCreate;
  if (r.userErrors.length) throw Object.assign(new Error(r.userErrors.map((e) => e.message).join('; ')), { status: 422 });
  return r.confirmationUrl;
}

module.exports = { PLAN, isTest, entitlements, canUse, startSubscription, cancelSubscription, buySection };
