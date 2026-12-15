import { randomBytes } from 'node:crypto';
import type { FastifyInstance, FastifyReply, FastifyRequest } from 'fastify';
import { z } from 'zod';
import { one, query } from '../../db.js';
import { ensureCatalogSet } from '../../lib/legoCatalog.js';
import { destroySession, hashPassword, verifyPassword } from '../auth.js';
import { buildSearch } from '../search.js';
import { cleanPhone, dropFiles, filesOfUser, PhoneError } from '../../listings/service.js';
import { PUSH_KINDS } from '../../push/notify.js';

export async function requireUser(req: FastifyRequest, reply: FastifyReply) {
  if (!req.user) return reply.code(401).send({ error: 'Potrebna je prijava.' });
}

export async function meRoutes(app: FastifyInstance) {
  app.patch('/api/me', { preHandler: requireUser }, async (req, reply) => {
    const body = z
      .object({
        name: z.string().max(80).optional(),
        digestEnabled: z.boolean().optional(),
        newsEnabled: z.boolean().optional(),
        currency: z.enum(['RSD', 'EUR']).optional(),
        phone: z.string().max(40).optional(), // '' removes it
        msgEmailEnabled: z.boolean().optional(),
        // only the kinds that change: {"messages": false}
        pushPrefs: z.partialRecord(z.enum(PUSH_KINDS), z.boolean()).optional(),
      })
      .parse(req.body);
    let phone: string | null | undefined;
    try {
      phone = body.phone === undefined ? undefined : cleanPhone(body.phone);
    } catch (e) {
      if (e instanceof PhoneError) return reply.code(400).send({ error: e.message });
      throw e;
    }
    await query(
      `UPDATE users SET name = coalesce($2, name), digest_enabled = coalesce($3, digest_enabled), currency = coalesce($4, currency),
                        news_enabled = coalesce($5, news_enabled),
                        phone = CASE WHEN $6::boolean THEN $7 ELSE phone END,
                        msg_email_enabled = coalesce($8, msg_email_enabled),
                        push_prefs = push_prefs || coalesce($9::jsonb, '{}'::jsonb)
        WHERE id = $1`,
      [req.user!.id, body.name ?? null, body.digestEnabled ?? null, body.currency ?? null, body.newsEnabled ?? null, phone !== undefined, phone ?? null, body.msgEmailEnabled ?? null, body.pushPrefs ? JSON.stringify(body.pushPrefs) : null],
    );
    return { ok: true };
  });

  app.post('/api/me/password', { preHandler: requireUser }, async (req, reply) => {
    const body = z.object({ current: z.string(), next: z.string().min(8).max(200) }).safeParse(req.body);
    if (!body.success) return reply.code(400).send({ error: 'Nova lozinka mora imati bar 8 karaktera.' });
    const u = await one<{ password_hash: string }>('SELECT password_hash FROM users WHERE id = $1', [req.user!.id]);
    if (!u || !(await verifyPassword(body.data.current, u.password_hash))) {
      return reply.code(400).send({ error: 'Trenutna lozinka nije ispravna.' });
    }
    await query('UPDATE users SET password_hash = $2 WHERE id = $1', [req.user!.id, await hashPassword(body.data.next)]);
    return { ok: true };
  });

  /** Deletes the account with its watchlist, sessions, links and mail log (password required). */
  app.delete('/api/me', { preHandler: requireUser }, async (req, reply) => {
    const body = z.object({ password: z.string().max(200) }).safeParse(req.body);
    const u = await one<{ password_hash: string; role: string }>('SELECT password_hash, role FROM users WHERE id = $1', [req.user!.id]);
    if (!body.success || !u || !(await verifyPassword(body.data.password, u.password_hash))) {
      return reply.code(400).send({ error: 'Lozinka nije ispravna.' });
    }
    if (u.role === 'admin') {
      const admins = await one<{ n: number }>("SELECT count(*)::int AS n FROM users WHERE role = 'admin'");
      if ((admins?.n ?? 0) <= 1) return reply.code(400).send({ error: 'Ovo je jedini administratorski nalog, pa ne može da se obriše.' });
    }
    const files = await filesOfUser(req.user!.id); // the ads' pictures go with the account
    await query('DELETE FROM users WHERE id = $1', [req.user!.id]);
    await dropFiles(files);
    await destroySession(req, reply);
    return { ok: true };
  });

  app.get('/api/me/watchlist', { preHandler: requireUser }, async (req) => {
    const watched = await query<{ set_num: string; seen_price: number | null; created_at: string }>(
      'SELECT set_num, seen_price, created_at FROM watchlist WHERE user_id = $1',
      [req.user!.id],
    );
    if (!watched.length) return { items: [] };
    const byNum = new Map(watched.map((w) => [w.set_num, w]));
    // reuse the search query so cards look identical everywhere
    const s = buildSearch({ setNums: watched.map((w) => w.set_num), stock: false, sort: 'price_asc', size: 96, audience: 'members' });
    const rows = await query(s.sql, s.params);
    // seen_price = the best price the last time the user was told about it (the TV shows the change since then)
    return {
      items: rows.map(({ total, search_text, created_at, ...r }) => {
        const w = byNum.get(r.set_num as string);
        return { ...r, watched_since: w?.created_at ?? null, seen_price: w?.seen_price ?? null };
      }),
    };
  });

  app.put<{ Params: { setNum: string } }>('/api/me/watchlist/:setNum', { preHandler: requireUser }, async (req, reply) => {
    // a set no shop has ever sold can be watched too (its row comes from the catalog of every LEGO set)
    if (!(await ensureCatalogSet(req.params.setNum))) return reply.code(404).send({ error: 'Set nije pronađen' });
    // today's best price is the starting point for "got cheaper" notifications
    await query(
      `INSERT INTO watchlist (user_id, set_num, seen_price, seen_in_stock)
       SELECT $1, $2, b.price, b.price IS NOT NULL
         FROM (SELECT min(price_rsd) AS price FROM offers WHERE set_num = $2 AND active AND in_stock) b
       ON CONFLICT DO NOTHING`,
      [req.user!.id, req.params.setNum],
    );
    return { ok: true, watched: true };
  });

  app.delete<{ Params: { setNum: string } }>('/api/me/watchlist/:setNum', { preHandler: requireUser }, async (req) => {
    await query('DELETE FROM watchlist WHERE user_id = $1 AND set_num = $2', [req.user!.id, req.params.setNum]);
    return { ok: true, watched: false };
  });

  // ---- Lista želja: the watchlist shared by a link -------------------------------------------------
  const wishlistState = async (userId: number) => {
    const u = await one<{ wishlist_token: string | null; wishlist_show_name: boolean }>(
      'SELECT wishlist_token, wishlist_show_name FROM users WHERE id = $1',
      [userId],
    );
    return { shared: !!u?.wishlist_token, token: u?.wishlist_token ?? null, showName: u?.wishlist_show_name ?? true };
  };

  app.get('/api/me/wishlist', { preHandler: requireUser }, async (req) => wishlistState(req.user!.id));

  /** shared: switch on (new code if there is none) or off; renew: a new code, the old link stops working; showName: first name on the page */
  app.put('/api/me/wishlist', { preHandler: requireUser }, async (req) => {
    const body = z.object({ shared: z.boolean().optional(), renew: z.boolean().optional(), showName: z.boolean().optional() }).parse(req.body);
    const id = req.user!.id;
    if (body.showName !== undefined) await query('UPDATE users SET wishlist_show_name = $2 WHERE id = $1', [id, body.showName]);
    if (body.shared === false) {
      await query('UPDATE users SET wishlist_token = NULL WHERE id = $1', [id]);
    } else if (body.shared === true || body.renew) {
      const cur = await wishlistState(id);
      // a new code when switching on, or when asked to renew a link that is on
      if ((body.shared === true && !cur.shared) || (body.renew && cur.shared)) {
        await query('UPDATE users SET wishlist_token = $2 WHERE id = $1', [id, randomBytes(12).toString('base64url')]);
      }
    }
    return wishlistState(id);
  });

  /** Public, no sign-in: what the person with the link sees. Only first name, sets and today's prices. */
  app.get<{ Params: { token: string } }>('/api/wishlist/:token', async (req, reply) => {
    reply.header('Cache-Control', 'no-store').header('X-Robots-Tag', 'noindex');
    if (!/^[\w-]{10,40}$/.test(req.params.token)) return reply.code(404).send({ error: 'Lista nije pronađena' });
    const owner = await one<{ id: number; name: string; wishlist_show_name: boolean }>(
      'SELECT id, name, wishlist_show_name FROM users WHERE wishlist_token = $1 AND suspended_at IS NULL',
      [req.params.token],
    );
    if (!owner) return reply.code(404).send({ error: 'Lista nije pronađena' });
    const watched = await query<{ set_num: string; created_at: string }>(
      'SELECT set_num, created_at FROM watchlist WHERE user_id = $1 ORDER BY created_at DESC',
      [owner.id],
    );
    const first = owner.wishlist_show_name ? (owner.name ?? '').trim().split(/\s+/)[0] : '';
    if (!watched.length) return { owner: first || null, items: [] };
    const order = new Map(watched.map((w, i) => [w.set_num, i]));
    const q = buildSearch({ setNums: watched.map((w) => w.set_num), stock: false, sort: 'price_asc', size: 96, audience: 'public' });
    const rows = await query(q.sql, q.params);
    const items = rows
      .map(({ total, search_text, created_at, ...r }) => r)
      .sort((a, b) => (order.get(a.set_num as string) ?? 0) - (order.get(b.set_num as string) ?? 0));
    return { owner: first || null, items };
  });
}
