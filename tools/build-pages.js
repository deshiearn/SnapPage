#!/usr/bin/env node
// Builds the static front end for Cloudflare Pages into ./dist
//   Build command:  node tools/build-pages.js        Output directory: dist
// Optional Pages env var:  API_BASE  (default: the Render backend below)
const fs = require('fs'), path = require('path');
const API = (process.env.API_BASE || 'https://snappage-h0fa.onrender.com').replace(/\/+$/, '');
const root = path.join(__dirname, '..'), out = path.join(root, 'dist');
const pkg = require('../package.json');
const ver = `${pkg.version}-${Date.now().toString(36)}`;

fs.rmSync(out, { recursive: true, force: true });
fs.mkdirSync(out, { recursive: true });

// every absolute "/api/..." and "/admin" URL must point at the backend, relative asset URLs stay on Pages
const fix = (s) => s
    .replace(/(["'`(])\/api\/(?!(?:videoStream|tgImage|tgVideo|customEmoji|channelPhoto|badgeEmoji|founderEmoji|premBadgeEmoji|starEmoji)\b)/g, `$1${API}/api/`)   // media stays same-origin: the edge worker caches it
    .replace(/(["'`])\/admin\?/g, `$1${API}/admin?`)
    .replace(/__V__/g, ver).replace(/__VER__/g, ver).replace(/__BOT_ID__/g, '');

function copy(src, dst) {
    fs.mkdirSync(path.dirname(dst), { recursive: true });
    if (/\.(js|html)$/.test(src)) fs.writeFileSync(dst, fix(fs.readFileSync(src, 'utf8')));
    else fs.copyFileSync(src, dst);
}
(function walk(dir, rel) {
    for (const e of fs.readdirSync(dir, { withFileTypes: true })) {
        const s = path.join(dir, e.name), r = path.join(rel, e.name);
        e.isDirectory() ? walk(s, r) : copy(s, path.join(out, r));
    }
})(path.join(root, 'assets'), 'assets');
copy(path.join(root, 'index.html'), path.join(out, 'index.html'));

fs.writeFileSync(path.join(out, '_headers'), `/assets/*
  Cache-Control: public, max-age=31536000, immutable
/index.html
  Cache-Control: no-cache
/
  Cache-Control: no-cache
`);
// SEO files
fs.writeFileSync(path.join(out, 'robots.txt'), 'User-agent: *\nAllow: /\nDisallow: /admin\n\nSitemap: https://snappages.pages.dev/sitemap.xml\n');
fs.writeFileSync(path.join(out, 'sitemap.xml'), `<?xml version="1.0" encoding="UTF-8"?>\n<urlset xmlns="http://www.sitemaps.org/schemas/sitemap/0.9"><url><loc>https://snappages.pages.dev/</loc><lastmod>${new Date().toISOString().slice(0, 10)}</lastmod><changefreq>daily</changefreq><priority>1.0</priority></url></urlset>\n`);
// Pages Functions only for cached media; everything else is plain static (unlimited free requests)
fs.writeFileSync(path.join(out, '_routes.json'), JSON.stringify({ version: 1, include: ['videoStream', 'tgImage', 'tgVideo', 'customEmoji', 'channelPhoto', 'badgeEmoji', 'founderEmoji', 'premBadgeEmoji', 'starEmoji'].map(n => `/api/${n}/*`), exclude: [] }));
// /admin lives on the backend (needs the Render server + Telegram data) -> redirect, query string is kept
fs.writeFileSync(path.join(out, '_redirects'), `/admin ${API}/admin 302\n/admin/ ${API}/admin 302\n`);
const left = [];
(function scan(d) { for (const e of fs.readdirSync(d, { withFileTypes: true })) { const p = path.join(d, e.name); if (e.isDirectory()) scan(p); else if (/\.(js|html)$/.test(e.name)) { const t = fs.readFileSync(p, 'utf8'); (t.match(/(["'`(])\/api\/(?!(?:videoStream|tgImage|tgVideo|customEmoji|channelPhoto|badgeEmoji|founderEmoji|premBadgeEmoji|starEmoji)\b)/g) || []).length && left.push(p); } } })(out);
console.log(`Pages build ok -> dist (API: ${API}, version ${ver})` + (left.length ? `\nWARNING relative /api left in: ${left.join(', ')}` : ''));
