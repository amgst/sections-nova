// Wraps a rendered section in a minimal storefront-like page for previews.
function escapeHtml(str) {
  return String(str).replace(/[&<>"']/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' })[c]);
}

function pageHtml(item, rendered) {
  return `<!DOCTYPE html>
<html lang="en">
<head>
<meta charset="UTF-8">
<meta name="viewport" content="width=device-width, initial-scale=1">
<title>${escapeHtml(item.name)} preview</title>
<style>
  html{-webkit-text-size-adjust:100%}
  body{margin:0;background:#fff;color:#1a1a1a;font-family:-apple-system,BlinkMacSystemFont,"Segoe UI",Roboto,"Helvetica Neue",Arial,sans-serif;font-size:16px}
  .wb-preview-form{margin:0}
${rendered.css}
</style>
</head>
<body>
${rendered.html}
<script>
${rendered.js}
</script>
</body>
</html>`;
}

module.exports = { pageHtml, escapeHtml };
