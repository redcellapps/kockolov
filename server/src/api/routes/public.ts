import { createRequire } from 'node:module';
import { LANDINGS } from '../../seo/landings.js';
import { readFile } from 'node:fs/promises';
import path from 'node:path';
import type { FastifyInstance, FastifyReply } from 'fastify';
import { config } from '../../config.js';
import { one, query } from '../../db.js';
import { cached, firstPicture, renderCollectionCard, renderInstagramCard, renderListingCard, renderSetCard } from '../../seo/og.js';
import { readImage } from '../../listings/images.js';
import { keyPart, sendCard, setCardFor } from '../../seo/cards.js';
import { loadAdCard, loadCollection, loadSet, version } from '../../seo/pages.js';
import { listPosts } from '../../blog/posts.js';
import { getPost } from '../../social/instagram.js';

const UUID = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;
const site = () => config.APP_URL.replace(/\/$/, '');

/** Unsubscribe links from the morning e-mail, robots.txt, the sitemap and link-preview images. No login needed. */
export async function publicRoutes(app: FastifyInstance) {
  // mail clients send the one-click unsubscribe (RFC 8058) as a form post
  app.addContentTypeParser('application/x-www-form-urlencoded', { parseAs: 'string' }, (_req, body, done) => done(null, body));

  async function byToken(token: string) {
    if (!UUID.test(token)) return null;
    return one<{ id: number; email: string; digest_enabled: boolean; news_enabled: boolean }>(
      'SELECT id, email, digest_enabled, news_enabled FROM users WHERE unsubscribe_token = $1',
      [token],
    );
  }

  app.get<{ Params: { token: string } }>('/api/unsubscribe/:token', async (req, reply) => {
    const u = await byToken(req.params.token);
    if (!u) return reply.code(404).send({ error: 'Link za odjavu nije ispravan.' });
    return { email: u.email, digestEnabled: u.digest_enabled, newsEnabled: u.news_enabled };
  });

  // POST without a body = the "Odjavi me" button or a mail client's one-click unsubscribe;
  // ?list=news for the news e-mails, otherwise the morning digest
  app.post<{ Params: { token: string }; Querystring: { on?: string; list?: string } }>('/api/unsubscribe/:token', async (req, reply) => {
    const u = await byToken(req.params.token);
    if (!u) return reply.code(404).send({ error: 'Link za odjavu nije ispravan.' });
    const on = req.query.on === '1';
    if (req.query.list === 'news') {
      await query('UPDATE users SET news_enabled = $2 WHERE id = $1', [u.id, on]);
      return { ok: true, newsEnabled: on, digestEnabled: u.digest_enabled };
    }
    await query('UPDATE users SET digest_enabled = $2 WHERE id = $1', [u.id, on]);
    return { ok: true, digestEnabled: on, newsEnabled: u.news_enabled };
  });

  // Country flags for the admin's user list, served from the country-flag-icons package (only the ones shown get loaded)
  const flagDir = path.join(path.dirname(createRequire(import.meta.url).resolve('country-flag-icons')), '3x2');
  app.get('/flags/:file', async (req, reply) => {
    const { file } = req.params as { file: string };
    if (!/^[a-z]{2}\.svg$/.test(file)) return reply.code(404).send();
    try {
      const svg = await readFile(path.join(flagDir, `${file.slice(0, 2).toUpperCase()}.svg`));
      return reply.type('image/svg+xml').header('Cache-Control', 'public, max-age=2592000').send(svg);
    } catch {
      return reply.code(404).send();
    }
  });

  // IndexNow's key file: proves to Bing & co. that the pages we report are ours
  if (config.INDEXNOW_KEY) {
    const key = config.INDEXNOW_KEY;
    app.get(`/${key}.txt`, async (_req, reply) => reply.type('text/plain; charset=utf-8').send(key));
  }

  app.get('/robots.txt', async (_req, reply) => {
    reply.type('text/plain; charset=utf-8').header('Cache-Control', 'public, max-age=3600');
    if (!config.PUBLIC_MODE) return 'User-agent: *\nDisallow: /\n';
    // /api/ stays open: Google draws the pages with JavaScript and needs the API for their content
    // (the API's own answers carry X-Robots-Tag: noindex, so they never show up in search)
    return [
      'User-agent: *',
      'Disallow: /admin',
      'Disallow: /nalog',
      'Disallow: /tv',
      'Disallow: /pracenje',
      'Disallow: /zelje/',
      'Disallow: /poziv/',
      'Disallow: /potvrda/',
      'Disallow: /odjava/',
      // Oglasi: private pages (inbox, own ads, forms). The public list and ad pages stay open.
      'Disallow: /poruke',
      'Disallow: /moji-oglasi',
      'Disallow: /oglasi/novi',
      'Disallow: /oglasi/*/izmeni',
      '',
      `Sitemap: ${site()}/sitemap.xml`,
      '',
    ].join('\n');
  });

  // ---- link-preview images (1200×630 JPEG); the ?v= in the page's og:image changes with the content ----
  const jpgName = (file: string) => (file.endsWith('.jpg') ? decodeURIComponent(file.slice(0, -4)) : null);

  app.get<{ Params: { file: string } }>('/og/set/:file', async (req, reply) => {
    const setNum = jpgName(req.params.file);
    const s = config.PUBLIC_MODE && setNum ? await loadSet(setNum) : null;
    if (!s) return reply.code(404).send('');
    const { card, key, prefix, alternatives } = setCardFor(s);
    return sendCard(reply, key, prefix, () => renderSetCard(card, alternatives));
  });

  // ---- link preview of a second-hand ad: its photo, title, price and condition, drawn like a set's card ----
  app.get<{ Params: { file: string } }>('/og/oglas/:file', async (req, reply) => {
    const id = Number(jpgName(req.params.file));
    const ad = config.LISTINGS_MODE === 'on' && Number.isSafeInteger(id) ? await loadAdCard(id) : null;
    if (!ad) return reply.code(404).send('');
    const prefix = `ad-${id}-`;
    const photo = ad.file ? await readImage(ad.file).catch(() => null) : null;
    const card = { title: ad.title, conditionLabel: ad.conditionLabel, city: ad.city, priceRsd: ad.price_rsd, setNum: ad.set_num, photo: null as Buffer | null };
    return sendCard(reply, `${prefix}${version({ ...card, file: ad.file })}`, prefix, () => renderListingCard({ ...card, photo }));
  });

  // ---- the Instagram "set dana" picture (1080×1350), drawn from what the post froze; Instagram itself
  // fetches it from here when the worker publishes ----
  app.get<{ Params: { file: string } }>('/og/ig/:file', async (req, reply) => {
    const id = Number(jpgName(req.params.file));
    const p = Number.isSafeInteger(id) && id > 0 ? await getPost(id) : null;
    if (!p) return reply.code(404).send('');
    const prefix = `ig-${id}-`;
    const buf = await cached(`${prefix}${version(p.card)}`, () => renderInstagramCard(p.card), prefix);
    return reply.type('image/jpeg').header('Cache-Control', 'public, max-age=86400').send(buf);
  });

  // ---- product pictures, squared on white and shrunk (the TV app's WebGL textures need a same-origin
  // picture with CORS headers, which the shops' CDNs don't send; the full-size photos are also too big
  // for a TV's memory). ?w= is one of the fixed sizes so the disk cache (OG_CACHE_DIR/pics) stays small. ----
  const PICTURE_SIZES = [160, 320, 640];
  app.get<{ Params: { file: string }; Querystring: { w?: string } }>('/media/set/:file', async (req, reply) => {
    const setNum = jpgName(req.params.file);
    const w = Number(req.query.w) || 320;
    if (!setNum || !PICTURE_SIZES.includes(w)) return reply.code(404).send('');
    const s = await loadSet(setNum);
    const pic = s ? await firstPicture([s.image_url, ...s.alt_images], w) : null;
    if (!pic) return reply.code(404).send('');
    const buf = Buffer.from(pic.slice(pic.indexOf(',') + 1), 'base64');
    return reply.type('image/jpeg').header('Cache-Control', 'public, max-age=86400').send(buf);
  });

  async function collection(reply: import('fastify').FastifyReply, kind: 'home' | 'deals' | 'theme' | 'crni-petak' | 'bozic', slug?: string) {
    const c = config.PUBLIC_MODE ? await loadCollection(kind, slug) : null;
    if (!c) return reply.code(404).send('');
    const card = { title: c.title, subtitle: c.subtitle, items: c.items.map((i) => ({ imageUrl: i.image_url, price: i.best_price })) };
    const prefix = `col-${kind}${slug ? `_${keyPart(slug)}` : ''}-`;
    return sendCard(reply, `${prefix}${version(card)}`, prefix, () => renderCollectionCard(card));
  }
  app.get('/og/home.jpg', (_req, reply) => collection(reply, 'home'));
  app.get('/og/deals.jpg', (_req, reply) => collection(reply, 'deals'));
  app.get('/og/crni-petak.jpg', (_req, reply) => collection(reply, 'crni-petak'));
  app.get('/og/bozic.jpg', (_req, reply) => collection(reply, 'bozic'));
  app.get<{ Params: { file: string } }>('/og/theme/:file', (req, reply) => {
    const slug = jpgName(req.params.file);
    return slug ? collection(reply, 'theme', slug) : reply.code(404).send('');
  });

  // one index and two sitemaps: pages and themes, sets in stock; Search Console then shows for each
  // group how many URLs Google has taken in. Sets no public shop has in stock are left out (their pages
  // carry noindex, see setPage in seo/pages.ts) and come back once a shop has them again.
  const xml = (reply: FastifyReply, urls: string[]) =>
    reply
      .type('application/xml; charset=utf-8')
      .header('Cache-Control', 'public, max-age=3600')
      .send(['<?xml version="1.0" encoding="UTF-8"?>', '<urlset xmlns="http://www.sitemaps.org/schemas/sitemap/0.9">', ...urls, '</urlset>'].join('\n'));
  const url = (path: string, lastmod?: string) =>
    `<url><loc>${site()}${path}</loc>${lastmod ? `<lastmod>${lastmod}</lastmod>` : ''}</url>`;
  const setUrls = async () =>
    (
      // last change of anything the page shows: a price or stock change (price history), a new offer, or the
      // set's own details (name, picture, LEGO Store text); Google picks what to crawl again by this date
      await query<{ set_num: string; updated: string }>(
        `SELECT o.set_num,
                to_char(greatest(max(o.price_changed_at), max(o.first_seen), max(s.updated_at), max(h.last)) AT TIME ZONE 'UTC', 'YYYY-MM-DD') AS updated
           FROM public_offers o
           JOIN sets s ON s.set_num = o.set_num
           LEFT JOIN LATERAL (SELECT max(ph.recorded_at) AS last FROM price_history ph WHERE ph.offer_id = o.id) h ON true
          WHERE o.set_num IS NOT NULL AND o.active
          GROUP BY o.set_num
         HAVING bool_or(o.in_stock) ORDER BY o.set_num`,
      )
    ).map((r) => url(`/set/${encodeURIComponent(r.set_num)}`, r.updated));

  app.get('/sitemap.xml', async (_req, reply) => {
    if (!config.PUBLIC_MODE) return reply.code(404).send('');
    const today = new Date().toISOString().slice(0, 10);
    const entries = ['pages', 'sets', ...(config.LISTINGS_MODE === 'on' ? ['oglasi'] : [])].map((n) => `<sitemap><loc>${site()}/sitemap-${n}.xml</loc><lastmod>${today}</lastmod></sitemap>`);
    return reply
      .type('application/xml; charset=utf-8')
      .header('Cache-Control', 'public, max-age=3600')
      .send(['<?xml version="1.0" encoding="UTF-8"?>', '<sitemapindex xmlns="http://www.sitemaps.org/schemas/sitemap/0.9">', ...entries, '</sitemapindex>'].join('\n'));
  });

  app.get('/sitemap-pages.xml', async (_req, reply) => {
    if (!config.PUBLIC_MODE) return reply.code(404).send('');
    const themes = await query<{ slug: string }>(
      `SELECT DISTINCT s.theme_slug AS slug FROM sets s JOIN public_offers o ON o.set_num = s.set_num
        WHERE s.theme_slug IS NOT NULL AND o.active AND o.in_stock ORDER BY 1`,
    );
    const posts = await listPosts();
    // lists that change with every morning crawl carry its date
    const crawled = (await one<{ day: string | null }>(
      "SELECT to_char(max(finished_at) AT TIME ZONE 'UTC', 'YYYY-MM-DD') AS day FROM crawl_runs WHERE status = 'ok'",
    ))?.day ?? undefined;
    return xml(reply, [
      url('/', crawled),
      url('/ponude', crawled),
      url('/crni-petak', crawled),
      url('/bozic', crawled),
      url('/akcije', crawled),
      url('/teme', crawled),
      url('/pretraga', crawled),
      url('/privatnost'),
      url('/uslovi'),
      url('/blog', posts[0]?.date),
      ...posts.map((post) => url(`/blog/${post.slug}`, post.date)),
      ...themes.map((t) => url(`/tema/${encodeURIComponent(t.slug)}`, crawled)),
      ...LANDINGS.map((l) => url(l.path, crawled)),
    ]);
  });

  app.get('/sitemap-oglasi.xml', async (_req, reply) => {
    if (!config.PUBLIC_MODE || config.LISTINGS_MODE !== 'on') return reply.code(404).send('');
    const ads = await query<{ id: string; updated: string }>(
      `SELECT id::text, to_char(updated_at AT TIME ZONE 'UTC', 'YYYY-MM-DD') AS updated
         FROM listings WHERE status = 'active' AND expires_at > now() ORDER BY id DESC LIMIT 5000`,
    );
    return xml(reply, [url('/oglasi'), ...ads.map((a) => url(`/oglasi/${a.id}`, a.updated))]);
  });

  app.get('/sitemap-sets.xml', async (_req, reply) => (config.PUBLIC_MODE ? xml(reply, await setUrls()) : reply.code(404).send('')));
}
