// Kockolov: proba prodavnica za Hrvatsku, Sloveniju, Crnu Goru i Severnu Makedoniju.
//
// Za svaku radnju sa spiska (pregled od 4. 12. 2026) proverava robots.txt, pa endpoint koji bi
// adapter koristio (Shopify products.json, WooCommerce Store API, Magento GraphQL, Sylius API ili
// stranicu kategorije) i pokazuje šta radi, šta robots.txt zabranjuje i koje radnje blokiraju server.
// Ništa ne upisuje u bazu i ne menja ništa na serveru; samo čita javne stranice, jednu po jednu.
//
// Pokretanje na serveru (iz kontejnera, da se vidi tačno ono što vidi crawler):
//   cd /opt/kockolov
//   curl -fsSL https://raw.githubusercontent.com/redcellapps/kockolov/provera-prodavnica/server/scripts/probe-shops.mjs \
//     | docker compose exec -T worker node --input-type=module - --zemlja hr
//
// Opcije:  --zemlja hr,si,me,mk   samo te zemlje (podrazumevano sve četiri)
//          --samo id1,id2         samo te radnje (id iz spiska ispod)
//          --pauza 1500           ms između zahteva istom sajtu (Crawl-delay iz robots.txt ima prednost)
//          --json                 umesto teksta ispisuje JSON (za dalju obradu)
//
// Bez zavisnosti: samo Node 22 (fetch). User-Agent je isti kao kod crawlera (CRAWLER_USER_AGENT).

export const USER_AGENT =
  process.env.CRAWLER_USER_AGENT || 'KockolovBot/0.1 (+https://github.com/redcellapps/kockolov; LEGO price comparison)';

const COUNTRY_NAMES = { hr: 'Hrvatska', si: 'Slovenija', me: 'Crna Gora', mk: 'Severna Makedonija' };

// kind: shopify (collection?) | woo (query?) | magento | sylius | page (path)
export const SHOPS = [
  // ---------------- Hrvatska ----------------
  { c: 'hr', id: 'lstore-hr', name: 'LEGO Store HR', prio: 'A', adapter: 'lstore', base: 'https://lstore.hr', probes: [{ kind: 'shopify' }, { kind: 'page', path: '/collections/all' }] },
  { c: 'hr', id: 'babycenter-hr', name: 'Baby Center HR', prio: 'A', adapter: 'babycenter (novi)', base: 'https://www.babycenter.hr', probes: [{ kind: 'page', path: '/igracke/lego' }] },
  { c: 'hr', id: 'ekupi-hr', name: 'eKupi.hr', prio: 'A', adapter: 'ekupi', base: 'https://www.ekupi.hr', probes: [{ kind: 'page', path: '/hr/igracke-i-djecja-oprema/igracke/lego/c/10388' }] },
  { c: 'hr', id: 'tia', name: 'Tia mobiteli', prio: 'A', adapter: 'novi', base: 'https://www.tia-mobiteli.hr', probes: [{ kind: 'page', path: '/gaming/igracke/lego' }] },
  { c: 'hr', id: 'igrackeshop-hr', name: 'IgračkeShop.hr', prio: 'A', adapter: 'igrackeshop (novi)', base: 'https://www.igrackeshop.hr', probes: [{ kind: 'page', path: '/lego-igračke' }] },
  { c: 'hr', id: 'mae', name: 'mae.hr', prio: 'A', adapter: 'novi (nopCommerce)', base: 'https://www.mae.hr', probes: [{ kind: 'page', path: '/c/igracke/lego' }] },
  { c: 'hr', id: 'vacom', name: 'Vacom', prio: 'A', adapter: 'shopify', base: 'https://www.vacom.hr', probes: [{ kind: 'shopify', collection: 'lego-kocke' }, { kind: 'page', path: '/collections/lego-kocke' }] },
  // Drupal 10; lista se puni JavaScriptom, pa proveravamo i stranicu proizvoda (Kataloški broj = broj seta)
  { c: 'hr', id: 'svijetmedija', name: 'Svijet Medija', prio: 'A', adapter: 'novi (Drupal)', base: 'https://www.svijet-medija.hr', probes: [{ kind: 'page', path: '/gg/272/lego-kocke' }, { kind: 'page', path: '/art/set-lego-kocke-duplo-animal-train-10412/121116' }] },
  { c: 'hr', id: 'konzum', name: 'Konzum', prio: 'B', adapter: 'novi', base: 'https://www.konzum.hr', probes: [{ kind: 'page', path: '/web/t/kategorije/djecji-svijet/za-igru/lego' }] },
  { c: 'hr', id: 'tulli-hr', name: 'Tulli.hr', prio: 'B', adapter: 'novi (i SI)', base: 'https://www.tulli.hr', probes: [{ kind: 'page', path: '/lego-duplo' }] },
  { c: 'hr', id: 'rajzaigracke', name: 'Raj za igračke', prio: 'B', adapter: 'riesenia (novi)', base: 'https://www.rajzaigracke.hr', probes: [{ kind: 'page', path: '/lego-r-star-wars-c1747' }] },
  { c: 'hr', id: 'minibigme', name: 'miniBIGme', prio: 'B', adapter: 'woocommerce', base: 'https://minibigme.com', probes: [{ kind: 'woo' }, { kind: 'page', path: '/kategorija-artikla/igracke-shop/kocke-i-setovi/lego-kocke-i-setovi/' }] },
  { c: 'hr', id: 'igracke24', name: 'Igračke24', prio: 'B', adapter: 'woocommerce', base: 'https://igracke24.hr', probes: [{ kind: 'woo' }, { kind: 'page', path: '/hr/kategorija-izdelka/lego-kocke/' }] },
  { c: 'hr', id: 'feelfree-hr', name: 'Feelfree.hr', prio: 'B', adapter: 'novi (i SI)', base: 'https://www.feelfree.hr', probes: [{ kind: 'page', path: '/lego-kocke-kockice' }] },
  { c: 'hr', id: 'mueller-hr', name: 'Müller HR', prio: 'B', adapter: 'novi', base: 'https://www.mueller.hr', probes: [{ kind: 'page', path: '/c/igracke/' }] },
  { c: 'hr', id: 'mall-hr', name: 'Mall.hr', prio: 'B', adapter: 'novi (kao Mimovrste)', base: 'https://www.mall.hr', probes: [{ kind: 'page', path: '/lego' }] },
  { c: 'hr', id: 'bigbang-hr', name: 'Big Bang HR', prio: 'B', adapter: 'novi', base: 'https://www.bigbang.hr', probes: [{ kind: 'page', path: '/' }] },
  { c: 'hr', id: 'znanje', name: 'Znanje', prio: 'C', adapter: 'novi', base: 'https://www.znanje.hr', probes: [{ kind: 'page', path: '/kategorija-proizvoda/lego/540040' }] },
  { c: 'hr', id: 'hgspot', name: 'HGSpot', prio: 'C', adapter: 'novi', base: 'https://www.hgspot.hr', probes: [{ kind: 'page', path: '/gaming/drustvene-igre-i-igracke/igracke/lego' }] },
  { c: 'hr', id: 'igrackedenis', name: 'IgračkeDenis', prio: 'C', adapter: 'magento', base: 'https://www.igrackedenis.hr', probes: [{ kind: 'magento' }, { kind: 'page', path: '/lego.html' }] },
  { c: 'hr', id: 'ilex', name: 'Ilex.hr', prio: 'C', adapter: 'woocommerce', base: 'https://www.ilex.hr', probes: [{ kind: 'woo' }, { kind: 'page', path: '/trgovina/igracke-i-igre/lego-kocke/' }] },
  { c: 'hr', id: 'vranovic', name: 'Gaming Shop Vranović', prio: 'C', adapter: 'woocommerce', base: 'https://gaming-shop-vranovic.hr', probes: [{ kind: 'woo' }, { kind: 'page', path: '/kategorija-proizvoda/igracke/lego-kocke/' }] },
  { c: 'hr', id: 'dexyco-hr', name: 'Dexy Co HR', prio: 'C', adapter: 'nbshop', base: 'https://www.dexyco.hr', probes: [{ kind: 'page', path: '/lego-kocke' }] },
  { c: 'hr', id: 'bazzar-hr', name: 'Bazzar.hr', prio: 'C', adapter: 'novi', base: 'https://www.bazzar.hr', probes: [{ kind: 'page', path: '/brand/lego' }] },
  { c: 'hr', id: 'kidero', name: 'Kidero.hr', prio: 'C', adapter: 'novi', base: 'https://www.kidero.hr', probes: [{ kind: 'page', path: '/' }] },
  { c: 'hr', id: 'igrackezadjecu', name: 'IgračkeZaDjecu.hr', prio: 'C', adapter: 'novi', base: 'https://www.igrackezadjecu.hr', probes: [{ kind: 'page', path: '/lego-igracke' }] },
  { c: 'hr', id: 'hocuknjigu', name: 'Hoću knjigu', prio: 'C', adapter: 'novi', base: 'https://www.hocuknjigu.hr', probes: [{ kind: 'page', path: '/' }] },
  { c: 'hr', id: 'travelfree', name: 'Travel FREE', prio: 'C', adapter: 'novi', base: 'https://www.travelfree.hr', probes: [{ kind: 'page', path: '/483-lego-duplo' }] },
  { c: 'hr', id: 'links', name: 'Links.hr', prio: 'C', adapter: 'novi (nopCommerce)', base: 'https://www.links.hr', probes: [{ kind: 'page', path: '/hr/lego-071000' }] },

  // ---------------- Slovenija ----------------
  { c: 'si', id: 'lstore-si', name: 'LEGO Store SI', prio: 'A', adapter: 'lstore', base: 'https://lstore.si', probes: [{ kind: 'shopify' }, { kind: 'page', path: '/collections/all' }] },
  { c: 'si', id: 'lego-com-si', name: 'LEGO.com SI', prio: 'A', adapter: 'novi (bolje feed)', base: 'https://www.lego.com', probes: [{ kind: 'page', path: '/en-si/categories/new-sets-and-products' }] },
  { c: 'si', id: 'shoppster-si', name: 'Shoppster SI', prio: 'A', adapter: 'shoppster', base: 'https://www.shoppster.si', probes: [{ kind: 'page', path: '/c/F3621' }] },
  { c: 'si', id: 'mimovrste', name: 'Mimovrste', prio: 'A', adapter: 'novi (kao Mall.hr)', base: 'https://www.mimovrste.com', probes: [{ kind: 'page', path: '/lego' }] },
  { c: 'si', id: 'enaa', name: 'Enaa', prio: 'A', adapter: 'novi', base: 'https://www.enaa.com', probes: [{ kind: 'page', path: '/znamka/lego' }] },
  { c: 'si', id: 'babycenter-si', name: 'Baby Center SI', prio: 'A', adapter: 'babycenter (novi)', base: 'https://www.babycenter.si', probes: [{ kind: 'page', path: '/igrace/lego' }] },
  { c: 'si', id: 'rajzaigrace', name: 'Raj za igrače', prio: 'A', adapter: 'riesenia (novi)', base: 'https://www.rajzaigrace.si', probes: [{ kind: 'page', path: '/lego-r-c1729' }] },
  { c: 'si', id: 'regiotoys', name: 'Regio Toys', prio: 'A', adapter: 'novi', base: 'https://www.regiotoys.si', probes: [{ kind: 'page', path: '/znamka-LEGO' }] },
  { c: 'si', id: 'igraceshop-si', name: 'IgračeShop', prio: 'A', adapter: 'igrackeshop (novi)', base: 'https://www.igraceshop.si', probes: [{ kind: 'page', path: '/lego-igre' }] },
  { c: 'si', id: 'kupikocke', name: 'KupiKocke', prio: 'A', adapter: 'shopify', base: 'https://kupikocke.si', probes: [{ kind: 'shopify', collection: 'seti-novo' }, { kind: 'page', path: '/sl-si/collections/seti-novo' }] },
  { c: 'si', id: 'dzs', name: 'DZS', prio: 'B', adapter: 'novi (Sylius)', base: 'https://www.dzs.si', probes: [{ kind: 'sylius' }, { kind: 'page', path: '/katalog/darila/igrace/lego' }] },
  { c: 'si', id: '3bricks', name: '3 BRICKS', prio: 'B', adapter: 'shopify', base: 'https://3bricks.si', probes: [{ kind: 'shopify' }, { kind: 'page', path: '/sl-si/collections/lego-city' }] },
  { c: 'si', id: 'merkur', name: 'Merkur', prio: 'B', adapter: 'magento', base: 'https://www.merkur.si', probes: [{ kind: 'magento' }, { kind: 'page', path: '/prosti-cas/igrala-in-igrace-za-otroke/igrace-in-igre/kocke/' }] },
  { c: 'si', id: 'bigbang-si', name: 'Big Bang SI', prio: 'B', adapter: 'novi', base: 'https://www.bigbang.si', probes: [{ kind: 'page', path: '/izdelki/proizvajalci/lego/' }] },
  { c: 'si', id: 'pikapolonica', name: 'Pikapolonica', prio: 'B', adapter: 'novi', base: 'https://www.pikapolonica.si', probes: [{ kind: 'page', path: '/lego-kocke' }] },
  { c: 'si', id: 'mojekocke', name: 'MojeKocke', prio: 'B', adapter: 'novi', base: 'https://www.mojekocke.si', probes: [{ kind: 'page', path: '/ponudba/lego/technic/' }] },
  { c: 'si', id: 'megashop-si', name: 'MegaShop SI', prio: 'B', adapter: 'novi (i HR)', base: 'https://www.megashop.si', probes: [{ kind: 'page', path: '/c/?brand=LEGO' }] },
  { c: 'si', id: 'sestavljaj', name: 'Sestavljaj.si', prio: 'B', adapter: 'novi (OpenCart)', base: 'https://sestavljaj.si', probes: [{ kind: 'page', path: '/index.php?route=product/category&path=59' }] },
  { c: 'si', id: 'feelfree-si', name: 'Feelfree.si', prio: 'B', adapter: 'novi (kao HR)', base: 'https://www.feelfree.si', probes: [{ kind: 'page', path: '/lego-kocke' }] },
  { c: 'si', id: 'mueller-si', name: 'Müller SI', prio: 'B', adapter: 'novi', base: 'https://www.mueller.si', probes: [{ kind: 'page', path: '/c/igrace/' }] },
  { c: 'si', id: 'eigrace', name: 'Eigrače', prio: 'C', adapter: 'woocommerce', base: 'https://eigrace.eu', probes: [{ kind: 'woo' }, { kind: 'page', path: '/kategorija-izdelka/lego-kocke/' }] },
  { c: 'si', id: 'kompas', name: 'Kompas Shop', prio: 'C', adapter: 'novi', base: 'https://www.kompas-shop.si', probes: [{ kind: 'page', path: '/sl/kocke/' }] },
  { c: 'si', id: 'bimbo', name: 'Bimbo.si', prio: 'C', adapter: 'novi (OpenCart)', base: 'https://www.bimbo.si', probes: [{ kind: 'page', path: '/lego-kocke' }] },
  { c: 'si', id: 'next-si', name: 'Next SI', prio: 'C', adapter: 'novi', base: 'https://www.next.si', probes: [{ kind: 'page', path: '/en/brands/lego' }] },
  { c: 'si', id: 'funtech', name: 'Funtech', prio: 'C', adapter: 'novi', base: 'https://www.funtech.si', probes: [{ kind: 'page', path: '/si/vsi-oddelki/vse-za-otroke-in-starse/igrace/lego/' }] },

  // ---------------- Crna Gora ----------------
  { c: 'me', id: 'kidsland', name: 'Kidsland', prio: 'A', adapter: 'magento', base: 'https://kidsland.me', probes: [{ kind: 'magento' }, { kind: 'page', path: '/brend/lego' }] },
  { c: 'me', id: 'ananas-me', name: 'Ananas.me', prio: 'A', adapter: 'ananas', base: 'https://ananas.me', probes: [{ kind: 'page', path: '/brendovi/lego' }, { kind: 'page', path: '/kategorije/igracke-za-djecu/lego-kocke' }] },
  { c: 'me', id: 'tehnoplus', name: 'Tehno Plus', prio: 'A', adapter: 'novi', base: 'https://tehnoplus.me', probes: [{ kind: 'page', path: '/sport-hobi-smartwatch/lego-kockice' }] },
  { c: 'me', id: 'toyland', name: 'Toyland (igracke.me)', prio: 'A', adapter: 'shopify', base: 'https://www.igracke.me', probes: [{ kind: 'shopify' }, { kind: 'page', path: '/kategorije/lego' }] },
  { c: 'me', id: 'ekupi-me', name: 'eKupi.me', prio: 'A', adapter: 'ekupi', base: 'https://www.ekupi.me', probes: [{ kind: 'page', path: '/me/Igra%C4%8Dke-i-dje%C4%8Dja-oprema/Igra%C4%8Dke/LEGO/LEGO-Ninjago/c/12293' }] },
  { c: 'me', id: 'multicom', name: 'Multicom', prio: 'B', adapter: 'novi', base: 'https://www.multicom.me', probes: [{ kind: 'page', path: '/igracke-i-bebi-oprema/kockice/lego' }] },
  { c: 'me', id: 'lstore-me', name: 'L Store ME', prio: 'B', adapter: 'lstore', base: 'https://lstore.me', probes: [{ kind: 'shopify' }, { kind: 'page', path: '/' }] },
  { c: 'me', id: 'mbcom', name: 'MBcom', prio: 'B', adapter: 'novi', base: 'https://mb-com.me', probes: [{ kind: 'page', path: '/categ.php?categ_sc=Igracke&brands=LEGO' }] },
  { c: 'me', id: 'gigatron-me', name: 'Gigatron ME', prio: 'C', adapter: 'novi', base: 'https://gigatron.me', probes: [{ kind: 'page', path: '/' }] },
  { c: 'me', id: 'dexy-me', name: 'Dexy ME', prio: 'C', adapter: 'nbshop?', base: 'https://www.dexy.me', probes: [{ kind: 'page', path: '/' }] },
  { c: 'me', id: 'docleapark', name: 'Doclea Park', prio: 'C', adapter: 'novi', base: 'https://docleapark.me', probes: [{ kind: 'page', path: '/' }] },
  { c: 'me', id: 'tehnoplanet', name: 'Tehnoplanet', prio: 'C', adapter: 'novi', base: 'https://tehnoplanet.me', probes: [{ kind: 'page', path: '/c/Lego-kocke' }] },
  { c: 'me', id: 'pcelica', name: 'Knjižara Pčelica', prio: 'C', adapter: 'novi', base: 'https://www.knjizarapcelica.me', probes: [{ kind: 'page', path: '/me/artikal/lego/' }] },

  // ---------------- Severna Makedonija ----------------
  { c: 'mk', id: 'smartshop', name: 'SmartShop.mk', prio: 'A', adapter: 'woocommerce', base: 'https://smartshop.mk', probes: [{ kind: 'woo' }, { kind: 'page', path: '/product-category/igrachki-glodari-3-3/lego/' }] },
  { c: 'mk', id: 'babycenter-mk', name: 'Baby Center MK', prio: 'A', adapter: 'babycenter (novi)', base: 'https://www.babycenter.mk', probes: [{ kind: 'page', path: '/lego' }] },
  { c: 'mk', id: 'babycenter-mk-b2c', name: 'Baby Center MK (b2c)', prio: 'A', adapter: 'babycenter (novi)', base: 'https://b2c.babycenter.mk', probes: [{ kind: 'page', path: '/katalog/lego' }] },
  { c: 'mk', id: 'krs', name: 'KRŠ', prio: 'A', adapter: 'woocommerce', base: 'https://krs.mk', probes: [{ kind: 'woo' }, { kind: 'page', path: '/kategorija/igr/lego/' }] },
  { c: 'mk', id: 'ananas-mk', name: 'Ananas.mk', prio: 'A', adapter: 'ananas', base: 'https://ananas.mk', probes: [{ kind: 'page', path: '/kategorii/igracki/lego-kocki' }] },
  { c: 'mk', id: 'wenice', name: 'Wenice.mk', prio: 'A', adapter: 'novi', base: 'https://wenice.mk', probes: [{ kind: 'page', path: '/Product/ProductsPerSubCategory?subCatId=112' }] },
  { c: 'mk', id: 'literatura', name: 'Literatura.mk', prio: 'A', adapter: 'nbshop', base: 'https://literatura.mk', probes: [{ kind: 'page', path: '/lego-kocki' }] },
  { c: 'mk', id: 'kinderlend', name: 'Kinderlend', prio: 'B', adapter: 'woocommerce', base: 'https://shop.kinderlend.mk', probes: [{ kind: 'woo' }] },
  { c: 'mk', id: 'neptun-mk', name: 'Neptun.mk', prio: 'B', adapter: 'novi', base: 'https://www.neptun.mk', probes: [{ kind: 'page', path: '/lego.nspx' }] },
  { c: 'mk', id: 'topolino', name: 'Topolino.mk', prio: 'B', adapter: 'woocommerce', base: 'https://topolino.mk', probes: [{ kind: 'woo' }] },
  { c: 'mk', id: 'bubamarashop', name: 'Bubamara Shop', prio: 'C', adapter: 'novi', base: 'https://bubamarashop.mk', probes: [{ kind: 'page', path: '/lego-c372' }] },
  { c: 'mk', id: 'ex-mk', name: 'Ex.mk', prio: 'C', adapter: 'novi', base: 'https://ex.mk', probes: [{ kind: 'page', path: '/index.php/podaroci-za-deca/kocki-i-igracki-za-gradenje' }] },
  { c: 'mk', id: 'dambo', name: 'Dambo.mk', prio: 'C', adapter: 'woocommerce', base: 'https://dambo.mk', probes: [{ kind: 'woo' }, { kind: 'page', path: '/product-category/igracki/kocki/lego/' }] },
  { c: 'mk', id: 'gjirafa50-mk', name: 'Gjirafa50.mk', prio: 'C', adapter: 'novi', base: 'https://gjirafa50.mk', probes: [{ kind: 'page', path: '/lego' }] },
];

// ---------------------------------------------------------------- robots.txt

/** Groups of a robots.txt: [{ agents: ['*'], rules: [{ allow, path }], delay }] */
export function parseRobots(txt) {
  const groups = [];
  let cur = null;
  let lastWasAgent = false;
  for (const raw of String(txt).split(/\r?\n/)) {
    const line = raw.replace(/#.*/, '').trim();
    if (!line) continue;
    const m = line.match(/^([A-Za-z-]+)\s*:\s*(.*)$/);
    if (!m) continue;
    const key = m[1].toLowerCase();
    const val = m[2].trim();
    if (key === 'user-agent') {
      if (!cur || !lastWasAgent) {
        cur = { agents: [], rules: [], delay: null };
        groups.push(cur);
      }
      cur.agents.push(val.toLowerCase());
      lastWasAgent = true;
      continue;
    }
    lastWasAgent = false;
    if (!cur) continue;
    if (key === 'allow' || key === 'disallow') cur.rules.push({ allow: key === 'allow', path: val });
    else if (key === 'crawl-delay') {
      const n = Number.parseFloat(val);
      if (Number.isFinite(n)) cur.delay = n;
    }
  }
  return groups;
}

/** Rules and Crawl-delay that apply to our bot: the most specific matching agent, else "*" */
export function rulesFor(groups, userAgent = USER_AGENT) {
  const token = userAgent.toLowerCase().split('/')[0].trim();
  let bestAgent = null;
  for (const g of groups) {
    for (const a of g.agents) {
      if (a === '*') {
        if (bestAgent === null) bestAgent = '*';
      } else if (token.includes(a) && (bestAgent === null || bestAgent === '*' || a.length > bestAgent.length)) {
        bestAgent = a;
      }
    }
  }
  if (bestAgent === null) return { rules: [], delay: null };
  const chosen = groups.filter((g) => g.agents.includes(bestAgent));
  const delays = chosen.map((g) => g.delay).filter((d) => d !== null);
  return { rules: chosen.flatMap((g) => g.rules), delay: delays.length ? Math.max(...delays) : null };
}

function ruleMatches(pattern, path) {
  const anchored = pattern.endsWith('$');
  const body = anchored ? pattern.slice(0, -1) : pattern;
  const re = new RegExp(`^${body.split('*').map((s) => s.replace(/[.+?^${}()|[\]\\]/g, '\\$&')).join('.*')}${anchored ? '$' : ''}`);
  return re.test(path);
}

/** Longest matching rule wins; on a tie Allow wins; no match = allowed (Google's reading) */
export function isAllowed(rules, pathAndQuery) {
  const variants = new Set([pathAndQuery]);
  try {
    variants.add(decodeURI(pathAndQuery));
  } catch {
    /* keep the encoded form */
  }
  for (const p of variants) {
    let best = null;
    for (const r of rules) {
      if (!r.path || !ruleMatches(r.path, p)) continue;
      if (!best || r.path.length > best.path.length || (r.path.length === best.path.length && r.allow)) best = r;
    }
    if (best && !best.allow) return false;
  }
  return true;
}

// ---------------------------------------------------------------- what a page tells us

export const MARKERS = [
  ['Shopify', /cdn\.shopify\.com|Shopify\.theme|myshopify\.com/i],
  ['WooCommerce', /woocommerce/i],
  ['WordPress', /wp-content\//i],
  ['Magento', /Magento_|mage\/cookies|requirejs-config|hyva/i],
  ['NBSHOP', /nbshop|nb soft/i],
  ['nopCommerce', /nopcommerce/i],
  ['PrestaShop', /prestashop/i],
  ['OpenCart', /route=product\/|catalog\/view\/theme/i],
  ['Sylius', /sylius/i],
  ['Drupal', /content="Drupal \d|drupal-settings-json|\/sites\/default\/files\//i],
  ['SAP', /\/_ui\/|sys_master|cx-storefront/i],
  ['Next.js', /__NEXT_DATA__|self\.__next_f|\/_next\//],
  ['JSON-LD', /application\/ld\+json/i],
  ['ItemList', /"@type"\s*:\s*"ItemList"/],
  ['Product', /"@type"\s*:\s*"Product"/],
  ['data-productcode', /data-productcode=/i],
  ['InstantSearch', /InstantSearchInitialResults/],
  ['ng-state', /id="ng-state"/],
];

export function detectMarkers(html) {
  return MARKERS.filter(([, re]) => re.test(html)).map(([name]) => name);
}

/** Why a response looks like a bot wall, or null */
export function blockReason(status, body, headers = new Headers()) {
  if (status === 401 || status === 403) return `HTTP ${status}`;
  if (status === 429) return 'HTTP 429 (previše zahteva)';
  const low = String(body).slice(0, 30000).toLowerCase();
  if (/cf-chl|challenge-platform|just a moment\.\.\.|attention required|cf-browser-verification/.test(low)) return 'Cloudflare izazov';
  if (/captcha-delivery|datadome/.test(low)) return 'DataDome';
  if (/sicherheitsprüfung|preverjanje brskalnika|provjera preglednika|checking your browser|browser check/.test(low)) return 'provera pregledača';
  if (/g-recaptcha|hcaptcha|turnstile/.test(low) && low.length < 15000) return 'captcha';
  if (status === 503 && (headers.get('server') ?? '').toLowerCase().includes('cloudflare')) return 'Cloudflare HTTP 503';
  return null;
}

/** 5-digit numbers written next to "LEGO" (a rough sign that set numbers can be read from the page) */
export function setNumbersNearLego(html) {
  const text = String(html).replace(/<[^>]+>/g, ' ').replace(/\\u002F/g, '/').replace(/\s+/g, ' ');
  const found = new Set();
  for (const re of [/lego.{0,120}?(?<![\d.,])([1-9]\d{4})(?![\d.,])/gis, /(?<![\d.,])([1-9]\d{4})(?![\d.,]).{0,60}?lego/gis]) {
    for (const m of text.matchAll(re)) found.add(m[1]);
  }
  return [...found];
}

// ---------------------------------------------------------------- HTTP

const sleep = (ms) => new Promise((r) => setTimeout(r, ms));
const MAX_BODY = 3_000_000;

async function get(url, { accept = 'text/html,application/xhtml+xml', timeoutMs = 20000 } = {}) {
  const started = Date.now();
  try {
    const res = await fetch(url, {
      headers: { 'User-Agent': USER_AGENT, Accept: accept, 'Accept-Language': 'hr,sl,mk,sr;q=0.8,en;q=0.5' },
      redirect: 'follow',
      signal: AbortSignal.timeout(timeoutMs),
    });
    let body = await res.text();
    if (body.length > MAX_BODY) body = body.slice(0, MAX_BODY);
    return { ok: true, status: res.status, url: res.url, headers: res.headers, body, ms: Date.now() - started };
  } catch (err) {
    const cause = err?.cause?.code || err?.cause?.message || err?.name || 'greška';
    return { ok: false, status: 0, url, headers: new Headers(), body: '', ms: Date.now() - started, error: String(cause) };
  }
}

function probePath(probe) {
  switch (probe.kind) {
    case 'shopify':
      return probe.collection ? `/collections/${probe.collection}/products.json?limit=1` : '/products.json?limit=1';
    case 'woo':
      return `/wp-json/wc/store/v1/products?per_page=1${probe.query ?? '&search=lego'}`;
    case 'magento':
      return `/graphql?query=${encodeURIComponent('{products(search:"lego",pageSize:1){total_count items{sku name}}}')}`;
    case 'sylius':
      return '/api/v2/shop/products?itemsPerPage=1';
    default:
      return probe.path;
  }
}

function shorten(s, n = 60) {
  const t = String(s ?? '').replace(/\s+/g, ' ').trim();
  return t.length > n ? `${t.slice(0, n - 1)}…` : t;
}

/** Reads one probe response: { status: 'ok'|'prazno'|'blok'|'greska', detail } */
export function readProbe(probe, res) {
  if (!res.ok) return { status: 'greska', detail: res.error };
  const blocked = blockReason(res.status, res.body, res.headers);
  if (blocked) return { status: 'blok', detail: blocked };
  if (res.status >= 400) return { status: 'greska', detail: `HTTP ${res.status}` };
  const json = () => {
    try {
      return JSON.parse(res.body);
    } catch {
      return undefined;
    }
  };
  switch (probe.kind) {
    case 'shopify': {
      const j = json();
      if (!Array.isArray(j?.products)) return { status: 'prazno', detail: 'nije Shopify JSON' };
      const p = j.products[0];
      if (!p) return { status: 'prazno', detail: 'JSON bez proizvoda' };
      return { status: 'ok', detail: `JSON radi: "${shorten(p.title, 45)}" sku ${p.variants?.[0]?.sku || '-'}` };
    }
    case 'woo': {
      const j = json();
      if (!Array.isArray(j)) return { status: 'prazno', detail: 'nije Store API JSON' };
      const total = res.headers.get('x-wp-total');
      const p = j[0];
      return { status: j.length ? 'ok' : 'prazno', detail: `Store API radi: ${total ?? '?'} rezultata za "lego"${p ? `, npr. "${shorten(p.name, 40)}" sku ${p.sku || '-'}` : ''}` };
    }
    case 'magento': {
      const j = json();
      const products = j?.data?.products;
      if (!products) return { status: 'prazno', detail: j?.errors?.[0]?.message ? shorten(j.errors[0].message, 70) : 'nije GraphQL odgovor' };
      const it = products.items?.[0];
      return { status: 'ok', detail: `GraphQL radi: ${products.total_count} za "lego"${it ? `, npr. "${shorten(it.name, 40)}" sku ${it.sku}` : ''}` };
    }
    case 'sylius': {
      const j = json();
      const total = j?.['hydra:totalItems'] ?? j?.totalItems;
      if (total === undefined) return { status: 'prazno', detail: 'nije Sylius API' };
      return { status: 'ok', detail: `Sylius API radi: ${total} proizvoda` };
    }
    default: {
      const markers = detectMarkers(res.body);
      const nums = setNumbersNearLego(res.body);
      const kb = Math.round(res.body.length / 1024);
      const moved = new URL(res.url).host !== new URL(probe.base ?? res.url).host ? ` → ${new URL(res.url).host}` : '';
      const detail = `${res.status} ${kb} KB${moved} · ${markers.join(', ') || 'bez prepoznatih oznaka'} · ${nums.length} brojeva setova${nums.length ? ` (${nums.slice(0, 3).join(', ')})` : ''}`;
      return { status: nums.length >= 3 || markers.length ? 'ok' : 'prazno', detail };
    }
  }
}

// ---------------------------------------------------------------- one shop

export async function probeShop(shop, { pauseMs = 1500 } = {}) {
  const origin = new URL(shop.base).origin;
  const out = { id: shop.id, c: shop.c, name: shop.name, prio: shop.prio, adapter: shop.adapter, robots: null, probes: [], verdict: '' };

  const robotsRes = await get(`${origin}/robots.txt`, { accept: 'text/plain,*/*' });
  let rules = [];
  let delayMs = pauseMs;
  if (!robotsRes.ok) out.robots = `nedostupan (${robotsRes.error})`;
  else if (blockReason(robotsRes.status, robotsRes.body, robotsRes.headers)) out.robots = `blokiran (${blockReason(robotsRes.status, robotsRes.body, robotsRes.headers)})`;
  else if (robotsRes.status >= 400) out.robots = `nema (HTTP ${robotsRes.status})`;
  else {
    const mine = rulesFor(parseRobots(robotsRes.body));
    rules = mine.rules;
    if (mine.delay) delayMs = Math.max(pauseMs, Math.min(mine.delay * 1000, 15000));
    out.robots = `ok${mine.delay ? `, Crawl-delay ${mine.delay}` : ''}`;
  }

  for (const probe of shop.probes) {
    const path = probePath(probe);
    const url = new URL(path, origin);
    const pq = url.pathname + url.search;
    if (!isAllowed(rules, pq)) {
      out.probes.push({ kind: probe.kind, path, status: 'robots', detail: 'robots.txt zabranjuje' });
      continue;
    }
    await sleep(delayMs);
    const accept = probe.kind === 'page' ? undefined : probe.kind === 'sylius' ? 'application/ld+json' : 'application/json';
    const res = await get(url.toString(), accept ? { accept } : {});
    out.probes.push({ kind: probe.kind, path, ms: res.ms, ...readProbe({ ...probe, base: shop.base }, res) });
  }

  const st = out.probes.map((p) => p.status);
  if (st.includes('ok')) out.verdict = 'radi';
  else if (st.length && st.every((s) => s === 'robots')) out.verdict = 'robots zabranjuje';
  else if (st.includes('blok') || out.robots?.startsWith('blokiran')) out.verdict = 'blokira server';
  else if (st.includes('robots')) out.verdict = 'robots zabranjuje deo';
  else if (st.length && st.every((s) => s === 'greska')) out.verdict = 'ne odgovara';
  else out.verdict = 'nema podataka';
  return out;
}

// ---------------------------------------------------------------- main

function parseArgs(argv) {
  const args = argv.filter((a) => a !== '-');
  const val = (name) => {
    const i = args.indexOf(name);
    return i >= 0 ? args[i + 1] : undefined;
  };
  return {
    countries: (val('--zemlja') ?? 'hr,si,me,mk').split(',').map((s) => s.trim().toLowerCase()).filter(Boolean),
    only: val('--samo')?.split(',').map((s) => s.trim()).filter(Boolean),
    pauseMs: Number(val('--pauza') ?? 1500),
    json: args.includes('--json'),
  };
}

const ICON = { ok: 'OK  ', prazno: 'PRAZNO', blok: 'BLOK', greska: 'GREŠKA', robots: 'ROBOTS' };

function printShop(r) {
  const head = `${r.c.toUpperCase()} ${r.prio} ${r.id.padEnd(18)} ${r.name.padEnd(24)} ${r.verdict.toUpperCase()}`;
  console.log(head);
  console.log(`      robots.txt: ${r.robots} · adapter: ${r.adapter}`);
  for (const p of r.probes) console.log(`      ${p.kind.padEnd(8)} ${(ICON[p.status] ?? p.status).padEnd(7)} ${p.detail}`);
}

export async function main(argv = process.argv.slice(2)) {
  const opts = parseArgs(argv);
  const shops = SHOPS.filter((s) => opts.countries.includes(s.c) && (!opts.only || opts.only.includes(s.id)));
  if (!shops.length) {
    console.error('Nijedna radnja ne odgovara izboru. Primer: --zemlja hr ili --samo lstore-hr');
    process.exitCode = 1;
    return [];
  }
  if (!opts.json) console.log(`Kockolov proba prodavnica · ${new Date().toISOString()} · ${shops.length} radnji · UA: ${USER_AGENT}\n`);

  // a few shops at once (each its own site); requests to one site stay sequential and spaced
  const results = new Array(shops.length);
  let next = 0;
  const worker = async () => {
    while (next < shops.length) {
      const i = next++;
      results[i] = await probeShop(shops[i], { pauseMs: opts.pauseMs });
      if (!opts.json) printShop(results[i]);
    }
  };
  await Promise.all(Array.from({ length: Math.min(4, shops.length) }, worker));

  if (opts.json) {
    console.log(JSON.stringify(results, null, 2));
    return results;
  }
  console.log('\nSažetak');
  for (const c of opts.countries) {
    const rs = results.filter((r) => r.c === c);
    if (!rs.length) continue;
    const by = (v) => rs.filter((r) => r.verdict === v).map((r) => r.id);
    console.log(`  ${COUNTRY_NAMES[c] ?? c}: ${rs.length} radnji · radi ${by('radi').length}`);
    for (const v of ['blokira server', 'robots zabranjuje', 'robots zabranjuje deo', 'ne odgovara', 'nema podataka']) {
      if (by(v).length) console.log(`    ${v}: ${by(v).join(', ')}`);
    }
  }
  return results;
}

// run when executed (file or stdin), not when imported by the tests
if (!process.env.VITEST) await main();
