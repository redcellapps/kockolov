import { normalizeText } from '../lib/normalize.js';
import { latestDeals, offersFor, type Audience } from './audience.js';

export interface SearchFilters {
  q?: string;
  setNums?: string[];
  themes?: string[];
  shops?: string[];
  min?: number;
  max?: number;
  sale?: boolean;
  stock?: boolean;
  ages?: string[];
  sort?: string;
  page?: number;
  size?: number;
  /** public shops only (default) or every shop for signed-in users */
  audience?: Audience;
}

export const AGE_BUCKETS: Record<string, [number, number]> = {
  '1-3': [0, 4],
  '4-6': [4, 7],
  '7-9': [7, 10],
  '10-13': [10, 14],
  '14-17': [14, 18],
  '18': [18, 99],
};

export const SORTS = ['relevance', 'deal', 'price_asc', 'price_desc', 'discount', 'newest', 'name'] as const;

class Params {
  values: unknown[] = [];
  add(v: unknown): string {
    this.values.push(v);
    return `$${this.values.length}`;
  }
}

/** CTEs computing, per set, the best current offer (optionally limited to some shops). */
function ctes(p: Params, shops: string[] | undefined, audience: Audience = 'public'): string {
  const shopCond = shops?.length ? `AND shop_id = ANY(${p.add(shops)}::text[])` : '';
  return `
  WITH o AS (
    SELECT id, set_num, shop_id, seller, price_rsd, regular_price_rsd, in_stock
      FROM ${offersFor(audience)} WHERE active AND set_num IS NOT NULL ${shopCond}
  ),
  agg AS (
    SELECT set_num,
           min(price_rsd) FILTER (WHERE in_stock) AS best_price,
           min(price_rsd) AS any_price,
           count(*) FILTER (WHERE in_stock)::int AS offers_in_stock,
           count(DISTINCT shop_id) FILTER (WHERE in_stock)::int AS shops_in_stock,
           coalesce(array_agg(DISTINCT shop_id) FILTER (WHERE in_stock), '{}') AS shops,
           coalesce(bool_or(in_stock AND regular_price_rsd > price_rsd), false) AS shop_sale
      FROM o GROUP BY set_num
  ),
  best AS (
    SELECT DISTINCT ON (set_num) set_num, shop_id AS best_shop, seller AS best_seller, id AS best_offer_id
      FROM o WHERE in_stock ORDER BY set_num, price_rsd, shop_id
  ),
  latest_deals AS (
    SELECT set_num, score, rank FROM deals WHERE ${latestDeals(audience)}
  ),
  base AS (
    SELECT s.set_num, s.name, s.theme_slug, s.image_url, s.rrp_rsd, s.age_min, s.created_at, s.search_text,
           a.best_price, a.any_price, a.offers_in_stock, a.shops_in_stock, a.shops, a.shop_sale,
           b.best_shop, b.best_seller, b.best_offer_id,
           CASE WHEN s.rrp_rsd > 0 AND a.best_price < s.rrp_rsd
                THEN round(100.0 * (s.rrp_rsd - a.best_price) / s.rrp_rsd)::int ELSE 0 END AS discount_pct,
           d.score AS deal_score, d.rank AS deal_rank
      FROM sets s
      JOIN agg a ON a.set_num = s.set_num
      LEFT JOIN best b ON b.set_num = s.set_num
      LEFT JOIN latest_deals d ON d.set_num = s.set_num
  )`;
}

function where(p: Params, f: SearchFilters, skip: 'theme' | null): { sql: string; qNorm: string } {
  const conds: string[] = [];
  const qNorm = normalizeText(f.q);
  if (f.stock !== false) conds.push('best_price IS NOT NULL');
  if (f.setNums) conds.push(`set_num = ANY(${p.add(f.setNums)}::text[])`);
  for (const tok of qNorm.split(' ').filter(Boolean).slice(0, 8)) {
    conds.push(`search_text LIKE ${p.add(`%${tok}%`)}`);
  }
  if (skip !== 'theme' && f.themes?.length) conds.push(`theme_slug = ANY(${p.add(f.themes)}::text[])`);
  if (f.min !== undefined) conds.push(`coalesce(best_price, any_price) >= ${p.add(f.min)}`);
  if (f.max !== undefined) conds.push(`coalesce(best_price, any_price) <= ${p.add(f.max)}`);
  if (f.sale) conds.push('(discount_pct >= 5 OR shop_sale)');
  const ageConds = (f.ages ?? [])
    .filter((a) => AGE_BUCKETS[a])
    .map((a) => `(age_min >= ${AGE_BUCKETS[a][0]} AND age_min < ${AGE_BUCKETS[a][1]})`);
  if (ageConds.length) conds.push(`(${ageConds.join(' OR ')})`);
  return { sql: conds.length ? `WHERE ${conds.join(' AND ')}` : '', qNorm };
}

function orderBy(p: Params, sort: string, qNorm: string): string {
  const price = 'coalesce(best_price, any_price)';
  switch (sort) {
    case 'price_asc':
      return `${price} ASC, set_num`;
    case 'price_desc':
      return `${price} DESC, set_num`;
    case 'discount':
      return 'discount_pct DESC, shop_sale DESC, deal_score DESC NULLS LAST, set_num';
    case 'newest':
      return 'created_at DESC, set_num DESC';
    case 'name':
      return 'name ASC';
    case 'relevance':
      if (qNorm) {
        const q = p.add(qNorm);
        return `(set_num = ${q}) DESC, similarity(search_text, ${q}) DESC, deal_score DESC NULLS LAST, discount_pct DESC, set_num`;
      }
    // falls through
    case 'deal':
    default:
      return 'deal_score DESC NULLS LAST, discount_pct DESC, shops_in_stock DESC, set_num DESC';
  }
}

export function buildSearch(f: SearchFilters) {
  const p = new Params();
  const head = ctes(p, f.shops, f.audience);
  const w = where(p, f, null);
  const sort = f.sort && (SORTS as readonly string[]).includes(f.sort) ? f.sort : w.qNorm ? 'relevance' : 'deal';
  const order = orderBy(p, sort, w.qNorm);
  const size = Math.min(Math.max(f.size ?? 24, 1), 96);
  const page = Math.max(f.page ?? 1, 1);
  const sql = `${head}
    SELECT base.*, t.name AS theme_name, count(*) OVER()::int AS total
      FROM base LEFT JOIN themes t ON t.slug = base.theme_slug
      ${w.sql}
     ORDER BY ${order}
     LIMIT ${p.add(size)} OFFSET ${p.add((page - 1) * size)}`;
  return { sql, params: p.values, page, size, sort };
}

/** Theme counts for the current filters (ignoring the theme filter itself). */
export function buildThemeFacet(f: SearchFilters) {
  const p = new Params();
  const head = ctes(p, f.shops, f.audience);
  const w = where(p, f, 'theme');
  return {
    sql: `${head} SELECT theme_slug AS slug, count(*)::int AS count FROM base ${w.sql} GROUP BY theme_slug`,
    params: p.values,
  };
}

/** How many matching sets each shop has in stock (ignoring the shop filter). */
export function buildShopFacet(f: SearchFilters) {
  const p = new Params();
  const head = ctes(p, undefined, f.audience);
  const w = where(p, f, null);
  return {
    sql: `${head} SELECT sh AS id, count(*)::int AS count FROM base CROSS JOIN LATERAL unnest(base.shops) sh ${w.sql} GROUP BY sh`,
    params: p.values,
  };
}

/**
 * In a few numbers, what a list has in stock (a theme's page, gifts up to a price, an age): how many sets,
 * the price range, the cheapest one, and how many are on sale. Written out as sentences on those pages.
 */
export function buildSummary(f: SearchFilters) {
  const p = new Params();
  const head = ctes(p, f.shops, f.audience);
  const w = where(p, { ...f, q: undefined, stock: true }, null);
  return {
    sql: `${head},
    m AS (SELECT * FROM base ${w.sql})
    SELECT count(*)::int AS total, min(best_price)::int AS min_price, max(best_price)::int AS max_price,
           (percentile_disc(0.5) WITHIN GROUP (ORDER BY best_price))::int AS median_price,
           count(*) FILTER (WHERE discount_pct >= 5 OR shop_sale)::int AS on_sale,
           (SELECT json_build_object('set_num', set_num, 'name', name, 'price', best_price, 'shop', best_shop, 'seller', best_seller)
              FROM m ORDER BY best_price, set_num LIMIT 1) AS cheapest
      FROM m`,
    params: p.values,
  };
}

export interface ListSummary {
  total: number;
  min_price: number | null;
  max_price: number | null;
  /** half of the sets cost this much or less */
  median_price: number | null;
  on_sale: number;
  cheapest: { set_num: string; name: string; price: number; shop: string; seller: string | null } | null;
}

/**
 * Teaser for anonymous visitors: sets that match the text, theme and age filters and are in stock only in
 * members-only shops. Only name and picture are selected: no number, theme, price, shop or offer reaches the browser.
 */
export function buildLockedSearch(f: SearchFilters, limit = 8) {
  const p = new Params();
  const w = where(p, { q: f.q, setNums: f.setNums, themes: f.themes, ages: f.ages, stock: false }, null);
  return {
    sql: `WITH base AS (
      SELECT s.set_num, s.name, s.theme_slug, s.image_url, s.age_min, s.search_text
        FROM sets s
       WHERE EXISTS (SELECT 1 FROM offers o JOIN shops sh ON sh.id = o.shop_id
                      WHERE o.set_num = s.set_num AND o.active AND o.in_stock AND sh.members_only AND sh.enabled)
         AND NOT EXISTS (SELECT 1 FROM public_offers po WHERE po.set_num = s.set_num AND po.active AND po.in_stock)
    )
    SELECT base.name, base.image_url, count(*) OVER()::int AS total
      FROM base LEFT JOIN themes t ON t.slug = base.theme_slug
      ${w.sql}
     ORDER BY ${w.qNorm ? `(base.set_num = ${p.add(w.qNorm)}) DESC, similarity(base.search_text, ${p.add(w.qNorm)}) DESC, ` : ''}base.set_num DESC
     LIMIT ${p.add(limit)}`,
    params: p.values,
  };
}
