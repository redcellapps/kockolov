import { buildSearch, buildSummary, type ListSummary } from '../api/search.js';
import { query, one } from '../db.js';
import { catalogChristmas } from '../lib/legoCatalog.js';

/*
 * LEGO adventski kalendari i božićni setovi (/bozic): every advent calendar and Christmas set a shop has in
 * stock, cheapest first, with the list in a few numbers. Which sets those are: the catalog of every LEGO set
 * (lib/legoCatalog.ts, catalogChristmas) plus the shops' own Serbian names, for sets the catalog doesn't have
 * yet. The menu link and home strip show until Orthodox Christmas (web/src/lib/christmas.ts).
 */

export const ORTHODOX_CHRISTMAS = '2027-01-07';
const NAMED = '(adventsk|advent calendar|božić|bozic|deda mraz|jelk[aeiu]|sneš|snes[ck]|irvas|winter village|zimsko selo)';

export interface ChristmasList {
  items: Record<string, unknown>[];
  summary: ListSummary | null;
}
export interface Christmas {
  /** Belgrade date, YYYY-MM-DD */
  today: string;
  christmas: string;
  advent: ChristmasList;
  xmas: ChristmasList;
}

async function list(setNums: string[], sort: string): Promise<ChristmasList> {
  if (!setNums.length) return { items: [], summary: null };
  const s = buildSearch({ setNums, stock: true, sort, size: 60 });
  const sum = buildSummary({ setNums, stock: true });
  const [rows, summary] = await Promise.all([query<Record<string, unknown>>(s.sql, s.params), one<ListSummary>(sum.sql, sum.params)]);
  return { items: rows.map(({ total, search_text, created_at, ...r }) => ({ ...r, used_count: 0, used_min_price: null })), summary };
}

let memo: { at: number; value: Christmas } | null = null;

export async function christmasSets({ fresh = false } = {}): Promise<Christmas> {
  if (!fresh && memo && Date.now() - memo.at < 5 * 60_000) return memo.value;
  const cat = catalogChristmas();
  const named = await query<{ set_num: string; name: string; titles: string }>(
    `SELECT s.set_num, s.name, coalesce(string_agg(o.title, ' '), '') AS titles
       FROM sets s LEFT JOIN offers o ON o.set_num = s.set_num AND o.active
      WHERE s.name ~* $1 OR o.title ~* $1
      GROUP BY s.set_num, s.name`,
    [NAMED],
  );
  const advent = new Set(cat.advent);
  const xmas = new Set(cat.xmas);
  for (const r of named) {
    if (/advent/i.test(`${r.name} ${r.titles}`)) advent.add(r.set_num);
    else if (!advent.has(r.set_num)) xmas.add(r.set_num);
  }
  for (const n of advent) xmas.delete(n);
  const today = new Intl.DateTimeFormat('en-CA', { timeZone: 'Europe/Belgrade' }).format(new Date());
  const value: Christmas = {
    today,
    christmas: ORTHODOX_CHRISTMAS,
    // calendars cheapest first (they're compared by price), Christmas sets best buys first
    advent: await list([...advent], 'price_asc'),
    xmas: await list([...xmas], 'deal'),
  };
  memo = { at: Date.now(), value };
  return value;
}
