// Types for probe-shops.mjs (a dependency-free script run on the server; imported by its tests)

export type ProbeKind = 'shopify' | 'woo' | 'magento' | 'sylius' | 'page';
export interface Probe {
  kind: ProbeKind;
  path?: string;
  collection?: string;
  query?: string;
}
export interface Shop {
  c: 'hr' | 'si' | 'me' | 'mk';
  id: string;
  name: string;
  prio: 'A' | 'B' | 'C';
  adapter: string;
  base: string;
  probes: Probe[];
}
export interface RobotsRule {
  allow: boolean;
  path: string;
}
export interface RobotsGroup {
  agents: string[];
  rules: RobotsRule[];
  delay: number | null;
}
export type ProbeStatus = 'ok' | 'prazno' | 'blok' | 'greska' | 'robots';
export interface ProbeResult {
  kind: ProbeKind;
  path: string;
  status: ProbeStatus;
  detail: string;
  ms?: number;
}
export interface ShopResult {
  id: string;
  c: string;
  name: string;
  prio: string;
  adapter: string;
  robots: string | null;
  probes: ProbeResult[];
  verdict: string;
}

export const USER_AGENT: string;
export const SHOPS: Shop[];
export const MARKERS: [string, RegExp][];
export function parseRobots(txt: string): RobotsGroup[];
export function rulesFor(groups: RobotsGroup[], userAgent?: string): { rules: RobotsRule[]; delay: number | null };
export function isAllowed(rules: RobotsRule[], pathAndQuery: string): boolean;
export function detectMarkers(html: string): string[];
export function blockReason(status: number, body: string, headers?: Headers): string | null;
export function setNumbersNearLego(html: string): string[];
export function readProbe(
  probe: Probe & { base?: string },
  res: { ok: boolean; status: number; url: string; headers: Headers; body: string; error?: string },
): { status: ProbeStatus; detail: string };
export function probeShop(shop: Shop, opts?: { pauseMs?: number }): Promise<ShopResult>;
export function main(argv?: string[]): Promise<ShopResult[]>;
