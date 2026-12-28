// Cloudflare Pages Function: same media cache / direct-from-Telegram logic as worker/index.js.
// Only the media paths below are routed here (see _routes.json written by tools/build-pages.js),
// so static files stay on Pages' unlimited free tier.
import worker from '../../worker/index.js';
export const onRequest = (ctx) => worker.fetch(ctx.request, ctx.env, ctx);
