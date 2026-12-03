import { useQuery } from '@tanstack/react-query';
import { useState } from 'react';
import { Link } from 'react-router';
import { ClockIcon } from '../components/icons';
import { SetCard } from '../components/SetCard';
import { CardSkeleton, cx, EmptyState, ErrorState } from '../components/ui';
import { t, tn } from '../i18n';
import { api, type ListSummary, type SetSummary } from '../lib/api';
import { money, shopName } from '../lib/format';
import { usePageTitle } from '../lib/title';

/*
 * LEGO adventski kalendari i božićni setovi (/bozic): every advent calendar and Christmas set a shop has in
 * stock, with the lowest price (server/src/deals/christmas.ts), for both Christmases. The hero is an advent
 * calendar of its own, Catholic or Orthodox: 24 doors, the ones already past open, today's in yellow (it
 * swings open when shown).
 */

interface ChristmasList {
  items: SetSummary[];
  summary: ListSummary | null;
}
interface ChristmasData {
  today: string;
  christmas: string;
  advent: ChristmasList;
  xmas: ChristmasList;
}

const DAY = 86_400_000;

/*
 * Two advent calendars, one for each Christmas people here celebrate: the Catholic one on 25 December
 * (doors 1 December to 24 December) and the Orthodox one on 7 January (doors 14 December to Badnji dan,
 * 6 January: 24 days as well).
 */
type Calendar = 'c' | 'o';
const FIRST_DOOR: Record<Calendar, [month: number, day: number]> = { c: [11, 1], o: [11, 14] };

/** Today's door in a calendar: 0 before it starts, 1–24 while it runs, 25 once it's done */
function door(today: string, cal: Calendar): number {
  const [y, m, d] = today.split('-').map(Number);
  const season = m === 1 ? y - 1 : y; // January belongs to the season that began in December
  const [fm, fd] = FIRST_DOOR[cal];
  const n = Math.round((Date.UTC(y, m - 1, d) - Date.UTC(season, fm, fd)) / DAY) + 1;
  if (m > 1 && m < 11) return 0;
  return n < 1 ? 0 : Math.min(n, 25);
}

/** "Danas se otvara 3. prozor…" for one or both calendars, a Christmas greeting, or when they start */
function dateLine(today: string): string {
  const c = door(today, 'c');
  const o = door(today, 'o');
  const md = today.slice(5);
  if (md === '12-25') return t('xmas.today.c', { n: o });
  if (md === '01-07') return t('xmas.today');
  if (c >= 1 && c <= 24) return o >= 1 ? t('xmas.door.both', { c, o }) : t('xmas.door.c', { n: c });
  if (o >= 1 && o <= 24) return t('xmas.door.o', { n: o });
  return t('xmas.before');
}

/** The calendar opened first: the Catholic one until the Orthodox one starts, then the Orthodox one */
const firstCalendar = (today: string): Calendar => (door(today, 'o') === 0 && door(today, 'c') >= 1 ? 'c' : 'o');

function AdventCalendar({ today }: { today: string }) {
  const [cal, setCal] = useState<Calendar>(() => firstCalendar(today));
  const day = door(today, cal);
  return (
    <div>
      <div role="group" aria-label={t('xmas.cal.label')} className="mb-3 grid grid-cols-2 gap-1 rounded-full bg-white/10 p-1">
        {(['c', 'o'] as const).map((k) => (
          <button
            key={k}
            type="button"
            aria-pressed={cal === k}
            onClick={() => setCal(k)}
            className={cx('xmas-tab', cal === k && 'xmas-tab-on')}
          >
            {t(`xmas.cal.${k}`)}
          </button>
        ))}
      </div>
      <div className="grid grid-cols-6 gap-1.5 sm:gap-2" aria-hidden>
        {Array.from({ length: 24 }, (_, i) => {
          const n = i + 1;
          const state = n < day ? 'open' : n === day ? 'today' : 'closed';
          return (
            <span key={n} className={cx('xmas-door', `xmas-door-${state}`)}>
              <span className="tabular">{n}</span>
              {state === 'today' && <span className="xmas-flap" />}
            </span>
          );
        })}
      </div>
      <p className="mt-3 text-pretty text-sm text-white/65">{t(`xmas.cal.${cal}.note`)}</p>
    </div>
  );
}

function Count({ s }: { s: ListSummary | null }) {
  if (!s?.total || s.min_price == null) return null;
  return (
    <p className="mt-1 text-ink-2">
      {s.total === 1 ? t('summary.single', { min: money(s.min_price) }) : tn('summary.stock', s.total, { min: money(s.min_price), max: money(s.max_price) })}
    </p>
  );
}

function Grid({ list, empty }: { list: ChristmasList; empty: string }) {
  if (!list.items.length) return <EmptyState title={empty} />;
  return (
    <div className="grid grid-cols-2 gap-3 sm:gap-4 md:grid-cols-3 xl:grid-cols-4">
      {list.items.map((s) => (
        <SetCard key={s.set_num} s={s} />
      ))}
    </div>
  );
}

export default function ChristmasPage() {
  usePageTitle(t('xmas.pageTitle'));
  const q = useQuery({ queryKey: ['bozic'], queryFn: () => api<ChristmasData>('/api/bozic') });
  const d = q.data;
  const a = d?.advent.summary;

  return (
    <div className="pb-12">
      {/* hero: a Christmas-green night in light and dark theme, with an advent calendar of its own */}
      <section aria-labelledby="xmas-title" className="xmas-hero relative isolate overflow-hidden">
        <div className="xmas-field absolute inset-0 -z-10" aria-hidden />
        <div className="mx-auto grid max-w-7xl gap-9 px-4 pb-10 pt-9 sm:px-6 sm:pb-14 sm:pt-14 lg:grid-cols-[minmax(0,1fr)_380px] lg:items-center lg:gap-14">
          <div className="min-w-0">
            {d && (
              <p className="flex items-center gap-2 text-sm font-bold text-brand sm:text-base">
                <ClockIcon size={17} className="shrink-0" />
                {dateLine(d.today)}
              </p>
            )}
            <h1 id="xmas-title" className="mt-4 text-balance text-[2.3rem] font-extrabold leading-[1] tracking-[-0.03em] sm:text-6xl lg:text-[4.25rem]">
              {t('xmas.title')}
            </h1>
            <p className="mt-5 max-w-2xl text-pretty text-base text-white/75 sm:text-lg">{t('xmas.lead')}</p>
            <div className="mt-7 flex flex-wrap gap-2">
              <a href="#kalendari" className="xmas-jump">
                {t('xmas.advent.title')}
                {a?.total ? <span className="tabular opacity-70">{a.total}</span> : null}
              </a>
              <a href="#setovi" className="xmas-jump">
                {t('xmas.xmas.title')}
                {d?.xmas.summary?.total ? <span className="tabular opacity-70">{d.xmas.summary.total}</span> : null}
              </a>
            </div>
          </div>
          {d && <AdventCalendar today={d.today} />}
        </div>
      </section>

      {q.isError ? (
        <div className="mx-auto max-w-7xl px-4 pt-10 sm:px-6">
          <ErrorState onRetry={() => q.refetch()} />
        </div>
      ) : !d ? (
        <div className="mx-auto grid max-w-7xl grid-cols-2 gap-3 px-4 pt-10 sm:gap-4 sm:px-6 md:grid-cols-3 xl:grid-cols-4">
          {Array.from({ length: 8 }, (_, i) => (
            <CardSkeleton key={i} />
          ))}
        </div>
      ) : (
        <>
          <section id="kalendari" aria-labelledby="kalendari-title" className="mx-auto max-w-7xl scroll-mt-20 px-4 pt-10 sm:px-6 sm:pt-14">
            <div className="mb-5 max-w-3xl">
              <h2 id="kalendari-title" className="text-2xl font-extrabold tracking-tight sm:text-3xl">
                {t('xmas.advent.title')}
              </h2>
              <p className="mt-2 text-pretty text-ink-2">{t('xmas.advent.text')}</p>
              <Count s={a ?? null} />
            </div>
            <Grid list={d.advent} empty={t('xmas.empty.advent')} />
          </section>

          <section id="setovi" aria-labelledby="setovi-title" className="mx-auto max-w-7xl scroll-mt-20 px-4 pt-12 sm:px-6 sm:pt-16">
            <div className="mb-5 max-w-3xl">
              <h2 id="setovi-title" className="text-2xl font-extrabold tracking-tight sm:text-3xl">
                {t('xmas.xmas.title')}
              </h2>
              <p className="mt-2 text-pretty text-ink-2">{t('xmas.xmas.text')}</p>
              <Count s={d.xmas.summary} />
            </div>
            <Grid list={d.xmas} empty={t('xmas.empty.xmas')} />
          </section>

          {/* the questions people ask about advent calendars; the price from the day's numbers */}
          <section aria-labelledby="xmas-faq" className="mx-auto max-w-7xl px-4 pt-14 sm:px-6">
            <div className="border-t border-line pt-8">
              <h2 id="xmas-faq" className="text-xl font-extrabold tracking-tight sm:text-2xl">
                {t('xmas.faq.title')}
              </h2>
              <dl className="mt-4 grid gap-x-10 gap-y-6 md:grid-cols-3">
                {a?.total && a.min_price != null && a.cheapest ? (
                  <div>
                    <dt className="font-bold">{t('xmas.faq.price.q')}</dt>
                    <dd className="mt-1 text-pretty text-[15px] leading-relaxed text-ink-2">
                      {a.total > 1 && a.max_price !== a.min_price && <>{t('xmas.faq.price.range', { min: money(a.min_price), max: money(a.max_price) })} </>}
                      {t('xmas.faq.price.cheapest')}{' '}
                      <Link to={`/set/${a.cheapest.set_num}`} className="font-semibold text-ink underline decoration-line underline-offset-4 hover:decoration-ink">
                        {a.cheapest.name} ({a.cheapest.set_num})
                      </Link>{' '}
                      {t('xmas.faq.price.at', { price: money(a.cheapest.price), shop: shopName(a.cheapest.shop ?? '') })}
                    </dd>
                  </div>
                ) : null}
                <div>
                  <dt className="font-bold">{t('xmas.faq.open.q')}</dt>
                  <dd className="mt-1 text-pretty text-[15px] leading-relaxed text-ink-2">{t('xmas.faq.open.a')}</dd>
                </div>
                <div>
                  <dt className="font-bold">{t('xmas.faq.inside.q')}</dt>
                  <dd className="mt-1 text-pretty text-[15px] leading-relaxed text-ink-2">{t('xmas.faq.inside.a')}</dd>
                </div>
              </dl>
            </div>
          </section>
        </>
      )}
    </div>
  );
}
