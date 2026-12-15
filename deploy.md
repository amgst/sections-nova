# Deploying

## Vercel

1. Import the repo into Vercel (Node.js). `vercel-build` runs `npm run build`.
2. Add the variables from `.env.example`.
3. Deploy. `vercel.json` sends every route to `api/index.js` and bundles
   `public/`, `views/` and `build/` with it.

## Supabase

Holds one table, `shopify_sessions`, with an offline access token per shop.
It is created on first use and the row is deleted on `app/uninstalled`.
Use `SUPABASE_POOLER_URL` on serverless.

## Shopify

1. Keep `application_url`, `[auth].redirect_urls` and the webhook URIs in
   `shopify.app.toml` pointing at the deployed URL, and set
   `SHOPIFY_APP_URL` to match.
2. Run `npm run build`, then `shopify app deploy` to push the app config and
   the theme app extension (the app blocks).
3. Request the theme files exemption (see README) and set
   `THEME_FILE_WRITES=enabled` once it is granted.
4. Before going live: set real prices, `BILLING_TEST=false`, and prepare the
   App Store listing.
