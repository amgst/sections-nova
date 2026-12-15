// The section catalog, compiled by `npm run build` from sections/<id>/.
const fs = require('fs');
const path = require('path');

const BUILD = path.join(__dirname, '..', 'build');
const ID_RE = /^[a-z0-9][a-z0-9-]*$/;

let cache = null;

function catalog() {
  if (!cache) cache = JSON.parse(fs.readFileSync(path.join(BUILD, 'catalog.json'), 'utf8'));
  return cache;
}

function getItem(id) {
  if (typeof id !== 'string' || !ID_RE.test(id)) return null;
  return catalog().find((item) => item.id === id) || null;
}

// The full theme-section Liquid file for one catalog item.
function sectionSource(item) {
  return fs.readFileSync(path.join(BUILD, 'sections', `${item.handle}.liquid`), 'utf8');
}

// Reads "wb-<id> v1.2.3" from the header comment the build writes into every file.
function versionFromSource(source) {
  const m = /wb-[a-z0-9-]+ v(\d+\.\d+\.\d+)/.exec(String(source).slice(0, 400));
  return m ? m[1] : null;
}

function compareVersions(a, b) {
  const pa = String(a || '0.0.0').split('.').map(Number);
  const pb = String(b || '0.0.0').split('.').map(Number);
  for (let i = 0; i < 3; i++) {
    if ((pa[i] || 0) !== (pb[i] || 0)) return (pa[i] || 0) - (pb[i] || 0);
  }
  return 0;
}

module.exports = { catalog, getItem, sectionSource, versionFromSource, compareVersions };
