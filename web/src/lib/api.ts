import { API_BASE, appPlatform, appToken, isApp, setAppToken } from './platform';

export class ApiError extends Error {
  constructor(
    public status: number,
    message: string,
    /** machine-readable reason from the server, e.g. 'unconfirmed' */
    public code?: string,
  ) {
    super(message);
  }
}

/** Page rendering on the server (entry-server.tsx): the server answers API calls itself, as the visitor. */
type ServerFetch = (path: string, init: RequestInit) => Promise<Response>;
let serverFetch: ServerFetch | null = null;
export const setServerFetch = (f: ServerFetch | null) => {
  serverFetch = f;
};

export async function api<T>(path: string, init: RequestInit & { json?: unknown } = {}): Promise<T> {
  const { json, headers, ...rest } = init;
  // in the Android/iOS app: kockolov.rs's API, signed in with the token kept on the phone
  const token = appToken();
  const res = await (serverFetch ?? ((u: string, i: RequestInit) => fetch(`${API_BASE}${u}`, i)))(path, {
    credentials: isApp ? 'omit' : 'same-origin',
    ...rest,
    headers: {
      ...(json !== undefined ? { 'Content-Type': 'application/json' } : {}),
      ...(isApp ? { 'X-Kockolov-App': appPlatform ?? 'app', ...(token ? { Authorization: `Bearer ${token}` } : {}) } : {}),
      ...headers,
    },
    body: json !== undefined ? JSON.stringify(json) : rest.body,
  });
  if (isApp) {
    // a sign-in (login, confirmed e-mail, new password) hands the app its token; an expired one is dropped
    const fresh = res.headers.get('x-kockolov-token');
    if (fresh) await setAppToken(fresh);
    else if (res.status === 401 && token) await setAppToken(null);
  }
  const text = await res.text();
  const data = text ? JSON.parse(text) : null;
  if (!res.ok) throw new ApiError(res.status, data?.error ?? `Greška ${res.status}`, data?.code);
  return data as T;
}

export type Reason =
  /** sale = the LEGO Store itself has the set below its regular price */
  | { type: 'vs_rrp'; pct: number; amount: number; sale?: true }
  | { type: 'vs_next'; pct: number; amount: number; shop: string; seller: string }
  | { type: 'shop_sale'; pct: number }
  | { type: 'new_low'; days: number }
  | { type: 'only_offer' };

export interface SetSummary {
  set_num: string;
  name: string;
  theme_slug: string | null;
  theme_name: string | null;
  image_url: string | null;
  rrp_rsd: number | null;
  age_min: number | null;
  best_price: number | null;
  any_price: number | null;
  offers_in_stock: number;
  shops_in_stock: number;
  shops: string[];
  shop_sale: boolean;
  best_shop: string | null;
  best_seller: string | null;
  best_offer_id: number | null;
  discount_pct: number;
  deal_score: number | null;
  deal_rank: number | null;
  /** active second-hand ads for this set, and the cheapest one */
  used_count?: number;
  used_min_price?: number | null;
}

/** A set found only in second-hand ads (no shop offer) */
export interface UsedOnlySet {
  set_num: string;
  name: string;
  theme_slug: string | null;
  theme_name: string | null;
  image_url: string | null;
  used_count: number;
  used_min_price: number | null;
}

/** A second-hand ad for the set, as a row next to the shops' offers */
export interface UsedAd {
  id: number;
  title: string;
  price_rsd: number;
  negotiable: boolean;
  condition: 'like_new' | 'used_complete' | 'used_incomplete' | 'parts';
  city: string;
  image: string | null;
  created_at: string;
}

/** Name and picture of a set that is sold by members-only shops only */
export interface LockedSet {
  name: string;
  image_url: string | null;
}

export interface SearchResponse {
  total: number;
  page: number;
  size: number;
  sort: string;
  items: SetSummary[];
  /** anonymous visitors only: sets that exist only in members-only shops (name and picture only) */
  locked?: { total: number; items: LockedSet[] };
  /** sets that match the search and exist only in second-hand ads */
  used_only?: UsedOnlySet[];
  facets: { themes: { slug: string | null; count: number }[]; shops: { id: string; count: number }[] };
  /** asked for with summary=1 (a theme's, gift or age page): the list in a few numbers */
  summary?: ListSummary;
  /** a theme's own page: what the theme is, and the questions whose answer doesn't change (server/src/seo/themeCopy.ts) */
  about?: { intro: string; faq?: { q: string; a: string }[] };
  /** the search was a set number that isn't in the list: that set (out of stock, or no shop ever had it) */
  exact?: { set_num: string; name: string; image_url: string | null; year: number | null; theme_name: string | null; has_offers: boolean };
}

export interface ListSummary {
  total: number;
  min_price: number | null;
  max_price: number | null;
  /** half of the sets cost this much or less */
  median_price?: number | null;
  on_sale: number;
  cheapest: { set_num: string; name: string; price: number; shop?: string; seller?: string | null } | null;
}

export interface Offer {
  id: number;
  shop_id: string;
  shop_name: string;
  shop_kind: string;
  seller: string;
  title: string;
  url: string;
  image_url: string | null;
  price_rsd: number;
  regular_price_rsd: number | null;
  in_stock: boolean;
  stock_qty: number | null;
  last_seen: string;
  price_changed_at: string;
  match_method: string | null;
}

export interface HistoryPoint {
  offer_id: number;
  price_rsd: number;
  in_stock: boolean;
  recorded_at: string;
}

export interface SetDetail {
  set: {
    set_num: string;
    name: string;
    name_en: string | null;
    theme_slug: string | null;
    theme_name: string | null;
    year: number | null;
    pieces: number | null;
    age_min: number | null;
    image_url: string | null;
    rrp_rsd: number | null;
    created_at: string;
    /** the LEGO Store's product text, one paragraph per line */
    description?: string | null;
    /** box barcode (EAN-13) */
    ean?: string | null;
  };
  offers: Offer[];
  /** active second-hand ads for this set (cheapest first) */
  used?: UsedAd[];
  history: HistoryPoint[];
  stats: { lowest_ever: number | null; lowest_ever_at?: string | null; lowest_30d: number | null; tracked_since: string | null } | null;
  deal: { day: string; rank: number; score: number; best_price_rsd: number; reference_price_rsd: number | null; reasons: Reason[] } | null;
  related: SetSummary[];
  watched: boolean;
  /** visitors only: in-stock offers from members-only shops they can't see, and from how many shops */
  hidden_offers?: number;
  hidden_shops?: number;
}

export interface Deal {
  day: string;
  rank: number;
  score: number;
  best_price_rsd: number;
  reference_price_rsd: number | null;
  reasons: Reason[];
  set_num: string;
  name: string;
  theme_slug: string | null;
  theme_name: string | null;
  image_url: string | null;
  rrp_rsd: number | null;
  age_min: number | null;
  best_shop: string | null;
  best_seller: string | null;
  best_url: string | null;
  best_shop_name: string | null;
  offers_in_stock: number;
}

export interface Theme {
  slug: string;
  name: string;
  count: number;
  image_url: string | null;
}

export interface Shop {
  id: string;
  name: string;
  url: string;
  kind: string;
  /** prices shown to signed-in users only */
  members_only?: boolean;
  offers_in_stock: number;
  sellers: number;
  last_crawl: string | null;
}

export interface Stats {
  sets_in_stock: number;
  offers_in_stock: number;
  shops: number;
  sellers: number;
  last_update: string | null;
  deals_today: number;
  /** shops whose prices only signed-in users see */
  members_shops?: number;
  /** in-stock offers in those shops (the sign-up invitation on the home page names it) */
  members_offers?: number;
}

export interface User {
  id: number;
  email: string;
  name: string;
  role: 'user' | 'admin';
  digest_enabled: boolean;
  news_enabled?: boolean;
  currency?: 'RSD' | 'EUR';
  phone?: string | null;
  msg_email_enabled?: boolean;
  /** phone notifications switched off per kind; a missing key means on */
  push_prefs?: Partial<Record<PushKind, boolean>>;
}

/** Kinds of phone notifications the account page can switch on and off (server: push/notify.ts) */
export type PushKind = 'prices' | 'messages' | 'watched_ads' | 'my_ads' | 'new_ads';

export interface MeResponse {
  user: User | null;
  publicMode: boolean;
  registrationOpen: boolean;
  /** Oglasi (classifieds) are on for this user */
  listings?: boolean;
  /** reCAPTCHA v3 site key; null = the bot check is off */
  recaptchaSiteKey?: string | null;
  /** Google OAuth client ID; null = the Google button is off */
  googleClientId?: string | null;
  /** NBS middle rate: RSD for 1 EUR (day is null while only the fallback is known) */
  fx?: { eur: { rate: number; day: string | null } };
  /** Umami address and website id; null while statistics are off */
  analytics?: { url: string; id: string } | null;
}

export interface BlogImage {
  url: string;
  width: number;
  height: number;
  alt: string;
}

export interface BlogSummary {
  slug: string;
  title: string;
  description: string;
  /** YYYY-MM-DD */
  date: string;
  author: string;
  image: BlogImage | null;
  minutes: number;
}

export interface BlogPost extends BlogSummary {
  /** the article, already rendered from Markdown on the server */
  html: string;
  keywords: string[];
}
