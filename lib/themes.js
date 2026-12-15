// Theme helpers: list themes, see which of our sections a theme has, and
// write or remove section files.
//
// Writing theme files (themeFilesUpsert / themeFilesDelete) needs the
// write_themes scope AND an exemption that Shopify grants per app. Until the
// exemption is granted, leave THEME_FILE_WRITES unset: the app then offers
// the theme editor deep link (app blocks) and a code download instead.
const { catalog, versionFromSource } = require('./catalog');

const THEME_GID = (id) => `gid://shopify/OnlineStoreTheme/${id}`;
const THEME_ID_RE = /^\d+$/;

function themeWritesEnabled() {
  return process.env.THEME_FILE_WRITES === 'enabled';
}

async function listThemes(client) {
  const { data } = await client.request(`
    query {
      themes(first: 25, roles: [MAIN, UNPUBLISHED, DEVELOPMENT]) {
        nodes { id name role updatedAt }
      }
    }
  `);
  return data.themes.nodes
    .map((t) => ({ id: t.id.split('/').pop(), name: t.name, role: t.role, updatedAt: t.updatedAt }))
    .sort((a, b) => (a.role === 'MAIN' ? -1 : b.role === 'MAIN' ? 1 : 0));
}

async function mainThemeId(client) {
  const { data } = await client.request(`query { themes(first: 1, roles: [MAIN]) { nodes { id } } }`);
  const node = data.themes.nodes[0];
  return node ? node.id.split('/').pop() : null;
}

// Returns [{ id, filename, version }] for every wb- section file in the theme.
async function installedSections(client, themeId) {
  const known = new Set(catalog().map((i) => i.handle));
  const found = [];
  let after = null;
  for (let page = 0; page < 5; page++) {
    const { data } = await client.request(
      `
        query Files($id: ID!, $after: String) {
          theme(id: $id) {
            files(filenames: ["sections/wb-*.liquid"], first: 50, after: $after) {
              nodes {
                filename
                body { ... on OnlineStoreThemeFileBodyText { content } }
              }
              pageInfo { hasNextPage endCursor }
            }
          }
        }
      `,
      { variables: { id: THEME_GID(themeId), after } }
    );
    if (!data.theme) throw Object.assign(new Error('Theme not found'), { status: 404 });
    for (const f of data.theme.files.nodes) {
      const handle = f.filename.replace(/^sections\//, '').replace(/\.liquid$/, '');
      if (!known.has(handle)) continue;
      found.push({
        id: handle.replace(/^wb-/, ''),
        filename: f.filename,
        version: versionFromSource(f.body && f.body.content),
      });
    }
    if (!data.theme.files.pageInfo.hasNextPage) break;
    after = data.theme.files.pageInfo.endCursor;
  }
  return found;
}

async function writeSection(client, themeId, item, source) {
  const { data } = await client.request(
    `
      mutation Upsert($themeId: ID!, $files: [OnlineStoreThemeFilesUpsertFileInput!]!) {
        themeFilesUpsert(themeId: $themeId, files: $files) {
          upsertedThemeFiles { filename }
          userErrors { field message }
        }
      }
    `,
    {
      variables: {
        themeId: THEME_GID(themeId),
        files: [{ filename: `sections/${item.handle}.liquid`, body: { type: 'TEXT', value: source } }],
      },
    }
  );
  const errors = data.themeFilesUpsert.userErrors;
  if (errors.length) throw Object.assign(new Error(errors.map((e) => e.message).join('; ')), { status: 422 });
  return data.themeFilesUpsert.upsertedThemeFiles;
}

async function removeSection(client, themeId, item) {
  const { data } = await client.request(
    `
      mutation Remove($themeId: ID!, $files: [String!]!) {
        themeFilesDelete(themeId: $themeId, files: $files) {
          deletedThemeFiles { filename }
          userErrors { field message }
        }
      }
    `,
    { variables: { themeId: THEME_GID(themeId), files: [`sections/${item.handle}.liquid`] } }
  );
  const errors = data.themeFilesDelete.userErrors;
  if (errors.length) throw Object.assign(new Error(errors.map((e) => e.message).join('; ')), { status: 422 });
  return data.themeFilesDelete.deletedThemeFiles;
}

// Theme editor links. App blocks can be added straight into a new section.
function editorUrl(shop, themeId, { template = 'index', appBlockHandle } = {}) {
  let url = `https://${shop}/admin/themes/${themeId}/editor?template=${encodeURIComponent(template)}`;
  if (appBlockHandle) {
    url += `&addAppBlockId=${process.env.SHOPIFY_API_KEY}/${appBlockHandle}&target=newAppsSection`;
  }
  return url;
}

module.exports = {
  THEME_ID_RE,
  themeWritesEnabled,
  listThemes,
  mainThemeId,
  installedSections,
  writeSection,
  removeSection,
  editorUrl,
};
