import { createHash } from 'node:crypto';
import { config } from '../config.js';
import { one, query } from '../db.js';
import { latestDeals } from '../api/audience.js';
import { buildSearch, buildSummary, type ListSummary } from '../api/search.js';
import { ensureCatalogSet } from '../lib/legoCatalog.js';
import { getPost, listPosts, type BlogPost } from '../blog/posts.js';
import { escapeHtml, rsd, shopLabel } from '../mail/format.js';
import { blackFridayBody, christmasBody, dealsBody, homeBody, landingBody, setBody, themeBody, themesBody } from './body.js';
import { landingFor, type Landing } from './landings.js';
import { themeCopy } from './themeCopy.js';
import { blackFriday } from '../deals/blackFriday.js';
import { christmasSets } from '../deals/christmas.js';
import { OG_HEIGHT, OG_WIDTH, plural } from './og.js';

/**
 * Server-side <head> for every page of the single-page app: title, description, canonical URL,
 * Open Graph / X tags (link previews in Viber, WhatsApp, Facebook…) and schema.org data for Google.
 * Crawlers and preview bots don't run JavaScript, so this has to be in the HTML itself.
 */

const NB = '\u00a0'; // keeps "3 prodavnice" on one line
const SITE = 'Kockolov';

export interface PageMeta {
  status: number;
  title: string;
  description: string;
  path: string;
  canonical?: string;
  robots?: string;
  image?: { url: string; alt: string; width?: number; height?: number };
  type?: 'website' | 'product' | 'article';
  product?: { price: number; availability: 'instock' | 'oos' };
  article?: { published: string; author: string };
  jsonLd?: object[];
  /** the page's main content as plain HTML, for crawlers when the page can't be drawn on the server (see seo/body.ts) */
  body?: string;
  /** false: never drawn on the server (private pages, closed testing) */
  ssr?: false;
  /** a permanent redirect to this path instead of a page */
  redirect?: string;
}

const site = () => config.APP_URL.replace(/\/$/, '');
const abs = (p: string) => (p.startsWith('http') ? p : `${site()}${p}`);
const count = (n: number, one: string, few: string, many: string) =>
  `${new Intl.NumberFormat('sr-RS').format(n)}${NB}${plural(n, one, few, many)}`;
const sets = (n: number) => count(n, 'set', 'seta', 'setova');
/** "u 1 prodavnici", "u 3 prodavnice", "u 5 prodavnica" */
const inShops = (n: number) => count(n, 'prodavnici', 'prodavnice', 'prodavnica');
/** "iz 1 prodavnice", "iz 3 prodavnice", "iz 5 prodavnica" */
const fromShops = (n: number) => count(n, 'prodavnice', 'prodavnice', 'prodavnica');
/** "LEGO Store, Kockarium i Ananas" */
const list = (names: string[]) => (names.length > 1 ? `${names.slice(0, -1).join(', ')} i ${names.at(-1)}` : (names[0] ?? ''));
/** "LEGO® Store Srbija, ABC Kocka, Ananas i još 16": a description stays short with all 19 shops public */
const shortList = (names: string[], shown = 3) =>
  names.length > shown + 1 ? `${names.slice(0, shown).join(', ')} i još ${names.length - shown}` : list(names);

// ---- data ----
export interface SetSeo {
  set_num: string;
  name: string;
  theme_slug: string | null;
  theme_name: string | null;
  image_url: string | null;
  rrp_rsd: number | null;
  best_price: number | null;
  best_shop: string | null;
  best_seller: string | null;
  max_price: number | null;
  any_price: number | null;
  offers_in_stock: number;
  shops_in_stock: number;
  /** other shops' photos of the set, for when its own picture can't be loaded */
  alt_images: string[];
  /** the LEGO Store's product text, one paragraph per line */
  description: string | null;
  pieces: number | null;
  ean: string | null;
  /** when the shops' prices were last read (the morning crawl) */
  last_checked: string | null;
}

export function loadSet(setNum: string): Promise<SetSeo | null> {
  return one<SetSeo>(
    `SELECT s.set_num, s.name, s.theme_slug, t.name AS theme_name, s.image_url, s.rrp_rsd, s.description, s.pieces,
            (SELECT o.ean FROM offers o WHERE o.set_num = s.set_num AND o.ean IS NOT NULL ORDER BY o.shop_id = 'lstore' DESC, o.id LIMIT 1) AS ean,
            (SELECT max(o.last_seen) FROM public_offers o WHERE o.set_num = s.set_num AND o.active) AS last_checked,
            b.price_rsd AS best_price, b.shop_id AS best_shop, b.seller AS best_seller,
            a.max_price, a.any_price, coalesce(a.offers_in_stock, 0) AS offers_in_stock, coalesce(a.shops_in_stock, 0) AS shops_in_stock,
            array(
              SELECT o.image_url FROM offers o
               WHERE o.set_num = s.set_num AND o.active AND o.image_url IS NOT NULL AND o.image_url IS DISTINCT FROM s.image_url
               GROUP BY o.image_url
               ORDER BY min(CASE o.shop_id WHEN 'lstore' THEN 0 WHEN 'kockarium' THEN 1 WHEN 'ananas' THEN 2 ELSE 3 END), o.image_url
               LIMIT 4
            ) AS alt_images
       FROM sets s
       LEFT JOIN themes t ON t.slug = s.theme_slug
       LEFT JOIN LATERAL (
         SELECT price_rsd, shop_id, seller FROM public_offers o
          WHERE o.set_num = s.set_num AND o.active AND o.in_stock ORDER BY price_rsd LIMIT 1
       ) b ON true
       LEFT JOIN LATERAL (
         SELECT max(price_rsd) FILTER (WHERE in_stock) AS max_price, min(price_rsd) AS any_price,
                count(*) FILTER (WHERE in_stock)::int AS offers_in_stock,
                count(DISTINCT shop_id) FILTER (WHERE in_stock)::int AS shops_in_stock
           FROM public_offers o WHERE o.set_num = s.set_num AND o.active
       ) a ON true
      WHERE s.set_num = $1`,
    [setNum],
  );
}

export interface Collection {
  title: string;
  subtitle: string;
  items: { image_url: string | null; best_price: number | null }[];
}

async function siteStats() {
  return (await one<{ sets: number; shops: number; shop_names: string[]; deals: number; max_pct: number | null }>(
    `SELECT (SELECT count(DISTINCT set_num)::int FROM public_offers WHERE active AND in_stock AND set_num IS NOT NULL) AS sets,
            (SELECT count(*)::int FROM shops WHERE enabled AND NOT members_only) AS shops,
            (SELECT coalesce(array_agg(sh.name ORDER BY sh.kind = 'official' DESC, (SELECT count(*) FROM public_offers o WHERE o.shop_id = sh.id AND o.active AND o.in_stock) DESC, sh.name), '{}')
               FROM shops sh WHERE sh.enabled AND NOT sh.members_only) AS shop_names,
            (SELECT count(*)::int FROM deals WHERE ${latestDeals('public')}) AS deals,
            (SELECT max(round(100.0 * (reference_price_rsd - best_price_rsd) / reference_price_rsd))::int
               FROM deals WHERE ${latestDeals('public')} AND reference_price_rsd > best_price_rsd) AS max_pct`,
  ))!;
}

async function topDeals(n: number) {
  return query<{ image_url: string | null; best_price: number | null }>(
    `SELECT s.image_url, d.best_price_rsd AS best_price FROM deals d JOIN sets s ON s.set_num = d.set_num
      WHERE ${latestDeals('public', 'd')} ORDER BY d.rank LIMIT $1`,
    [n],
  );
}

export async function loadCollection(kind: 'home' | 'deals' | 'theme' | 'crni-petak' | 'bozic', slug?: string): Promise<Collection | null> {
  if (kind === 'bozic') {
    const x = await christmasSets();
    const n = (x.advent.summary?.total ?? 0) + (x.xmas.summary?.total ?? 0);
    return {
      title: 'LEGO za Božić',
      subtitle: n ? `Adventski kalendari i božićni setovi sa najnižom cenom: ${sets(n)} na stanju.` : 'Adventski kalendari i božićni setovi sa najnižom cenom.',
      items: [...x.advent.items, ...x.xmas.items].slice(0, 3).map((i) => ({ image_url: i.image_url as string | null, best_price: i.best_price as number | null })),
    };
  }
  if (kind === 'crni-petak') {
    const bf = await blackFriday();
    return {
      title: 'Crni petak: LEGO popusti',
      subtitle: bf.total
        ? `${sets(bf.total)} jeftinije do${NB}−${bf.max_pct}%. Proveravamo da li je popust pravi.`
        : 'Svi LEGO popusti na jednom mestu. Proveravamo da li je popust pravi.',
      items: bf.items.slice(0, 3).map((i) => ({ image_url: i.image_url, best_price: i.best_price })),
    };
  }
  if (kind === 'theme') {
    const theme = await one<{ name: string }>('SELECT name FROM themes WHERE slug = $1', [slug]);
    if (!theme) return null;
    const q = buildSearch({ themes: [slug!], stock: true, sort: 'deal', size: 3 });
    const rows = await query<{ image_url: string | null; best_price: number | null; total: number }>(q.sql, q.params);
    const agg = await one<{ min: number | null; n: number }>(
      `SELECT min(o.price_rsd) AS min, count(DISTINCT o.set_num)::int AS n
         FROM public_offers o JOIN sets s ON s.set_num = o.set_num
        WHERE s.theme_slug = $1 AND o.active AND o.in_stock`,
      [slug],
    );
    const n = agg?.n ?? 0;
    return {
      title: `LEGO ${theme.name}`,
      subtitle: n
        ? `${sets(n)} u ponudi, od ${rsd(agg!.min).replace(' ', NB)}. Uporedi cene i uštedi.`
        : 'Trenutno nema setova na stanju. Prati cene na Kockolovu.',
      items: rows,
    };
  }
  const st = await siteStats();
  const items = await topDeals(3);
  if (kind === 'deals') {
    return {
      title: 'LEGO ponude dana',
      subtitle: st.max_pct
        ? `${count(st.deals, 'najisplativija kupovina', 'najisplativije kupovine', 'najisplativijih kupovina')} danas, do${NB}−${st.max_pct}% u odnosu na redovnu cenu u LEGO® Store-u.`
        : 'Najisplativije LEGO kupovine u srpskim prodavnicama, svakog jutra.',
      items,
    };
  }
  return {
    title: 'Najbolje cene LEGO setova',
    subtitle: `Uporedi cene ${sets(st.sets)} u ${inShops(st.shops)} u Srbiji. Nove ponude svakog jutra.`,
    items,
  };
}

/** Changes whenever the picture would change, so preview caches pick up new prices. */
export const version = (...parts: unknown[]) =>
  createHash('sha1').update(JSON.stringify(parts)).digest('base64url').slice(0, 10);

// ---- pages ----
const DEFAULT: Omit<PageMeta, 'path'> = {
  status: 200,
  title: 'Uporedi cene LEGO kocke i setova u Srbiji | Kockolov',
  description: 'Uporedi cene LEGO kocke i setova u prodavnicama u Srbiji i pronađi najbolju ponudu. Svakog jutra izdvajamo najisplativije kupovine.',
  type: 'website',
};

const PRIVATE_PATHS = ['/prijava', '/registracija', '/zaboravljena-lozinka', '/nalog', '/pracenje', '/admin', '/tv', '/poruke', '/moji-oglasi', '/oglasi/novi'];
const PRIVATE_PREFIXES = ['/poziv/', '/potvrda/', '/odjava/', '/poruke/', '/admin/'];
const PRIVATE_AD_PATH = /^\/oglasi\/[^/]+\/izmeni$/;

/** a path segment as text, or null when it isn't valid (a stray "%"): that page doesn't exist */
function decoded(segment: string): string | null {
  try {
    return decodeURIComponent(segment);
  } catch {
    return null;
  }
}

export async function pageMeta(rawPath: string, params: URLSearchParams): Promise<PageMeta> {
  const p = rawPath.length > 1 ? rawPath.replace(/\/+$/, '') : rawPath;
  // closed testing: nothing gets indexed or previewed in detail
  if (!config.PUBLIC_MODE) return { ...DEFAULT, path: p, robots: 'noindex, nofollow', ssr: false };

  if (PRIVATE_PATHS.includes(p) || PRIVATE_PREFIXES.some((x) => p.startsWith(x)) || PRIVATE_AD_PATH.test(p)) {
    return { ...DEFAULT, path: p, robots: 'noindex, follow', ssr: false };
  }

  if (p === '/oglasi') return adsListPage();
  const adMatch = /^\/oglasi\/(\d+)$/.exec(p);
  if (adMatch) return adPage(adMatch[1]);

  const setMatch = /^\/set\/([^/]+)$/.exec(p);
  if (setMatch) {
    const num = decoded(setMatch[1]);
    if (num != null) return setPage(num);
  }

  if (p === '/') {
    const st = await siteStats();
    const items = await topDeals(3);
    return {
      ...DEFAULT,
      path: '/',
      canonical: '/',
      description: `Uporedi cene LEGO kocke u ${inShops(st.shops)} u Srbiji: ${shortList(st.shop_names)}. ${sets(st.sets)} na stanju, ponude dana i istorija cena, svakog jutra.`.replace(/\u00a0/g, ' '),
      image: { url: `/og/home.jpg?v=${version(st.sets, items[0]?.best_price, items[0]?.image_url)}`, alt: 'Kockolov: najbolje cene LEGO setova' },
      jsonLd: [
        { '@context': 'https://schema.org', '@type': 'WebSite', name: SITE, url: `${site()}/`, inLanguage: 'sr-Latn' },
        // who we are, and our profiles elsewhere: how search engines and AI answers know Kockolov is one thing
        {
          '@context': 'https://schema.org',
          '@type': 'Organization',
          name: SITE,
          url: `${site()}/`,
          logo: `${site()}/icons/icon-512.png`,
          description: 'Poređenje cena LEGO setova u prodavnicama u Srbiji, sa istorijom cena i proverom popusta.',
          areaServed: { '@type': 'Country', name: 'Srbija' },
          sameAs: ['https://www.instagram.com/kockolov', 'https://play.google.com/store/apps/details?id=rs.kockolov.app'],
        },
      ],
      body: await homeBody(),
    };
  }

  if (p === '/akcije') {
    // promotions an admin approved and that are in force now, from shops visitors can see
    const n =
      (await one<{ n: number }>(
        `SELECT count(*)::int AS n FROM promos p JOIN shops sh ON sh.id = p.shop_id
          WHERE p.status = 'approved' AND sh.enabled AND NOT sh.members_only
            AND (p.valid_from IS NULL OR p.valid_from <= current_date) AND (p.valid_until IS NULL OR p.valid_until >= current_date)`,
      ))?.n ?? 0;
    return {
      ...DEFAULT,
      path: p,
      canonical: p,
      title: `Akcije LEGO prodavnica u Srbiji | ${SITE}`,
      description: `Poklon uz kupovinu, popust samo online i popust za više setova u srpskim LEGO prodavnicama${n ? `: ${count(n, 'aktuelna akcija', 'aktuelne akcije', 'aktuelnih akcija')}` : ''}. Svaku akciju proveravamo pre objave.`.replace(/\u00a0/g, ' '),
    };
  }

  if (p === '/bozic') {
    const x = await christmasSets();
    const a = x.advent.summary;
    const parts = [
      a?.total && a.min_price != null ? `${a.total} ${plural(a.total, 'adventski kalendar', 'adventska kalendara', 'adventskih kalendara')} od ${rsd(a.min_price)}` : '',
      x.xmas.summary?.total ? `${x.xmas.summary.total} ${plural(x.xmas.summary.total, 'božićni set', 'božićna seta', 'božićnih setova')}` : '',
    ].filter(Boolean);
    return {
      ...DEFAULT,
      path: p,
      canonical: p,
      title: `LEGO adventski kalendari i božićni setovi: cene u Srbiji | ${SITE}`,
      description: (parts.length
        ? `LEGO za katolički i pravoslavni Božić: ${parts.join(' i ')}, sa najnižim cenama iz prodavnica u Srbiji. Cene proveravamo svakog jutra.`
        : 'LEGO adventski kalendari i božićni setovi za katolički i pravoslavni Božić, sa najnižim cenama iz prodavnica u Srbiji. Cene proveravamo svakog jutra.'
      ).replace(/\u00a0/g, ' '),
      image: { url: `/og/bozic.jpg?v=${version(a?.total, a?.min_price, x.xmas.summary?.total, x.advent.items[0]?.image_url)}`, alt: 'LEGO adventski kalendari i božićni setovi na Kockolovu' },
      body: christmasBody(x, await themeFaqFor('adventski kalendar', x.advent.summary)),
    };
  }

  if (p === '/crni-petak') {
    const bf = await blackFriday();
    return {
      ...DEFAULT,
      path: p,
      canonical: p,
      title: `Crni petak 2026: LEGO popusti i provera cena | ${SITE}`,
      description: (bf.total
        ? `Black Friday LEGO popusti u Srbiji: ${sets(bf.total)} bar 10% jeftinije od LEGO Store-a, do −${bf.max_pct}%. Za svaki popust proveravamo da li je cena zaista najniža u poslednjih 30 dana.`
        : 'Black Friday LEGO popusti u Srbiji na jednom mestu. Za svaki popust proveravamo da li je cena zaista najniža u poslednjih 30 dana.'
      ).replace(/\u00a0/g, ' '),
      image: { url: `/og/crni-petak.jpg?v=${version(bf.total, bf.max_pct, bf.items[0]?.best_price, bf.items[0]?.image_url)}`, alt: 'Crni petak: LEGO popusti na Kockolovu' },
      body: blackFridayBody(bf),
    };
  }

  if (p === '/ponude') {
    const st = await siteStats();
    const items = await topDeals(1);
    // the day of the list itself (before the morning crawl that is still yesterday's)
    const latest = await one<{ day: string | null }>("SELECT max(day) AS day FROM deals WHERE audience = 'public'");
    const day = latest?.day
      ? new Intl.DateTimeFormat('sr-Latn-RS', { day: 'numeric', month: 'long', timeZone: 'UTC' }).format(new Date(`${latest.day}T12:00:00Z`))
      : null;
    return {
      ...DEFAULT,
      path: p,
      canonical: p,
      title: day ? `LEGO na akciji danas: ponude dana, ${day} | ${SITE}` : `LEGO na akciji danas: ponude dana | ${SITE}`,
      description: st.max_pct
        ? `LEGO kocke na akciji danas u prodavnicama u Srbiji: ${st.deals} ponuda, do −${st.max_pct}% u odnosu na redovnu cenu u LEGO Store-u. Lista se osvežava svakog jutra.`
        : 'LEGO kocke na akciji u prodavnicama u Srbiji. Lista se osvežava svakog jutra.',
      image: { url: `/og/deals.jpg?v=${version(st.deals, st.max_pct, items[0]?.best_price)}`, alt: 'LEGO ponude dana na Kockolovu' },
      body: await dealsBody(),
    };
  }

  if (p === '/teme') {
    const top = await query<{ name: string }>(
      `SELECT t.name FROM themes t JOIN sets s ON s.theme_slug = t.slug JOIN public_offers o ON o.set_num = s.set_num
        WHERE o.active AND o.in_stock GROUP BY t.name, t.sort_order ORDER BY count(DISTINCT s.set_num) DESC, t.sort_order LIMIT 3`,
    );
    return {
      ...DEFAULT,
      path: p,
      canonical: p,
      title: top.length ? `LEGO teme: ${top.map((t) => t.name).join(', ')} i ostale | ${SITE}` : `LEGO teme | ${SITE}`,
      description: 'Sve LEGO teme na jednom mestu, sa brojem setova u ponudi i najnižim cenama u srpskim prodavnicama.',
      body: await themesBody(),
    };
  }

  const themeMatch = /^\/tema\/([^/]+)$/.exec(p);
  if (themeMatch) {
    const slug = decoded(themeMatch[1]);
    if (slug != null) return themePage(slug, [...params.keys()].length > 0);
  }

  const landing = landingFor(p);
  if (landing) return landingPage(landing, [...params.keys()].length > 0);

  if (p === '/pretraga') {
    const keys = [...params.keys()];
    const theme = params.get('theme');
    // a single theme has its own address since 19 Nov 2026; old links move there for good
    if (theme && !theme.includes(',') && keys.every((k) => k === 'theme')) {
      return { ...DEFAULT, path: p, redirect: `/tema/${encodeURIComponent(theme)}` };
    }
    // free-text searches and filter combinations are endless: crawl them, don't index them
    return {
      ...DEFAULT,
      path: p,
      canonical: keys.length ? undefined : p,
      title: params.get('q') ? `„${params.get('q')}“: LEGO setovi i cene | ${SITE}` : `Svi LEGO setovi i cene | ${SITE}`,
      robots: keys.length ? 'noindex, follow' : undefined,
    };
  }

  if (p === '/blog') return blogIndex();
  const blogMatch = /^\/blog\/([a-z0-9-]+)$/.exec(p);
  if (blogMatch) return blogPost(blogMatch[1]);

  if (p === '/privatnost') {
    return { ...DEFAULT, path: p, canonical: p, title: `Politika privatnosti | ${SITE}`, description: 'Koje podatke Kockolov čuva, zašto i kako da ostvariš svoja prava.' };
  }
  if (p === '/brisanje-naloga') {
    return { ...DEFAULT, path: p, canonical: p, title: `Brisanje naloga | ${SITE}`, description: 'Kako da obrišeš nalog na Kockolovu (sajt i aplikacija) i šta se tada briše.' };
  }

  // anything else: the app shows "not found", search engines get a real 404
  return { ...DEFAULT, status: 404, path: p, title: `Stranica nije pronađena | ${SITE}`, robots: 'noindex' };
}

const blogCard = (post: BlogPost) => ({
  url: `/og/blog/${post.slug}.jpg?v=${version(post.title, post.description, post.date, post.author, post.image?.file)}`,
  alt: post.title,
});

async function blogIndex(): Promise<PageMeta> {
  const posts = await listPosts();
  return {
    ...DEFAULT,
    path: '/blog',
    canonical: '/blog',
    title: `Blog | ${SITE}`,
    description: 'Priče iza Kockolova i saveti za pametniju kupovinu LEGO setova u Srbiji.',
    image: posts[0] ? blogCard(posts[0]) : undefined,
    jsonLd: [
      {
        '@context': 'https://schema.org',
        '@type': 'Blog',
        name: `${SITE} blog`,
        url: `${site()}/blog`,
        inLanguage: 'sr-Latn',
        blogPost: posts.map((post) => ({ '@type': 'BlogPosting', headline: post.title, url: `${site()}/blog/${post.slug}`, datePublished: post.date })),
      },
    ],
  };
}

async function blogPost(slug: string): Promise<PageMeta> {
  const post = await getPost(slug);
  const path = `/blog/${slug}`;
  if (!post) return { ...DEFAULT, status: 404, path, title: `Tekst nije pronađen | ${SITE}`, robots: 'noindex' };
  return {
    status: 200,
    path,
    canonical: path,
    title: post.seoTitle,
    description: post.description,
    type: 'article',
    article: { published: post.date, author: post.author },
    image: blogCard(post),
    jsonLd: [
      {
        '@context': 'https://schema.org',
        '@type': 'BreadcrumbList',
        itemListElement: [
          { '@type': 'ListItem', position: 1, name: 'Kockolov', item: `${site()}/` },
          { '@type': 'ListItem', position: 2, name: 'Blog', item: `${site()}/blog` },
          { '@type': 'ListItem', position: 3, name: post.title, item: `${site()}${path}` },
        ],
      },
      {
        '@context': 'https://schema.org',
        '@type': 'BlogPosting',
        headline: post.title,
        description: post.description,
        datePublished: post.date,
        dateModified: post.date,
        author: { '@type': 'Person', name: post.author },
        publisher: { '@type': 'Organization', name: SITE, url: `${site()}/` },
        ...(post.image ? { image: [abs(post.image.url)] } : {}),
        mainEntityOfPage: `${site()}${path}`,
        inLanguage: 'sr-Latn',
        ...(post.keywords.length ? { keywords: post.keywords.join(', ') } : {}),
        wordCount: post.text.split(/\s+/).filter(Boolean).length,
        articleBody: post.text,
      },
    ],
  };
}

/** A theme's own page, /tema/<slug>; with filters or a sort in the address it isn't indexed separately. */
async function themePage(slug: string, filtered = false): Promise<PageMeta> {
  const c = await loadCollection('theme', slug);
  const path = `/tema/${encodeURIComponent(slug)}`;
  if (!c) return { ...DEFAULT, status: 404, path, title: `Tema nije pronađena | ${SITE}`, robots: 'noindex' };
  const name = c.title.replace('LEGO ', '');
  const st = await siteStats();
  const sq = buildSummary({ themes: [slug], stock: true });
  const summary = await one<ListSummary>(sq.sql, sq.params);
  const copy = themeCopy(slug);
  const faq = [...(copy?.faq ?? []), ...(await themeFaq(name, summary))];
  return {
    ...DEFAULT,
    path,
    canonical: path,
    robots: filtered ? 'noindex, follow' : undefined,
    // the words people search a theme with: "lego duplo cena", "lego duplo akcija", "lego minecraft srbija"
    title: `LEGO ${name} setovi: cene i akcije u Srbiji | ${SITE}`,
    description: (copy
      ? `${copy.intro.split('. ')[0]}. ${summaryText(summary)}`
      : `${c.subtitle} Svi LEGO ${name} setovi iz prodavnica ${shortList(st.shop_names)} na jednom mestu.`
    ).replace(/\u00a0/g, ' '),
    image: { url: `/og/theme/${encodeURIComponent(slug)}.jpg?v=${version(c.subtitle, c.items[0]?.image_url)}`, alt: `LEGO ${name} na Kockolovu` },
    body: await themeBody(slug, name, copy?.intro ?? c.subtitle, summaryText(summary), faq),
  };
}

/** "Najjeftiniji je … za … u prodavnici …" for the Christmas page's calendars */
async function themeFaqFor(what: string, s: ListSummary | null): Promise<string> {
  if (!s?.total || s.min_price == null || !s.cheapest) return '';
  const shop = (await one<{ name: string }>('SELECT name FROM shops WHERE id = $1', [s.cheapest.shop]))?.name ?? s.cheapest.shop;
  const range = s.total > 1 && s.max_price !== s.min_price ? `Trenutno od ${rsd(s.min_price)} do ${rsd(s.max_price)}. ` : '';
  return `${range}Najjeftiniji ${what} je ${s.cheapest.name} (${s.cheapest.set_num}) za ${rsd(s.cheapest.price)} u prodavnici ${shop}.`.replace(/\u00a0/g, ' ');
}

/**
 * The price questions every theme page answers from the day's numbers, the same as the page itself
 * (web/src/pages/Search.tsx, ThemeFaq): where it is cheapest, and what the sets cost.
 */
export async function themeFaq(name: string, s: ListSummary | null): Promise<{ q: string; a: string }[]> {
  if (!s?.total || s.min_price == null) return [];
  const out: { q: string; a: string }[] = [];
  if (s.cheapest) {
    const shop = (await one<{ name: string }>('SELECT name FROM shops WHERE id = $1', [s.cheapest.shop]))?.name ?? s.cheapest.shop;
    out.push({
      q: `Gde je LEGO ${name} najjeftiniji?`,
      a: `Najjeftiniji LEGO ${name} set danas je ${s.cheapest.name} (${s.cheapest.set_num}) za ${rsd(s.cheapest.price)} u prodavnici ${shop}. Cene u prodavnicama proveravamo svakog jutra.`,
    });
  }
  if (s.total > 1 && s.max_price != null && s.min_price !== s.max_price) {
    let a = `Od ${rsd(s.min_price)} do ${rsd(s.max_price)}.`;
    if (s.median_price != null) a += ` Polovina setova košta do ${rsd(s.median_price)}.`;
    if (s.on_sale === 1) a += ' Jedan je trenutno na akciji.';
    else if (s.on_sale > 1) a += ` Na akciji ${plural(s.on_sale, 'je', 'su', 'je')} ${sets(s.on_sale)}.`;
    out.push({ q: `Koliko koštaju LEGO ${name} setovi u Srbiji?`, a });
  }
  return out.map((x) => ({ q: x.q, a: x.a.replace(/\u00a0/g, ' ') }));
}

/** A list in sentences: "Na stanju je 214 setova, od 499 do 1.999 RSD. Najjeftiniji je … za … ." */
export function summaryText(s: ListSummary | null): string {
  if (!s?.total) return 'Trenutno nijedan set sa ove liste nije na stanju u prodavnicama koje pratimo.';
  const n = s.total;
  let out = `Na stanju ${plural(n, 'je', 'su', 'je')} ${sets(n)}`;
  out += n > 1 && s.min_price !== s.max_price ? `, od ${rsd(s.min_price)} do ${rsd(s.max_price)}.` : `, po ceni od ${rsd(s.min_price)}.`;
  if (s.cheapest && n > 1) out += ` Najjeftiniji je ${s.cheapest.name} (${s.cheapest.set_num}) za ${rsd(s.cheapest.price)}.`;
  if (s.on_sale === 1) out += ' Jedan je na akciji.';
  else if (s.on_sale > 1) out += ` Na akciji ${plural(s.on_sale, 'je', 'su', 'je')} ${sets(s.on_sale)}.`;
  return out.replace(/\u00a0/g, ' ');
}

async function landingPage(l: Landing, filtered: boolean): Promise<PageMeta> {
  const f = { ...l.filters, stock: true };
  const q = buildSummary(f);
  const summary = await one<ListSummary>(q.sql, q.params);
  const list = buildSearch({ ...f, sort: 'deal', size: 60 });
  const rows = await query<{ set_num: string; name: string; best_price: number | null }>(list.sql, list.params);
  return {
    ...DEFAULT,
    path: l.path,
    canonical: l.path,
    robots: filtered ? 'noindex, follow' : undefined,
    title: `${l.heading}: uporedi cene | ${SITE}`,
    description: `${l.intro} ${summaryText(summary)}`,
    body: landingBody(l, summaryText(summary), rows),
  };
}

export const CONDITION: Record<string, string> = {
  like_new: 'kao novo',
  used_complete: 'korišćeno, kompletno',
  used_incomplete: 'korišćeno, nekompletno',
  parts: 'za delove',
};

/** Classifieds are only indexed when they are public: LISTINGS_MODE=on (and the site itself public, checked by the caller) */
async function adsListPage(): Promise<PageMeta> {
  const path = '/oglasi';
  if (config.LISTINGS_MODE !== 'on') return { ...DEFAULT, path, robots: 'noindex, nofollow', ssr: false };
  const n = (await one<{ n: number }>("SELECT count(*)::int AS n FROM listings WHERE status = 'active' AND expires_at > now()"))?.n ?? 0;
  return {
    ...DEFAULT,
    path,
    canonical: path,
    title: `LEGO oglasi: polovni setovi od privatnih lica | ${SITE}`,
    description: `Polovni LEGO setovi od privatnih lica u Srbiji${n ? `: ${count(n, 'aktivan oglas', 'aktivna oglasa', 'aktivnih oglasa')}` : ''}. Uporedi sa cenama u prodavnicama i kontaktiraj prodavca.`.replace(/\u00a0/g, ' '),
  };
}

/** What the ad's link-preview card shows */
export async function loadAdCard(id: number) {
  const a = await one<{ title: string; condition: string; price_rsd: number; city: string; set_num: string | null; status: string; file: string | null }>(
    `SELECT l.title, l.condition, l.price_rsd, l.city, l.set_num, l.status,
            (SELECT i.file FROM listing_images i WHERE i.listing_id = l.id ORDER BY i.position, i.id LIMIT 1) AS file
       FROM listings l WHERE l.id = $1`,
    [id],
  );
  if (!a || a.status === 'removed') return null;
  const label = CONDITION[a.condition] ?? '';
  return { ...a, conditionLabel: label.charAt(0).toUpperCase() + label.slice(1) };
}

async function adPage(id: string): Promise<PageMeta> {
  const path = `/oglasi/${id}`;
  if (config.LISTINGS_MODE !== 'on') return { ...DEFAULT, path, robots: 'noindex, nofollow', ssr: false };
  const a = await one<{ title: string; description: string; condition: string; price_rsd: number; city: string; status: string; set_num: string | null; image: string | null; expired: boolean }>(
    `SELECT l.title, l.description, l.condition, l.price_rsd, l.city, l.status, l.set_num, l.expires_at <= now() AS expired,
            (SELECT '/media/oglasi/' || i.file FROM listing_images i WHERE i.listing_id = l.id ORDER BY i.position, i.id LIMIT 1) AS image
       FROM listings l WHERE l.id = $1`,
    [Number(id)],
  );
  if (!a || a.status === 'removed') return { ...DEFAULT, status: 404, path, title: `Oglas nije pronađen | ${SITE}`, robots: 'noindex' };
  const live = a.status === 'active' && !a.expired;
  const cond = CONDITION[a.condition] ?? '';
  const description = `${a.title}, ${cond}, ${rsd(a.price_rsd)}, ${a.city}. ${a.description.replace(/\s+/g, ' ').slice(0, 120)}`.trim();
  return {
    status: 200,
    path,
    canonical: path,
    // sold, paused and expired ads stay reachable for the owner but are kept out of the index
    robots: live ? undefined : 'noindex, follow',
    title: `${a.title}, ${rsd(a.price_rsd)} | Oglasi | ${SITE}`,
    description,
    type: 'product',
    product: { price: a.price_rsd, availability: live ? 'instock' : 'oos' },
    // the same 1200×630 card as for sets: photo, title, price and condition, so shares look right everywhere
    image: { url: `/og/oglas/${id}.jpg?v=${version(a.title, a.price_rsd, a.condition, a.city, a.image)}`, alt: a.title },
    jsonLd: [
      {
        '@context': 'https://schema.org',
        '@type': 'Product',
        name: a.title,
        description,
        ...(a.image ? { image: `${site()}${a.image}` } : {}),
        itemCondition: 'https://schema.org/UsedCondition',
        offers: {
          '@type': 'Offer',
          priceCurrency: 'RSD',
          price: a.price_rsd,
          availability: live ? 'https://schema.org/InStock' : 'https://schema.org/SoldOut',
          url: `${site()}${path}`,
        },
      },
    ],
  };
}

async function setPage(setNum: string): Promise<PageMeta> {
  // a set no shop has ever sold gets its page from the catalog (and noindex below: nothing to compare)
  const s = (await loadSet(setNum)) ?? ((await ensureCatalogSet(setNum)) ? await loadSet(setNum) : null);
  const path = `/set/${encodeURIComponent(setNum)}`;
  if (!s) return { ...DEFAULT, status: 404, path, title: `Set nije pronađen | ${SITE}`, robots: 'noindex' };

  const label = `LEGO ${s.set_num} ${s.name}`;
  const shop = s.best_shop ? shopLabel(s.best_shop, s.best_seller) : null;
  const saving = s.best_price && s.rrp_rsd && s.rrp_rsd > s.best_price ? s.rrp_rsd - s.best_price : 0;
  const pct = saving ? Math.round((100 * saving) / s.rrp_rsd!) : 0;
  const theme = s.theme_name ? `${s.theme_name} ` : '';

  const title = s.best_price ? `${label} – od ${rsd(s.best_price)} | ${SITE}` : `${label}: cena i dostupnost | ${SITE}`;
  const description = s.best_price
    ? `Uporedi cene za LEGO ${theme}${s.set_num} ${s.name}. Najjeftinije danas: ${rsd(s.best_price)} (${shop})` +
      (pct >= 3 ? `, ${pct}% ispod redovne cene u LEGO Store-u.` : '.') +
      ` Cene iz ${fromShops(Math.max(s.shops_in_stock, 1)).replace(NB, ' ')} i istorija cena.`
    : `LEGO ${theme}${s.set_num} ${s.name} trenutno nije na stanju u srpskim prodavnicama. Prati set na Kockolovu i saznaj kad se pojavi i po kojoj ceni.`;

  const jsonLd: object[] = [
    {
      '@context': 'https://schema.org',
      '@type': 'BreadcrumbList',
      itemListElement: [
        { '@type': 'ListItem', position: 1, name: 'Kockolov', item: `${site()}/` },
        ...(s.theme_slug && s.theme_name
          ? [{ '@type': 'ListItem', position: 2, name: `LEGO ${s.theme_name}`, item: `${site()}/tema/${encodeURIComponent(s.theme_slug)}` }]
          : []),
        { '@type': 'ListItem', position: s.theme_slug ? 3 : 2, name: label, item: `${site()}${path}` },
      ],
    },
  ];
  // the page's prices are as fresh as the last check: AI answers about prices prefer fresh pages
  if (s.last_checked) {
    jsonLd.push({
      '@context': 'https://schema.org',
      '@type': 'WebPage',
      url: `${site()}${path}`,
      name: title,
      inLanguage: 'sr-Latn',
      dateModified: new Date(s.last_checked).toISOString(),
    });
  }
  const offerPrice = s.best_price ?? s.any_price;
  if (offerPrice) {
    jsonLd.push({
      '@context': 'https://schema.org',
      '@type': 'Product',
      name: `LEGO® ${s.theme_name ? `${s.theme_name} ` : ''}${s.name} ${s.set_num}`,
      sku: s.set_num,
      mpn: s.set_num,
      ...(s.ean?.length === 13 ? { gtin13: s.ean } : s.ean?.length === 12 ? { gtin12: s.ean } : {}),
      ...(s.description ? { description: s.description.replace(/\n/g, ' ').slice(0, 5000) } : {}),
      brand: { '@type': 'Brand', name: 'LEGO' },
      ...(s.image_url ? { image: [abs(s.image_url)] } : {}),
      ...(s.theme_name ? { category: s.theme_name } : {}),
      url: `${site()}${path}`,
      offers: {
        '@type': 'AggregateOffer',
        priceCurrency: 'RSD',
        lowPrice: offerPrice,
        highPrice: s.best_price ? (s.max_price ?? s.best_price) : offerPrice,
        offerCount: Math.max(s.offers_in_stock, 1),
        availability: s.best_price ? 'https://schema.org/InStock' : 'https://schema.org/OutOfStock',
      },
    });
  }

  return {
    status: 200,
    path,
    canonical: path,
    // a set no public shop has in stock is only a name and "not in stock": kept out of the index (and the
    // sitemap) so Google doesn't judge the site by thousands of empty pages; it comes back on its own once
    // a shop has it again. "follow" keeps the links to similar sets.
    robots: s.best_price ? undefined : 'noindex, follow',
    title,
    description,
    type: 'product',
    product: offerPrice ? { price: offerPrice, availability: s.best_price ? 'instock' : 'oos' } : undefined,
    image: {
      url: `/og/set/${encodeURIComponent(s.set_num)}.jpg?v=${version(s.best_price, s.rrp_rsd, s.shops_in_stock, s.image_url)}`,
      alt: s.best_price ? `${label}, ${rsd(s.best_price)}` : label,
    },
    jsonLd,
    body: await setBody(s),
  };
}

// ---- HTML ----
const attr = (s: string) => escapeHtml(s);
/** JSON inside <script>: "<" can't close the tag */
const json = (o: object) => JSON.stringify(o).replace(/</g, '\\u003c');

/**
 * The page drawn on the server (seo/ssr.ts) inside #root, and the data it was drawn from for the browser
 * to start with (main.tsx hydrates instead of starting empty). Replaces the crawler copy.
 */
export function injectApp(html: string, page: { html: string; state: unknown }): string {
  return html.replace(
    '<div id="root"></div>',
    () => `<div id="root" data-ssr="page">${page.html}</div>\n    <script>window.__KQ__=${json(page.state as object)}</script>`,
  );
}

/** Replaces the template's title and description and adds the rest before </head>. */
export function injectHead(template: string, m: PageMeta): string {
  // og:title without the site name: the preview shows the site separately
  const ogTitle = m.title.replace(/ \| Kockolov$/, '');
  const url = m.canonical ? abs(m.canonical) : abs(m.path);
  // pages without their own picture share the home one (none at all while the site is private)
  const own = m.image ?? (config.PUBLIC_MODE ? { url: '/og/home.jpg', alt: 'Kockolov: najbolje cene LEGO setova' } : null);
  const image = own && { url: abs(own.url), alt: own.alt };
  const tags = [
    m.canonical ? `<link rel="canonical" href="${attr(abs(m.canonical))}" />` : '',
    m.robots ? `<meta name="robots" content="${attr(m.robots)}" />` : '',
    `<meta property="og:site_name" content="${SITE}" />`,
    `<meta property="og:locale" content="sr_RS" />`,
    `<meta property="og:type" content="${m.type ?? 'website'}" />`,
    `<meta property="og:title" content="${attr(ogTitle)}" />`,
    `<meta property="og:description" content="${attr(m.description)}" />`,
    `<meta property="og:url" content="${attr(url)}" />`,
    ...(image
      ? [
          `<meta property="og:image" content="${attr(image.url)}" />`,
          `<meta property="og:image:type" content="image/jpeg" />`,
          `<meta property="og:image:width" content="${m.image?.width ?? OG_WIDTH}" />`,
          `<meta property="og:image:height" content="${m.image?.height ?? OG_HEIGHT}" />`,
          `<meta property="og:image:alt" content="${attr(image.alt)}" />`,
        ]
      : []),
    ...(m.product
      ? [
          `<meta property="product:price:amount" content="${m.product.price}" />`,
          `<meta property="product:price:currency" content="RSD" />`,
          `<meta property="product:availability" content="${m.product.availability === 'instock' ? 'in stock' : 'out of stock'}" />`,
        ]
      : []),
    ...(m.article
      ? [
          `<meta property="article:published_time" content="${attr(m.article.published)}" />`,
          `<meta property="article:author" content="${attr(m.article.author)}" />`,
        ]
      : []),
    `<meta name="twitter:card" content="${image ? 'summary_large_image' : 'summary'}" />`,
    `<meta name="twitter:title" content="${attr(ogTitle)}" />`,
    `<meta name="twitter:description" content="${attr(m.description)}" />`,
    image ? `<meta name="twitter:image" content="${attr(image.url)}" />` : '',
    ...(m.jsonLd ?? []).map((o) => `<script type="application/ld+json">${json(o)}</script>`),
  ].filter(Boolean);

  const withHead = template
    .replace(/<title>[\s\S]*?<\/title>/, `<title>${attr(m.title)}</title>`)
    .replace(/<meta name="description"[^>]*>/, `<meta name="description" content="${attr(m.description)}" />`)
    .replace(/\s*<\/head>/, `\n    ${tags.join('\n    ')}\n  </head>`);
  // the app replaces whatever is inside #root when it starts
  return m.body ? withHead.replace('<div id="root"></div>', () => `<div id="root">${m.body}</div>`) : withHead;
}
