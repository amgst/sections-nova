// Renders a compiled theme section (build/sections/wb-<id>.liquid) outside Shopify,
// with the section's own defaults and preset blocks, so the catalog can show a
// live preview. Shopify-only filters get light stand-ins that produce realistic
// markup (placeholder images, formatted prices).

const fs = require('fs');
const path = require('path');
const { Liquid, Tag, TypeGuards } = require('liquidjs');

const { isTagToken } = TypeGuards;
const SECTIONS_DIR = path.join(__dirname, '..', 'build', 'sections');

const RAW_BLOCK = (name) => new RegExp(`{%-?\\s*${name}\\s*-?%}([\\s\\S]*?){%-?\\s*end${name}\\s*-?%}`, 'g');

function makeWrapperTag(endName, open, close) {
  return class extends Tag {
    constructor(tagToken, remainTokens, liquid, parser) {
      super(tagToken, remainTokens, liquid);
      this.args = tagToken.args;
      this.templates = [];
      while (remainTokens.length) {
        const token = remainTokens.shift();
        if (isTagToken(token) && token.name === endName) return;
        this.templates.push(parser.parseToken(token, remainTokens));
      }
      throw new Error(`tag ${tagToken.getText()} not closed`);
    }
    *render(ctx, emitter) {
      const openHtml = typeof open === 'function' ? open(this.args) : open;
      ctx.push({ form: { id: 'preview-form', posted_successfully: false, errors: null } });
      emitter.write(openHtml);
      yield this.liquid.renderer.renderTemplates(this.templates, ctx, emitter);
      emitter.write(close);
      ctx.pop();
    }
    *children() {
      return this.templates;
    }
  };
}

const engine = new Liquid({ extname: '.liquid', strictFilters: false, strictVariables: false });

// Neutral placeholder art, in the spirit of Shopify's own placeholder_svg_tag.
function placeholderSvg(name, cls) {
  const seed = String(name || 'image').split('').reduce((n, c) => n + c.charCodeAt(0), 0);
  const hue = (seed * 37) % 360;
  return `<svg class="${cls || ''}" viewBox="0 0 600 450" preserveAspectRatio="xMidYMid slice" xmlns="http://www.w3.org/2000/svg" role="img" aria-label="Placeholder image"><defs><linearGradient id="g${seed}" x1="0" y1="0" x2="1" y2="1"><stop offset="0" stop-color="hsl(${hue} 30% 86%)"/><stop offset="1" stop-color="hsl(${(hue + 40) % 360} 35% 72%)"/></linearGradient></defs><rect width="600" height="450" fill="url(#g${seed})"/><circle cx="430" cy="130" r="54" fill="hsl(${hue} 40% 94%)" opacity=".8"/><path d="M0 450 L180 230 L300 360 L390 280 L600 450Z" fill="hsl(${(hue + 40) % 360} 30% 60%)" opacity=".55"/></svg>`;
}

function argsToObject(args) {
  const opts = {};
  for (const arg of args) if (Array.isArray(arg)) opts[arg[0]] = arg[1];
  return opts;
}

engine.registerFilter('image_url', (img) => (img && typeof img === 'object' ? img.src : img) || '');
engine.registerFilter('image_tag', (src, ...args) => {
  if (!src) return '';
  const opts = argsToObject(args);
  const cls = opts.class ? ` class="${opts.class}"` : '';
  return `<img src="${src}"${cls} loading="lazy" alt="${opts.alt || ''}">`;
});
engine.registerFilter('placeholder_svg_tag', (name, cls) => placeholderSvg(name, cls));
engine.registerFilter('font_face', () => '');
engine.registerFilter('asset_url', (f) => `/theme-assets/${f}`);
engine.registerFilter('stylesheet_tag', (url) => `<link rel="stylesheet" href="${url}">`);
engine.registerFilter('video_tag', () => '');
engine.registerFilter('payment_button', () => '');
engine.registerFilter('money', (cents) => `$${(Number(cents || 0) / 100).toFixed(2)}`);
engine.registerFilter('money_without_trailing_zeros', (cents) => `$${(Number(cents || 0) / 100).toFixed(2).replace(/\.00$/, '')}`);
engine.registerFilter('handle', (str) =>
  String(str || '')
    .toLowerCase()
    .trim()
    .replace(/[^a-z0-9]+/g, '-')
    .replace(/^-|-$/g, '')
);

engine.registerTag('style', makeWrapperTag('endstyle', '<style>', '</style>'));
engine.registerTag(
  'form',
  makeWrapperTag(
    'endform',
    (args) => `<form class="wb-preview-form" data-form="${String(args).split(',')[0].replace(/['"\s]/g, '')}" onsubmit="event.preventDefault()">`,
    '</form>'
  )
);

function readSection(handle) {
  if (!/^wb-[a-z0-9-]+$/.test(handle)) throw new Error('Invalid section handle');
  return fs.readFileSync(path.join(SECTIONS_DIR, `${handle}.liquid`), 'utf8');
}

function parseSchema(raw) {
  const match = raw.match(/{%-?\s*schema\s*-?%}([\s\S]*?){%-?\s*endschema\s*-?%}/);
  if (!match) throw new Error('No {% schema %} found');
  return JSON.parse(match[1]);
}

function defaultsFrom(settings = []) {
  const out = {};
  for (const field of settings) {
    if (!field.id) continue;
    out[field.id] = Object.prototype.hasOwnProperty.call(field, 'default') ? field.default : '';
  }
  return out;
}

function buildContext(schema) {
  const preset = (schema.presets && schema.presets[0]) || {};
  const settings = { ...defaultsFrom(schema.settings), ...(preset.settings || {}) };
  const blockTypes = Object.fromEntries((schema.blocks || []).map((b) => [b.type, b]));
  const blocks = (preset.blocks || []).map((b, i) => ({
    id: `preview-block-${i}`,
    type: b.type,
    shopify_attributes: '',
    settings: { ...defaultsFrom(blockTypes[b.type] ? blockTypes[b.type].settings : []), ...(b.settings || {}) }
  }));
  return { section: { id: 'preview', settings, blocks, blocks_size: blocks.length } };
}

async function renderSectionPreview(handle) {
  const raw = readSection(handle);
  const schema = parseSchema(raw);
  const css = [];
  const js = [];
  const body = raw
    .replace(RAW_BLOCK('schema'), '')
    .replace(RAW_BLOCK('stylesheet'), (_m, c) => {
      css.push(c);
      return '';
    })
    .replace(RAW_BLOCK('javascript'), (_m, c) => {
      js.push(c);
      return '';
    });
  const html = await engine.parseAndRender(body, buildContext(schema));
  return { html, css: css.join('\n'), js: js.join('\n'), schema };
}

const BLOCKS_DIR = path.join(__dirname, '..', 'extensions', 'section-blocks', 'blocks');
const SNIPPETS_DIR = path.join(__dirname, '..', 'extensions', 'section-blocks', 'snippets');

// Renders a generated app block with its defaults, for the build checks.
async function renderAppBlockPreview(handle) {
  if (!/^wb-[a-z0-9-]+$/.test(handle)) throw new Error('Invalid block handle');
  const raw = fs.readFileSync(path.join(BLOCKS_DIR, `${handle}.liquid`), 'utf8');
  const schema = parseSchema(raw);
  const body = raw.replace(RAW_BLOCK('schema'), '').replace(/{%-?\s*render\s+'([\w-]+)'[^%]*-?%}/g, (_m, name) =>
    fs.readFileSync(path.join(SNIPPETS_DIR, `${name}.liquid`), 'utf8')
  );
  const block = { id: 'preview', type: handle, shopify_attributes: '', settings: defaultsFrom(schema.settings) };
  const html = await engine.parseAndRender(body, { block });
  return { html, schema };
}

module.exports = { renderSectionPreview, renderAppBlockPreview, parseSchema, readSection };
