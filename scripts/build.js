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
  appBlockStatic: 6, // headers and paragraphs per app block, enforced at deploy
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

const LITE_HEADERS = {
  Spacing: 'Spacing & layout',
  Layout: 'Spacing & layout',
  Colors: 'Colors, text & buttons',
  Typography: 'Colors, text & buttons',
  Buttons: 'Colors, text & buttons',
};

// Checks the schema rules Shopify enforces when a theme or app version is
// saved, so a bad default fails here instead of at deploy.
function validateSettings(where, settings, errors) {
  const ids = new Set();
  for (const s of settings) {
    const at = `${where} ${s.id || s.type}`;
    if (s.id) {
      if (ids.has(s.id)) errors.push(`${at}: duplicate setting id`);
      ids.add(s.id);
    }
    if (s.default === '') errors.push(`${at}: empty default, leave it out instead`);
    if (s.type === 'range') {
      const steps = (s.max - s.min) / s.step;
      if (steps > 101) errors.push(`${at}: range has ${steps} steps, the limit is 101`);
      if (!Number.isInteger(steps)) errors.push(`${at}: min to max must be whole steps`);
      if (typeof s.default !== 'number') errors.push(`${at}: range needs a number default`);
      else if (s.default < s.min || s.default > s.max) errors.push(`${at}: default ${s.default} is outside ${s.min} to ${s.max}`);
      else if (!Number.isInteger(Math.round(((s.default - s.min) / s.step) * 1e6) / 1e6)) errors.push(`${at}: default ${s.default} is not on a step`);
    }
    if ((s.type === 'select' || s.type === 'radio') && s.default !== undefined && !s.options.some((o) => o.value === s.default)) {
      errors.push(`${at}: default is not one of the options`);
    }
    if (s.type === 'url' && s.default !== undefined) errors.push(`${at}: url settings can't have a default here`);
    if (s.type === 'richtext' && s.default && !/^<(p|ul|ol|h[1-6])[ >]/.test(s.default)) errors.push(`${at}: richtext default must start with a <p> or list tag`);
  }
}

function stripLite(setting) {
  const { lite, ...rest } = setting;
  return rest;
}

function sharedSettings(meta, { lite, only }) {
  const exclude = new Set(meta.exclude || []);
  const keep = only ? new Set(only) : null;
  const defaults = meta.defaults || {};
  const out = [];
  let lastHeader = null;
  for (const group of GROUPS) {
    const items = group.settings
      .filter((s) => !exclude.has(s.id) && (keep ? keep.has(s.id) : !lite || s.lite))
      .map((s) => {
        const copy = stripLite(s);
        if (Object.prototype.hasOwnProperty.call(defaults, s.id)) copy.default = defaults[s.id];
        if (lite && copy.visible_if) copy.visible_if = copy.visible_if.replace(/section\.settings/g, 'block.settings');
        return copy;
      });
    if (!items.length) continue;
    // App blocks allow at most 6 headers and paragraphs, so their groups share
    // fewer, broader headers.
    const title = lite ? LITE_HEADERS[group.header] || group.header : group.header;
    if (title !== lastHeader) {
      out.push({ type: 'header', content: title, ...(group.info && !lite ? { info: group.info } : {}) });
      lastHeader = title;
    }
    out.push(...items);
  }
  return out;
}

function countIds(settings) {
  return settings.filter((s) => s.id).length;
}


// ---- Slot app blocks -------------------------------------------------------
// App blocks can't hold blocks, so a section whose items are blocks (FAQ
// questions, logos, badges) gets a fixed number of numbered "slots" in its app
// block version instead: question_1, answer_1, question_2 ... Empty slots are
// skipped. Configured in section.json:
//   "appBlock": { "slots": 6, "keys": ["question"], "fields": ["question", "answer"],
//                 "shared": ["padding_top", ...], "omit": ["own_setting_id"] }
// keys: a slot shows when any of these fields is filled in.
// fields: which block settings each slot gets (default: all of them).
// shared: which shared settings the app block keeps (default: MINI_SHARED).
// omit: section settings left out of the app block.

const MINI_SHARED = ['padding_top', 'padding_bottom', 'bg_color', 'text_color', 'accent_color', 'heading_size', 'animation'];
const NO_DEFAULT_TYPES = new Set(['image_picker', 'collection', 'product', 'url', 'video', 'video_url', 'page', 'blog', 'article', 'link_list']);

function slotSettings(meta, cfg, errors, id) {
  const blockDef = (meta.blocks || [])[0];
  if (!blockDef || meta.blocks.length !== 1) {
    errors.push(`${id}: slot app blocks need exactly one block type`);
    return { fields: [], settings: [] };
  }
  const fieldIds = cfg.fields || blockDef.settings.filter((f) => f.id).map((f) => f.id);
  const fields = fieldIds.map((fid) => {
    const f = blockDef.settings.find((x) => x.id === fid);
    if (!f) errors.push(`${id}: appBlock field "${fid}" is not a ${blockDef.type} setting`);
    return f;
  }).filter(Boolean);
  const keys = new Set(cfg.keys || [fields[0] && fields[0].id]);
  for (const k of keys) if (!fieldIds.includes(k)) errors.push(`${id}: appBlock key "${k}" must be one of its fields`);
  const presets = meta.presetBlocks || [];
  const out = [];
  for (let i = 1; i <= cfg.slots; i++) {
    const preset = (presets[i - 1] && presets[i - 1].settings) || null;
    for (const f of fields) {
      const { default: def, info, ...rest } = f;
      const copy = { ...rest, id: `${f.id}_${i}`, label: `${f.label} ${i}` };
      let value;
      if (preset && Object.prototype.hasOwnProperty.call(preset, f.id)) value = preset[f.id];
      else if (!keys.has(f.id) || preset) value = def; // later slots start empty
      if (NO_DEFAULT_TYPES.has(f.type)) value = undefined;
      // Empty slots keep only the defaults Shopify needs (ranges, selects).
      if (!preset && !['range', 'select', 'radio', 'checkbox'].includes(f.type)) value = undefined;
      if (value !== undefined && value !== '') copy.default = value;
      out.push(copy);
    }
  }
  return { fields, keys: [...keys], settings: out };
}

// Splits Liquid into tag tokens and text so for/endfor can be matched.
function liquidTokens(src) {
  const re = /{%-?[\s\S]*?-?%}/g;
  const out = [];
  let last = 0;
  let m;
  while ((m = re.exec(src))) {
    if (m.index > last) out.push({ text: src.slice(last, m.index) });
    const name = (m[0].match(/^{%-?\s*(\w+)/) || [])[1];
    out.push({ text: m[0], tag: name });
    last = re.lastIndex;
  }
  if (last < src.length) out.push({ text: src.slice(last) });
  return out;
}

function slotBody(body, cfg, slot) {
  const n = cfg.slots;
  const present = slot.keys.map((k) => `b_${k} != blank`).join(' or ');
  const assigns = (indent) =>
    slot.fields.map((f) => `${indent}assign wb_k = '${f.id}_' | append: wb_i\n${indent}assign b_${f.id} = s[wb_k]`).join('\n');
  const prelude = [
    '{%- liquid',
    '  assign wb_n = 0',
    `  for wb_i in (1..${n})`,
    assigns('    '),
    `    if ${present}`,
    '      assign wb_n = wb_n | plus: 1',
    '    endif',
    '  endfor',
    '-%}'
  ].join('\n');

  const needsCount = /section\.blocks\.size|forloop\.last/.test(body);
  const tokens = liquidTokens(body);
  let out = '';
  for (let i = 0; i < tokens.length; i++) {
    const t = tokens[i];
    if (!(t.tag === 'for' && /for\s+block\s+in\s+section\.blocks/.test(t.text))) {
      out += t.text;
      continue;
    }
    // Find the matching endfor, rewriting only this loop's own level.
    let depth = 1;
    let inner = '';
    let j = i + 1;
    for (; j < tokens.length; j++) {
      const u = tokens[j];
      if (u.tag === 'for') depth++;
      if (u.tag === 'endfor') depth--;
      if (depth === 0) break;
      let text = u.text;
      if (depth === 1) {
        text = text
          .replace(/forloop\.index0/g, 'wb_c0')
          .replace(/forloop\.index/g, 'wb_c')
          .replace(/forloop\.first/g, 'wb_c == 1')
          .replace(/forloop\.last/g, 'wb_c == wb_n');
      }
      inner += text;
    }
    if (j >= tokens.length) throw new Error('for block in section.blocks has no endfor');
    inner = inner
      .replace(/{%-?\s*assign\s+b\s*=\s*block\.settings\s*-?%}/g, '')
      .replace(/\s*{{\s*block\.shopify_attributes\s*}}/g, '')
      .replace(/block\.settings\.(\w+)/g, 'b_$1')
      .replace(/(^|[^\w.])b\.(\w+)/g, '$1b_$2');
    out += [
      '{%- assign wb_c = 0 -%}',
      `{%- for wb_i in (1..${n}) -%}`,
      '{%- liquid',
      assigns('  '),
      '-%}',
      `{%- if ${present} -%}`,
      '{%- assign wb_c = wb_c | plus: 1 -%}{%- assign wb_c0 = wb_c | minus: 1 -%}'
    ].join('\n') + inner + '{%- endif -%}{%- endfor -%}';
    i = j;
  }
  out = out.replace(/section\.blocks\.size/g, 'wb_n');
  if (/section\.blocks|block\.settings/.test(out)) throw new Error('block references left after slot rewrite');
  return needsCount ? prelude + '\n' + out : out;
}

// App block labels go into the extension's schema locale file as short
// t: keys. Locale files don't count toward the 100 KB Liquid cap; the labels
// merchants see are unchanged.
const schemaStrings = new Map();
function tKey(text) {
  if (typeof text !== 'string' || !text) return text;
  if (!schemaStrings.has(text)) schemaStrings.set(text, schemaStrings.size.toString(36));
  return `t:s.${schemaStrings.get(text)}`;
}
function translateSettings(settings) {
  return settings.map((st) => {
    const copy = { ...st };
    for (const k of ['label', 'info', 'content']) if (copy[k]) copy[k] = tKey(copy[k]);
    if (Array.isArray(copy.options)) copy.options = copy.options.map((o) => ({ ...o, label: tKey(o.label) }));
    return copy;
  });
}

function header(meta, id, kind) {
  return `{%- comment -%} Sectionova · wb-${id} v${meta.version} (${kind}) · generated from sections/${id}/, edit the source and run npm run build {%- endcomment -%}`;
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

function buildAppBlock(id, meta, body, hasCss, hasJs, errors) {
  const cfg = typeof meta.appBlock === 'object' ? meta.appBlock : null;
  const omit = new Set((cfg && cfg.omit) || []);
  const own = ownSettings(meta, { lite: true }).filter((s) => !omit.has(s.id));
  const shared = sharedSettings(meta, { lite: true, only: cfg ? cfg.shared || MINI_SHARED : null });
  let items = [];
  if (cfg) {
    const slot = slotSettings(meta, cfg, errors, id);
    items = [{ type: 'header', content: 'Items' }, ...slot.settings];
    try {
      body = slotBody(body, cfg, slot);
    } catch (err) {
      errors.push(`${id}: ${err.message}`);
    }
  }
  // Icons live in one shared snippet so each block doesn't carry its own copy.
  body = body.split(iconsLiquid).join("{% render 'wb-icon', icon_name: icon_name %}");
  const settings = [...(own.length ? [{ type: 'header', content: 'Content' }, ...own] : []), ...items, ...shared].map((s) =>
    s.visible_if ? { ...s, visible_if: s.visible_if.replace(/section\.settings/g, 'block.settings') } : s
  );
  const ids = new Set(settings.filter((s) => s.id).map((s) => s.id));
  const has = (sid) => ids.has(sid);

  const schema = { name: meta.schemaName || meta.name, target: 'section', settings: translateSettings(settings) };
  if (hasCss) schema.stylesheet = `wb-${id}.css`;
  if (hasJs) schema.javascript = `wb-${id}.js`;

  // Indentation is dropped: app block Liquid counts toward a 100 KB cap.
  body = body.split('\n').map((l) => l.trim()).filter(Boolean).join('\n');
  const liquid = [
    `{%- comment -%} Generated, edit sections/${id} {%- endcomment -%}`,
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
    JSON.stringify(schema),
    '{% endschema %}',
    ''
  ].join('\n');

  return { liquid, settingCount: countIds(settings), settings };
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
    validateSettings(`${id}:`, theme.settings, errors);
    for (const b of meta.blocks || []) validateSettings(`${id} block ${b.type}:`, b.settings || [], errors);
    if (theme.settingCount > LIMITS.sectionSettings) {
      errors.push(`${id}: ${theme.settingCount} settings, the limit is ${LIMITS.sectionSettings}. Move repeating content into blocks or exclude shared settings.`);
    }
    if (Buffer.byteLength(theme.liquid) > LIMITS.sectionBytes) errors.push(`${id}: theme section is over 256 KB`);
    themeFiles[`wb-${id}.liquid`] = theme.liquid;

    let appBlock = false;
    if (meta.appBlock) {
      if (meta.blocks && meta.blocks.length && typeof meta.appBlock !== 'object') {
        errors.push(`${id}: app blocks can't contain blocks, give "appBlock" a slots setup or remove the blocks`);
      } else {
        const ab = buildAppBlock(id, meta, body, Boolean(css), Boolean(js), errors);
        if (ab.settingCount > LIMITS.appBlockSettings) {
          errors.push(`${id}: app block has ${ab.settingCount} settings, the limit is ${LIMITS.appBlockSettings}`);
        }
        validateSettings(`${id} app block:`, ab.settings, errors);
        const statics = ab.settings.filter((s) => s.type === 'header' || s.type === 'paragraph').length;
        if (statics > LIMITS.appBlockStatic) {
          errors.push(`${id}: app block has ${statics} headers and paragraphs, the limit is ${LIMITS.appBlockStatic}`);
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

  const appSnippets = Object.values(appBlockFiles).some((f) => f.includes("render 'wb-icon'"))
    ? { 'wb-icon.liquid': iconsLiquid + '\n' }
    : {};
  const blockCount = Object.keys(appBlockFiles).length;
  if (blockCount > LIMITS.appBlocks) errors.push(`${blockCount} app blocks, the extension limit is ${LIMITS.appBlocks}`);
  const extLiquidBytes = [...Object.values(appBlockFiles), ...Object.values(appSnippets)].reduce((n, f) => n + Buffer.byteLength(f), 0);
  if (extLiquidBytes > LIMITS.extensionLiquidBytes) {
    errors.push(`App block Liquid is ${(extLiquidBytes / 1024).toFixed(1)} KB, the extension limit is 100 KB`);
  }

  if (process.env.WB_SIZES) for (const [n, f] of Object.entries(appBlockFiles)) { const sch = f.slice(f.indexOf('{% schema %}')); console.log(n, Buffer.byteLength(f), 'schema', Buffer.byteLength(sch)); }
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
  for (const [name, content] of Object.entries(appSnippets)) fs.writeFileSync(path.join(EXT, 'snippets', name), content);
  const strings = Object.fromEntries([...schemaStrings].map(([text, key]) => [key, text]));
  fs.writeFileSync(path.join(EXT, 'locales', 'en.default.schema.json'), JSON.stringify({ s: strings }, null, 2) + '\n');
}

main();
