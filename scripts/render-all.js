#!/usr/bin/env node
// Renders every compiled section with its defaults to catch Liquid errors.
// Writes static previews to build/previews/ when --write is passed.
const fs = require('fs');
const path = require('path');
const { renderSectionPreview, renderAppBlockPreview } = require('../lib/previewRenderer');
const { pageHtml } = require('../lib/previewPage');

(async () => {
  const catalog = require('../build/catalog.json');
  const outDir = path.join(__dirname, '..', 'build', 'previews');
  if (process.argv.includes('--write')) fs.mkdirSync(outDir, { recursive: true });
  let failed = 0;
  for (const item of catalog) {
    try {
      const r = await renderSectionPreview(item.handle);
      if (process.argv.includes('--write')) fs.writeFileSync(path.join(outDir, `${item.id}.html`), pageHtml(item, r));
      console.log(`ok   ${item.id} (${(r.html.length / 1024).toFixed(1)} KB html)`);
      if (item.appBlock) {
        const b = await renderAppBlockPreview(item.handle);
        if (/{{|{%|Liquid error/.test(b.html)) throw new Error('app block left Liquid in its output');
        console.log(`ok   ${item.id} app block (${(b.html.length / 1024).toFixed(1)} KB html)`);
      }
    } catch (err) {
      failed++;
      console.log(`FAIL ${item.id}: ${err.message}`);
    }
  }
  process.exit(failed ? 1 : 0);
})();
