import pg from 'pg';
import { describe, expect, it } from 'vitest';

const dbAvailable = await (async () => {
  const c = new pg.Client({ connectionString: process.env.DATABASE_URL, connectionTimeoutMillis: 1500 });
  try {
    await c.connect();
    await c.end();
    return true;
  } catch {
    return false;
  }
})();

describe.skipIf(!dbAvailable)('Božić: advent calendars and Christmas sets with their lowest prices', async () => {
  const { migrate, query } = await import('../src/db.js');
  const { christmasSets } = await import('../src/deals/christmas.js');
  await migrate();

  await query(`INSERT INTO shops (id, name, url, kind) VALUES ('xmshop', 'Xmas shop', 'https://xmshop.example', 'shop') ON CONFLICT (id) DO NOTHING`);
  await query("DELETE FROM offers WHERE shop_id = 'xmshop'");
  await query("DELETE FROM sets WHERE set_num IN ('60510', '75456', '41843', '99501', '99502', '99503')");
  /** a set and its one offer */
  const set = async (num: string, name: string, price: number, inStock = true) => {
    await query(`INSERT INTO sets (set_num, name, rrp_rsd) VALUES ($1, $2, $3)`, [num, name, price]);
    await query(
      `INSERT INTO offers (shop_id, external_id, set_num, title, url, price_rsd, in_stock) VALUES ('xmshop', $1, $1, $2, 'https://xmshop.example', $3, $4)`,
      [num, name, price, inStock],
    );
  };
  await set('60510', 'Adventski kalendar LEGO City 2026', 3999); // the catalog: "City Advent Calendar 2026"
  await set('75456', 'Kalendar Star Wars', 5499); // advent by the catalog, whatever the shop calls it
  await set('41843', 'Porodična jelka', 22499); // the catalog: Seasonal > Christmas
  await set('99501', 'Božićni voz sa Deda Mrazom', 7999); // not in the catalog: by its Serbian name
  await set('99502', 'Bager', 2999); // neither
  await set('99503', 'Adventski kalendar koji nije na stanju', 4999, false);

  it('finds them by the catalog and by Serbian names, calendars cheapest first, only what is in stock', async () => {
    const x = await christmasSets({ fresh: true });
    const advent = x.advent.items.map((i) => i.set_num);
    const xmas = x.xmas.items.map((i) => i.set_num);
    expect(advent.filter((n) => ['60510', '75456'].includes(String(n)))).toEqual(['60510', '75456']);
    expect(xmas).toEqual(expect.arrayContaining(['41843', '99501']));
    expect([...advent, ...xmas]).not.toContain('99502');
    expect([...advent, ...xmas]).not.toContain('99503');
    expect(x.advent.summary?.cheapest?.shop).toBeTruthy();
    expect(x.today).toMatch(/^\d{4}-\d{2}-\d{2}$/);
    expect(x.christmas).toBe('2027-01-07');
  });

  it('has its own head, crawler copy and preview card', async () => {
    const { config } = await import('../src/config.js');
    const { pageMeta, loadCollection } = await import('../src/seo/pages.js');
    config.PUBLIC_MODE = true;
    try {
      const m = await pageMeta('/bozic', new URLSearchParams());
      expect(m).toMatchObject({ status: 200, canonical: '/bozic', title: 'LEGO adventski kalendari i božićni setovi: cene u Srbiji | Kockolov' });
      expect(m.description).toMatch(/^LEGO za katolički i pravoslavni Božić: \d+ adventsk.* \d+ božićn/);
      expect(m.body).toContain('od 14. decembra');
      expect(m.image?.url).toMatch(/^\/og\/bozic\.jpg\?v=/);
      expect(m.body).toContain('<h1>LEGO adventski kalendari i božićni setovi</h1>');
      expect(m.body).toContain('href="/set/60510"');
      expect(m.body).toContain('<h3>Koliko košta LEGO adventski kalendar u Srbiji?</h3>');
      expect((await loadCollection('bozic'))?.title).toBe('LEGO za Božić');
    } finally {
      config.PUBLIC_MODE = false;
      await query("DELETE FROM offers WHERE shop_id = 'xmshop'");
      await query("DELETE FROM sets WHERE set_num IN ('60510', '75456', '41843', '99501', '99502', '99503')");
    }
  });
});
