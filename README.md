# Sectionova

A Shopify app that gives merchants a library of polished storefront sections
that work on any theme. Every section has the same full set of controls:
margins, padding (separately for desktop and mobile), width, colors, fonts,
button style, entrance animation, hide on mobile or desktop, an anchor id and
custom CSS.

## How it is built

```
sections/
  _engine/            shared settings, wrapper, base CSS/JS and icons
  hero-centered/      one folder per section
    section.json      name, category, tier, price, version, its own settings and blocks
    section.liquid    the markup only (no schema, no wrapper)
    style.css         optional
    script.js         optional
scripts/build.js      compiles every section, checks Shopify's limits
scripts/render-all.js renders every section with sample data as a smoke test
build/                generated output (committed, served by the app)
  sections/wb-*.liquid  complete theme sections, one file each
  catalog.json          what the admin shows
extensions/section-blocks/
  blocks/, assets/    generated app blocks for the free starter set
```

`npm run build` turns each source folder into:

1. **A theme section** (`build/sections/wb-<id>.liquid`): self-contained, with
   the shared settings merged into its schema and the base CSS/JS bundled in.
   It is installed into the merchant's theme, so it shows up under
   *Add section* like any native section.
2. **An app block** (only when `section.json` has `"appBlock": true` and no
   blocks of its own). App blocks work on any Online Store 2.0 theme with no
   code at all, but Shopify allows at most 30 per app, about 25 settings each
   and 100 KB of Liquid in total, so they carry a lighter set of the shared
   settings (marked `lite` in `shared-settings.js`).

   A section with blocks (FAQ questions, logos, badges) can be an app block
   too, because app blocks can't hold blocks of their own: give `appBlock` a
   setup instead of `true`, and the build turns its items into numbered
   slots (`question_1`, `answer_1`, `question_2` ...). Empty slots are hidden.

   ```json
   "appBlock": {
     "slots": 6,
     "keys": ["question"],
     "fields": ["question", "answer"],
     "shared": ["padding_top", "padding_bottom", "bg_color", "text_color"],
     "omit": ["layout"]
   }
   ```

   `keys` decides when a slot shows (any of them filled in), `fields` which
   block settings each slot gets (all by default), `shared` which shared
   settings the block keeps, and `omit` which of the section's own settings
   it leaves out. The first slots take their defaults from `presetBlocks`.

   To fit the 100 KB cap, app block Liquid is written without indentation,
   its schema is minified, icons come from one `snippets/wb-icon.liquid`, and
   setting labels live in `locales/en.default.schema.json` as short `t:` keys.

The build fails if a section breaks a limit (40 settings per section, 25 per
app block, 30 app blocks, 100 KB of app block Liquid, 256 KB per file) or if
ids clash. Change `version` in `section.json` whenever you change a section:
the admin compares it with the version written into the merchant's theme file
and offers an update.

### Adding a section

1. Copy a folder in `sections/` that is close to what you want.
2. Edit `section.json`, `section.liquid` and `style.css`. Inside the Liquid,
   use `s` for the settings and `uid` for the unique id. Add `wb-anim` (and
   `style="--i:N"` for a stagger) to anything that should animate in.
3. Use the shared classes from `_engine/base.css`: `wb-head`, `wb-heading`,
   `wb-eyebrow`, `wb-text`, `wb-btn`, `wb-grid` (with `--wb-cols` and
   `--wb-cols-m`), `wb-card`, `wb-price`, `wb-stars`. For a slider wrap slides
   in `<wb-carousel>`.
4. For an icon picker, give a select setting `"options": "icons"` and write
   `{%- assign icon_name = b.icon -%}@@ICON@@` where the icon should go.
5. `npm run check` builds and renders everything. `npm run previews` writes
   the sample pages to `build/previews/` so you can open them in a browser.

## Installing into themes

Shopify only lets apps write theme files (`themeFilesUpsert`) after it grants
the app an exemption. Request it from the form linked on
https://shopify.dev/docs/api/admin-graphql/latest/mutations/themeFilesUpsert
and, once granted, set `THEME_FILE_WRITES=enabled`.

Until then the app still works:

- App block sections get a button that opens the theme editor with the block
  already being added.
- Every section can be copied or downloaded, with short steps for pasting it
  into *Edit code*.
- Reading theme files only needs `read_themes`, so the *In your theme* tab and
  the update check work either way.

## Billing

`lib/billing.js` sells a monthly Pro plan (every section) and one-time
purchases of single premium sections (price from `section.json`). Prices are
placeholders: set `PRO_PLAN_PRICE` and `PRO_TRIAL_DAYS`, and set
`BILLING_TEST=false` when the app goes live. Test charges are used until then.
If you switch the app to Shopify managed pricing instead, remove the billing
routes because the Billing API is not available with it.

## Webhooks

`POST /webhooks` checks the HMAC and handles `app/uninstalled` and the three
privacy topics (`customers/data_request`, `customers/redact`, `shop/redact`).
The app stores no customer data. They are registered in `shopify.app.toml`;
run `shopify app deploy` after changing it.

## Run locally

```bash
npm install
npm run check
npm start
```

- `http://localhost:3000/` public showcase
- `http://localhost:3000/preview/<id>` one section with sample content
- `http://localhost:3000/admin` the embedded admin (needs Shopify Admin around
  it for the session token)

Environment variables are listed in `.env.example`.
