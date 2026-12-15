#!/usr/bin/env node
// Compiles every section in sections/<id>/ into:
//   build/sections/wb-<id>.liquid        a self-contained theme section (installed
//                                         into a theme or downloaded by the merchant)
//   extensions/section-blocks/...         an app-block version, for sections marked
//                                         "appBlock": true (the free starter set)
//   build/catalog.json                    the catalog the app serves
// Run: npm run build   (add --check to fail without writing when limits are broken)

const fs = require('fs');
const path = require('path');
const { GROUPS, ALL_SHARED_IDS } = require('../sections/_engine/shared-settings');
const { buildStyle, wrapperOpen, WRAPPER_CLOSE } = require('../sections/_engine/wrapper');

const ROOT = path.join(__dirname, '..');
const SRC = path.join(ROOT, 'sections');
const ENGINE = path.join(SRC, '_engine');
const OUT = path.join(ROOT, 'build');
const OUT_SECTIONS = path.join(OUT, 'sections');
const EXT = path.join(ROOT, 'extensions', 'section-blocks');

const LIMITS = {
  sectionSettings: 40, // theme-check ExcessiveSettingsCount default
  appBlockSettings: 25, // Shopify app block limit
  appBlocks: 30, // blocks per theme app extension
  extensionLiquidBytes: 100 * 1024, // Liquid across the whole extension
  sectionBytes: 256 * 1024 // per theme Liquid file
};

const baseCss = fs.readFileSync(path.join(ENGINE, 'base.css'), 'utf8').trim();
const baseJs = fs.readFileSync(path.join(ENGINE, 'base.js'), 'utf8').trim();
const iconsLiquid = fs.readFileSync(path.join(ENGINE, 'icons.liquid'), 'utf8').trim();

const ICON_OPTIONS = ['none', 'truck', 'return', 'shield', 'leaf', 'star', 'heart', 'gift', 'chat', 'clock', 'check', 'sparkle', 'globe', 'lock', 'card', 'box', 'phone'].map(
  (v) => ({ value: v, label: v === 'none' ? 'None' : v.charAt(0).toUpperCase() + v.slice(1) })
);

// Shared snippets that sections pull in at build time (sections must stay single files).
function expandBody(body) {
  return body.replace(/@@ICON@@/g, iconsLiquid);
}

function expandOptions(settings) {
  return (settings || []).map((s) => (s.options === 'icons' ? { ...s, options: ICON_OPTIONS } : s));
}

function expandMeta(meta) {
  const copy = { ...meta, settings: expandOptions(meta.settings) };
  if (meta.blocks) copy.blocks = meta.blocks.map((b) => ({ ...b, settings: expandOptions(b.settings) }));
  return copy;
}

function readOptional(file) {
  return fs.existsSync(file) ? fs.readFileSync(file, 'utf8').trim() : '';
}

function stripLite(setting) {
  const { lite, ...rest } = setting;
  return rest;
}

function sharedSettings(meta, { lite }) {
  const exclude = new Set(meta.exclude || []);
  const defaults = meta.defaults || {};
  const out = [];
  for (const group of GROUPS) {
    const items = group.settings
      .filter((s) => !exclude.has(s.id) && (!lite || s.lite))
      .map((s) => {
        const copy = stripLite(s);
        if (Object.prototype.hasOwnProperty.call(defaults, s.id)) copy.default = defaults[s.id];
        if (lite && copy.visible_if) copy.visible_if = copy.visible_if.replace(/section\.settings/g, 'block.settings');
        return copy;
      });
    if (!items.length) continue;
    out.push({ type: 'header', content: group.header, ...(group.info && !lite ? { info: group.info } : {}) });
    out.push(...items);
  }
  return out;
}

function countIds(settings) {
  return settings.filter((s) => s.id).length;
}

function header(meta, id, kind) {
  return `{%- comment -%} Sections app · wb-${id} v${meta.version} (${kind}) · generated from sections/${id}/, edit the source and run npm run build {%- endcomment -%}`;
}

function ownSettings(meta, { lite }) {
  return (meta.settings || [])
    .filter((s) => !(lite && s.full))
    .map(({ full, ...rest }) => rest);
}

function buildThemeSection(id, meta, body, css, js) {
  const own = ownSettings(meta, { lite: false });
  const shared = sharedSettings(meta, { lite: false });
  const settings = [...(own.length ? [{ type: 'header', content: 'Content' }, ...own] : []), ...shared];
  const ids = new Set(settings.filter((s) => s.id).map((s) => s.id));
  const has = (sid) => ids.has(sid);

  const schema = {
    name: meta.schemaName || meta.name,
    tag: 'section',
    class: `wb-shell wb-shell--${id}`,
    settings
  };
  if (meta.blocks) schema.blocks = meta.blocks;
  if (meta.max_blocks) schema.max_blocks = meta.max_blocks;
  schema.presets = [
    {
      name: meta.schemaName || meta.name,
      ...(meta.presetSettings ? { settings: meta.presetSettings } : {}),
      ...(meta.presetBlocks ? { blocks: meta.presetBlocks } : {})
    }
  ];

  const liquid = [
    header(meta, id, 'theme section'),
    '{%- liquid',
    '  assign s = section.settings',
    '  assign uid = section.id',
    '-%}',
    buildStyle(has),
    wrapperOpen(id, has, ''),
    body,
    WRAPPER_CLOSE,
    '{% stylesheet %}',
    baseCss,
    css,
    '{% endstylesheet %}',
    '{% javascript %}',
    baseJs,
    js,
    '{% endjavascript %}',
    '{% schema %}',
    JSON.stringify(schema, null, 2),
    '{% endschema %}',
    ''
  ].join('\n');

  return { liquid, settingCount: countIds(settings), settings };
}

function buildAppBlock(id, meta, body, hasCss, hasJs) {
  const own = ownSettings(meta, { lite: true });
  const shared = sharedSettings(meta, { lite: true });
  const settings = [...(own.length ? [{ type: 'header', content: 'Content' }, ...own] : []), ...shared].map((s) =>
    s.visible_if ? { ...s, visible_if: s.visible_if.replace(/section\.settings/g, 'block.settings') } : s
  );
  const ids = new Set(settings.filter((s) => s.id).map((s) => s.id));
  const has = (sid) => ids.has(sid);

  const schema = { name: meta.schemaName || meta.name, target: 'section', settings };
  if (hasCss) schema.stylesheet = `wb-${id}.css`;
  if (hasJs) schema.javascript = `wb-${id}.js`;

  const liquid = [
    header(meta, id, 'app block'),
    "{{ 'wb-base.css' | asset_url | stylesheet_tag }}",
    "<script src=\"{{ 'wb-base.js' | asset_url }}\" defer></script>",
    '{%- liquid',
    '  assign s = block.settings',
    '  assign uid = block.id',
    '-%}',
    buildStyle(has),
    wrapperOpen(id, has, '{{ block.shopify_attributes }}'),
    body,
    WRAPPER_CLOSE,
    '{% schema %}',
    JSON.stringify(schema, null, 2),
    '{% endschema %}',
    ''
  ].join('\n');

  return { liquid, settingCount: countIds(settings) };
}

function main() {
  const checkOnly = process.argv.includes('--check');
  const errors = [];
  const ids = fs
    .readdirSync(SRC)
    .filter((d) => !d.startsWith('_') && fs.existsSync(path.join(SRC, d, 'section.json')))
    .sort();

  const catalog = [];
  const themeFiles = {};
  const appBlockFiles = {};
  const appAssets = { 'wb-base.css': baseCss + '\n', 'wb-base.js': baseJs + '\n' };

  for (const id of ids) {
    const dir = path.join(SRC, id);
    let meta;
    try {
      meta = JSON.parse(fs.readFileSync(path.join(dir, 'section.json'), 'utf8'));
    } catch (err) {
      errors.push(`${id}: section.json is not valid JSON (${err.message})`);
      continue;
    }
    meta = expandMeta(meta);
    const body = expandBody(fs.readFileSync(path.join(dir, 'section.liquid'), 'utf8').trim());
    const css = readOptional(path.join(dir, 'style.css'));
    const js = readOptional(path.join(dir, 'script.js'));

    for (const s of meta.settings || []) {
      if (s.id && ALL_SHARED_IDS.includes(s.id)) errors.push(`${id}: setting "${s.id}" clashes with a shared setting id`);
    }
    if (!/^[a-z0-9-]+$/.test(id)) errors.push(`${id}: folder name must be lowercase letters, numbers and dashes`);
    if ((meta.schemaName || meta.name).length > 25) errors.push(`${id}: schema name over 25 characters, add a shorter "schemaName"`);

    const theme = buildThemeSection(id, meta, body, css, js);
    if (theme.settingCount > LIMITS.sectionSettings) {
      errors.push(`${id}: ${theme.settingCount} settings, the limit is ${LIMITS.sectionSettings}. Move repeating content into blocks or exclude shared settings.`);
    }
    if (Buffer.byteLength(theme.liquid) > LIMITS.sectionBytes) errors.push(`${id}: theme section is over 256 KB`);
    themeFiles[`wb-${id}.liquid`] = theme.liquid;

    let appBlock = false;
    if (meta.appBlock) {
      if (meta.blocks && meta.blocks.length) {
        errors.push(`${id}: app blocks can't contain blocks, remove "appBlock" or the blocks`);
      } else {
        const ab = buildAppBlock(id, meta, body, Boolean(css), Boolean(js));
        if (ab.settingCount > LIMITS.appBlockSettings) {
          errors.push(`${id}: app block has ${ab.settingCount} settings, the limit is ${LIMITS.appBlockSettings}`);
        }
        appBlockFiles[`wb-${id}.liquid`] = ab.liquid;
        if (css) appAssets[`wb-${id}.css`] = css + '\n';
        if (js) appAssets[`wb-${id}.js`] = js + '\n';
        appBlock = true;
      }
    }

    catalog.push({
      id,
      handle: `wb-${id}`,
      name: meta.name,
      category: meta.category,
      tier: meta.tier === 'pro' ? 'pro' : 'free',
      price: meta.tier === 'pro' ? Number(meta.price || 9) : 0,
      version: meta.version,
      description: meta.description,
      tags: meta.tags || [],
      appBlock,
      settingCount: theme.settingCount
    });
  }

  const blockCount = Object.keys(appBlockFiles).length;
  if (blockCount > LIMITS.appBlocks) errors.push(`${blockCount} app blocks, the extension limit is ${LIMITS.appBlocks}`);
  const extLiquidBytes = Object.values(appBlockFiles).reduce((n, f) => n + Buffer.byteLength(f), 0);
  if (extLiquidBytes > LIMITS.extensionLiquidBytes) {
    errors.push(`App block Liquid is ${(extLiquidBytes / 1024).toFixed(1)} KB, the extension limit is 100 KB`);
  }

  if (errors.length) {
    console.error('Build failed:\n- ' + errors.join('\n- '));
    process.exit(1);
  }

  console.log(
    `${catalog.length} sections, ${blockCount} app blocks (${(extLiquidBytes / 1024).toFixed(1)} KB of 100 KB app-block Liquid)`
  );
  if (checkOnly) return;

  fs.rmSync(OUT_SECTIONS, { recursive: true, force: true });
  fs.mkdirSync(OUT_SECTIONS, { recursive: true });
  for (const [name, content] of Object.entries(themeFiles)) fs.writeFileSync(path.join(OUT_SECTIONS, name), content);
  fs.writeFileSync(path.join(OUT, 'catalog.json'), JSON.stringify(catalog, null, 2) + '\n');

  // Regenerate the app-block extension from scratch (only wb-* files are ours).
  for (const sub of ['blocks', 'assets', 'snippets']) {
    const d = path.join(EXT, sub);
    fs.mkdirSync(d, { recursive: true });
    for (const f of fs.readdirSync(d)) if (f.startsWith('wb-')) fs.rmSync(path.join(d, f));
  }
  for (const [name, content] of Object.entries(appBlockFiles)) fs.writeFileSync(path.join(EXT, 'blocks', name), content);
  for (const [name, content] of Object.entries(appAssets)) fs.writeFileSync(path.join(EXT, 'assets', name), content);
}

main();
