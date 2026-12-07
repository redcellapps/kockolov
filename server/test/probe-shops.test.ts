import http from 'node:http';
import type { AddressInfo } from 'node:net';
import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import {
  blockReason,
  detectMarkers,
  isAllowed,
  parseRobots,
  probeShop,
  rulesFor,
  setNumbersNearLego,
  SHOPS,
  type Shop,
} from '../scripts/probe-shops.mjs';

describe('robots.txt', () => {
  const txt = [
    'User-agent: *',
    'Disallow: /search',
    'Disallow: /*?q=',
    'Allow: /search/lego$',
    'Crawl-delay: 2',
    '',
    'User-agent: KockolovBot',
    'User-agent: OtherBot',
    'Disallow: /private',
  ].join('\n');
  const groups = parseRobots(txt);

  it('takes the group that names our bot over "*"', () => {
    const mine = rulesFor(groups, 'KockolovBot/0.1 (+https://example.com)');
    expect(mine.rules).toEqual([{ allow: false, path: '/private' }]);
    expect(mine.delay).toBeNull();
  });

  it('falls back to "*" with its Crawl-delay', () => {
    const star = rulesFor(groups, 'SomeoneElse/1.0');
    expect(star.delay).toBe(2);
    expect(isAllowed(star.rules, '/search?x=1')).toBe(false);
    expect(isAllowed(star.rules, '/lego?q=60400')).toBe(false); // wildcard
    expect(isAllowed(star.rules, '/search/lego')).toBe(true); // longer Allow wins, $ anchors
    expect(isAllowed(star.rules, '/search/lego/2')).toBe(false);
    expect(isAllowed(star.rules, '/products.json?limit=1')).toBe(true);
  });

  it('allows everything without a matching group or with an empty Disallow', () => {
    expect(rulesFor(parseRobots('User-agent: Googlebot\nDisallow: /'), 'KockolovBot/0.1').rules).toEqual([]);
    expect(isAllowed(rulesFor(parseRobots('User-agent: *\nDisallow:')).rules, '/anything')).toBe(true);
  });

  it('matches percent-encoded and plain paths alike', () => {
    const rules = rulesFor(parseRobots('User-agent: *\nDisallow: /lego-igračke')).rules;
    expect(isAllowed(rules, '/lego-igra%C4%8Dke')).toBe(false);
  });
});

describe('page signals', () => {
  it('recognises bot walls', () => {
    expect(blockReason(403, '')).toBe('HTTP 403');
    expect(blockReason(200, '<title>Just a moment...</title><script src="/cdn-cgi/challenge-platform/x.js">')).toBe('Cloudflare izazov');
    expect(blockReason(200, '<html>Počakajte na preverjanje brskalnika</html>')).toBe('provera pregledača');
    // a normal, large page that only embeds reCAPTCHA for its forms is not a wall
    expect(blockReason(200, `<div class="g-recaptcha"></div>${'x'.repeat(20000)}`)).toBeNull();
  });

  it('reads set numbers written next to LEGO, not prices or piece counts', () => {
    const html = '<a>LEGO® CITY 60400 Go-kartovi</a><span>12.399 ден</span><p>Kocke: 541</p><a>Policijski automobil 60312 LEGO CITY</a>';
    expect(setNumbersNearLego(html).sort()).toEqual(['60312', '60400']);
  });

  it('names the platforms it sees', () => {
    const html = '<script src="https://cdn.shopify.com/s/x.js"></script><script type="application/ld+json">{"@type":"ItemList"}</script>';
    expect(detectMarkers(html)).toEqual(expect.arrayContaining(['Shopify', 'JSON-LD', 'ItemList']));
    expect(detectMarkers('<meta name="Generator" content="Drupal 10 (https://www.drupal.org)">')).toEqual(['Drupal']);
  });
});

describe('shop list', () => {
  it('has unique ids, valid addresses and at least one probe per shop', () => {
    const ids = SHOPS.map((s) => s.id);
    expect(new Set(ids).size).toBe(ids.length);
    for (const s of SHOPS) {
      expect(['hr', 'si', 'me', 'mk']).toContain(s.c);
      expect(new URL(s.base).protocol).toBe('https:');
      expect(s.probes.length).toBeGreaterThan(0);
    }
    for (const c of ['hr', 'si', 'me', 'mk']) expect(SHOPS.filter((s) => s.c === c && s.prio === 'A').length).toBeGreaterThan(3);
  });
});

describe('probeShop against a local shop', () => {
  let server: http.Server;
  let base = '';
  beforeAll(async () => {
    server = http.createServer((req, res) => {
      const url = req.url ?? '/';
      if (url === '/robots.txt') {
        res.writeHead(200, { 'content-type': 'text/plain' });
        res.end('User-agent: *\nDisallow: /tajno\n');
      } else if (url.startsWith('/products.json')) {
        res.writeHead(200, { 'content-type': 'application/json' });
        res.end(JSON.stringify({ products: [{ title: 'Imperijski zvjezdani razarač (75394)', variants: [{ sku: '75394' }] }] }));
      } else if (url.startsWith('/wp-json/wc/store/v1/products')) {
        res.writeHead(200, { 'content-type': 'application/json', 'x-wp-total': '205' });
        res.end(JSON.stringify([{ name: 'LEGO® Art 31199 Iron Man', sku: '' }]));
      } else if (url === '/lego') {
        res.writeHead(200, { 'content-type': 'text/html' });
        res.end('<script src="/wp-content/plugins/woocommerce/x.js"></script><a>LEGO City 60400</a><a>LEGO Technic 42160</a><a>LEGO 75192 Falcon</a>');
      } else if (url === '/zid') {
        res.writeHead(403, { 'content-type': 'text/html' });
        res.end('Forbidden');
      } else {
        res.writeHead(404);
        res.end();
      }
    });
    await new Promise<void>((r) => server.listen(0, '127.0.0.1', r));
    base = `http://127.0.0.1:${(server.address() as AddressInfo).port}`;
  });
  afterAll(() => new Promise<void>((r) => server.close(() => r())));

  const shop = (probes: Shop['probes']): Shop => ({ c: 'hr', id: 't', name: 'Test', prio: 'A', adapter: 'test', base, probes });

  it('reports working endpoints', async () => {
    const r = await probeShop(shop([{ kind: 'shopify' }, { kind: 'woo' }, { kind: 'page', path: '/lego' }]), { pauseMs: 0 });
    expect(r.robots).toBe('ok');
    expect(r.verdict).toBe('radi');
    expect(r.probes.map((p) => p.status)).toEqual(['ok', 'ok', 'ok']);
    expect(r.probes[0].detail).toContain('75394');
    expect(r.probes[1].detail).toContain('205 rezultata');
    expect(r.probes[2].detail).toContain('3 brojeva setova');
  });

  it('never requests what robots.txt forbids, and flags a blocking server', async () => {
    const r = await probeShop(shop([{ kind: 'page', path: '/tajno/lego' }, { kind: 'page', path: '/zid' }]), { pauseMs: 0 });
    expect(r.probes[0]).toMatchObject({ status: 'robots' });
    expect(r.probes[1]).toMatchObject({ status: 'blok', detail: 'HTTP 403' });
    expect(r.verdict).toBe('blokira server');
  });
});
