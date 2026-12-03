import { useInfiniteQuery, useQuery } from '@tanstack/react-query';
import { useMemo, useState, type ReactNode } from 'react';
import { useLocation, useNavigate, useParams, useSearchParams, Link } from 'react-router';
import { Filters, activeFilterCount, readFilters, writeFilters, type FilterState } from '../components/Filters';
import { FilterIcon, XIcon } from '../components/icons';
import { ProductImage, SetCard, UsedOnlyCard } from '../components/SetCard';
import { Button, CardSkeleton, EmptyState, ErrorState, Spinner, buttonClasses, cx } from '../components/ui';
import { t, tn, type TKey } from '../i18n';
import { api, type ListSummary, type SearchResponse, type Theme } from '../lib/api';
import { displayCurrency, money, moneyNum, shopName } from '../lib/format';
import { landingFor } from '../lib/landings';
import { usePageTitle } from '../lib/title';

const SORTS = ['relevance', 'deal', 'discount', 'price_asc', 'price_desc', 'newest', 'name'];
const PAGE = 24;

export default function SearchPage() {
  // /tema/:slug is a theme's own page, /pokloni/… and /uzrast/… a price limit's or an age's: the same list
  // with those filters picked by the address
  const { slug } = useParams();
  const landing = landingFor(useLocation().pathname);
  const preset = useMemo(() => (slug ? { theme: slug } : (landing?.params ?? null)), [slug, landing]);
  const navigate = useNavigate();
  const [params, setParams] = useSearchParams();
  const f = useMemo(() => {
    const p = new URLSearchParams(params);
    // the address decides (a stray ?theme= on a theme's page would list another one)
    for (const [k, v] of Object.entries(preset ?? {})) p.set(k, v);
    return readFilters(p);
  }, [params, preset]);
  const [sheet, setSheet] = useState(false);

  const q = useInfiniteQuery({
    queryKey: ['sets', writeFilters(f).toString(), !!preset],
    initialPageParam: 1,
    queryFn: ({ pageParam }) => {
      const p = writeFilters(f);
      p.set('page', String(pageParam));
      p.set('size', String(PAGE));
      if (!f.stock) p.set('stock', '0');
      if (preset && pageParam === 1) p.set('summary', '1');
      return api<SearchResponse>(`/api/sets?${p}`);
    },
    getNextPageParam: (last) => (last.page * last.size < last.total ? last.page + 1 : undefined),
    placeholderData: (prev) => prev,
  });

  const themes = useQuery({ queryKey: ['themes'], queryFn: () => api<Theme[]>('/api/themes'), staleTime: 600_000 });
  const onlyTheme = f.themes.length === 1 && !f.q ? themes.data?.find((x) => x.slug === f.themes[0])?.name : undefined;
  usePageTitle(f.q ? t('title.search', { q: f.q }) : landing ? t(landing.heading) : onlyTheme ? t('title.theme', { name: onlyTheme }) : t('title.all'));

  const first = q.data?.pages[0];
  const items = q.data?.pages.flatMap((p) => p.items) ?? [];
  const total = first?.total ?? 0;
  const usedOnly = first?.used_only ?? [];
  const sort = f.sort || first?.sort || (f.q ? 'relevance' : 'deal');
  const update = (next: FilterState) => {
    const p = writeFilters(next);
    // on a theme's, gift or age page: stay there while its filters stay as they are, otherwise go to the full search
    if (preset && Object.entries(preset).every(([k, v]) => p.get(k) === v)) {
      for (const k of Object.keys(preset)) p.delete(k);
      setParams(p, { replace: false });
    } else if (preset) navigate(`/pretraga?${p}`);
    else setParams(p, { replace: false });
  };
  const themeName = slug ? themes.data?.find((x) => x.slug === slug)?.name : undefined;
  const nActive = activeFilterCount(f);

  return (
    <div className="mx-auto max-w-7xl px-4 py-6 sm:px-6 sm:py-8">
      <div className="mb-6 flex flex-wrap items-end justify-between gap-3">
        <div>
          <h1 className="text-2xl font-extrabold tracking-tight sm:text-3xl">
            {f.q ? <>„{f.q}”</> : landing ? t(landing.heading) : themeName ? t('theme.heading', { name: themeName }) : t('nav.search')}
          </h1>
          {preset && first?.summary && (
            <p className="mt-2 max-w-3xl text-pretty text-[15px] leading-relaxed text-ink-2">
              {landing && <>{t(landing.intro)} </>}
              {first.about && <>{first.about.intro} </>}
              {/* on a theme's page the cheapest set and the sales are in its questions below */}
              <SummaryText s={first.summary} short={!!slug} />
            </p>
          )}
          {/* the count is in the sentences above on theme, gift and age pages */}
          <p className="mt-1 flex items-center gap-2 text-ink-2">
            {!(preset && first?.summary) && !(first?.exact && !total) && (first ? tn('results.count', total) : t('common.loading'))}
            {q.isFetching && !q.isFetchingNextPage && <Spinner className="h-4 w-4" />}
          </p>
        </div>
        <div className="flex items-center gap-2">
          <Button variant="outline" className="lg:hidden" onClick={() => setSheet(true)}>
            <FilterIcon size={18} /> {t('filters.title')}
            {nActive > 0 && <span className="grid h-5 min-w-5 place-items-center rounded-full bg-ink px-1 text-xs text-bg">{nActive}</span>}
          </Button>
          <label className="flex items-center gap-2 text-sm text-ink-2">
            <span className="hidden sm:inline">{t('sort.label')}</span>
            <select
              value={sort}
              onChange={(e) => update({ ...f, sort: e.target.value })}
              className="h-11 rounded-xl border border-line bg-surface px-3 text-[15px] font-semibold text-ink outline-none focus:border-ink cursor-pointer"
            >
              {SORTS.filter((s) => s !== 'relevance' || f.q).map((s) => (
                <option key={s} value={s}>
                  {t(`sort.${s}` as TKey)}
                </option>
              ))}
            </select>
          </label>
        </div>
      </div>

      <ActiveChips f={f} onChange={update} />

      <div className="grid gap-8 lg:grid-cols-[260px_1fr]">
        <aside className="hidden lg:block">
          <div className="sticky top-24 max-h-[calc(100vh-7rem)] overflow-y-auto pr-2">
            <Filters value={f} onChange={update} facets={first?.facets} />
          </div>
        </aside>

        <div className={cx('transition-opacity', q.isFetching && !q.isFetchingNextPage && q.data && 'opacity-60')}>
          {q.isError ? (
            <ErrorState onRetry={() => q.refetch()} />
          ) : q.isLoading ? (
            <div className="grid grid-cols-2 gap-3 sm:gap-4 md:grid-cols-3 xl:grid-cols-4">
              {Array.from({ length: 8 }).map((_, i) => (
                <CardSkeleton key={i} />
              ))}
            </div>
          ) : items.length === 0 && !usedOnly.length && first?.exact ? (
            <ExactSet s={first.exact} />
          ) : items.length === 0 && !usedOnly.length ? (
            <EmptyState
              title={t('results.empty.title')}
              text={t('results.empty.text')}
              action={
                nActive > 0 && (
                  <Button variant="outline" onClick={() => update({ ...readFilters(new URLSearchParams()), q: f.q })}>
                    {t('filters.clear')}
                  </Button>
                )
              }
            />
          ) : (
            <>
              {items.length === 0 && !usedOnly.length && <p className="mb-4 font-semibold text-ink-2">{t('results.empty.title')}</p>}
              {first?.exact && <ExactSet s={first.exact} className="mb-6" />}
              <div className="grid grid-cols-2 gap-3 sm:gap-4 md:grid-cols-3 xl:grid-cols-4">
                {items.map((s) => (
                  <SetCard key={s.set_num} s={s} />
                ))}
              </div>
              {usedOnly.length > 0 && (
                <section className="mt-10">
                  <h2 className="text-lg font-extrabold">{t('used.only.title')}</h2>
                  <p className="mb-4 mt-1 text-sm text-ink-2">{t('used.only.text')}</p>
                  <div className="grid grid-cols-2 gap-3 sm:gap-4 md:grid-cols-3 xl:grid-cols-4">
                    {usedOnly.map((s) => (
                      <UsedOnlyCard key={s.set_num} s={s} />
                    ))}
                  </div>
                </section>
              )}
              {q.hasNextPage && (
                <div className="mt-8 flex justify-center">
                  <Button variant="outline" size="lg" onClick={() => q.fetchNextPage()} disabled={q.isFetchingNextPage}>
                    {q.isFetchingNextPage ? <Spinner /> : t('results.more')}
                  </Button>
                </div>
              )}
            </>
          )}
          {slug && themeName && first?.summary && <ThemeFaq name={themeName} s={first.summary} about={first.about} />}
        </div>
      </div>

      {/* mobile filter sheet */}
      {sheet && (
        <div className="fixed inset-0 z-50 flex flex-col bg-bg lg:hidden" role="dialog" aria-modal="true" aria-label={t('filters.title')}>
          <div className="flex h-16 items-center justify-between border-b border-line px-4">
            <span className="text-lg font-extrabold">{t('filters.title')}</span>
            <button onClick={() => setSheet(false)} className="rounded-xl p-2 hover:bg-surface-2 cursor-pointer" aria-label={t('common.close')}>
              <XIcon />
            </button>
          </div>
          <div className="flex-1 overflow-y-auto px-4 py-5">
            <Filters value={f} onChange={update} facets={first?.facets} />
          </div>
          <div className="flex gap-2 border-t border-line p-4">
            {nActive > 0 && (
              <Button variant="outline" onClick={() => update({ ...readFilters(new URLSearchParams()), q: f.q })}>
                {t('filters.clear')}
              </Button>
            )}
            <Button className="flex-1" onClick={() => setSheet(false)}>
              {t('filters.show', { n: tn('results.count', total) })}
            </Button>
          </div>
        </div>
      )}
    </div>
  );
}

function ActiveChips({ f, onChange }: { f: FilterState; onChange: (f: FilterState) => void }) {
  const themes = useQuery({ queryKey: ['themes'], queryFn: () => api<Theme[]>('/api/themes'), staleTime: 600_000 });
  const themeName = (slug: string) => themes.data?.find((x) => x.slug === slug)?.name ?? slug;
  const chips: { label: string; clear: () => void }[] = [];
  f.themes.forEach((th) => chips.push({ label: themeName(th), clear: () => onChange({ ...f, themes: f.themes.filter((x) => x !== th) }) }));
  f.shops.forEach((s) => chips.push({ label: shopName(s), clear: () => onChange({ ...f, shops: f.shops.filter((x) => x !== s) }) }));
  if (f.min !== undefined || f.max !== undefined)
    chips.push({
      label: `${moneyNum(f.min ?? 0)} – ${f.max !== undefined ? moneyNum(f.max) : '∞'} ${displayCurrency() === 'EUR' ? '€' : 'RSD'}`,
      clear: () => onChange({ ...f, min: undefined, max: undefined }),
    });
  f.ages.forEach((a) => chips.push({ label: `${t(`filters.age.${a}` as TKey)}`, clear: () => onChange({ ...f, ages: f.ages.filter((x) => x !== a) }) }));
  if (f.sale) chips.push({ label: t('filters.sale'), clear: () => onChange({ ...f, sale: false }) });
  if (!f.stock) chips.push({ label: `+ ${t('card.outOfStock').toLowerCase()}`, clear: () => onChange({ ...f, stock: true }) });
  if (!chips.length) return null;
  return (
    <div className="mb-5 flex flex-wrap gap-2 lg:hidden">
      {chips.map((c) => (
        <button
          key={c.label}
          onClick={c.clear}
          className="inline-flex h-8 items-center gap-1.5 rounded-full bg-ink px-3 text-[13px] font-semibold text-bg cursor-pointer"
        >
          {c.label} <XIcon size={14} />
        </button>
      ))}
    </div>
  );
}

/** The list in sentences: how many sets, from what to what price, the cheapest one, how many on sale */
function SummaryText({ s, short }: { s: ListSummary; short?: boolean }) {
  if (!s.total || s.min_price == null) return <>{t('summary.none')}</>;
  return (
    <>
      {s.total === 1 ? t('summary.single', { min: money(s.min_price) }) : tn('summary.stock', s.total, { min: money(s.min_price), max: money(s.max_price) })}
      {!short && s.cheapest && s.total > 1 && (
        <>
          {' '}
          {t('summary.cheapest')}{' '}
          <Link to={`/set/${s.cheapest.set_num}`} className="font-semibold text-ink underline decoration-line underline-offset-4 hover:decoration-ink">
            {s.cheapest.name} ({s.cheapest.set_num})
          </Link>{' '}
          {t('summary.cheapestFor', { price: money(s.cheapest.price) })}
        </>
      )}
      {!short && s.on_sale > 0 && <> {s.on_sale === 1 ? t('summary.sale.single') : tn('summary.sale', s.on_sale)}</>}
    </>
  );
}

/**
 * A theme's questions: the ones whose answer doesn't change (from the server, seo/themeCopy.ts), then where
 * it is cheapest and what the sets cost, from the day's numbers (the server writes the same for search
 * engines, themeFaq in seo/pages.ts).
 */
function ThemeFaq({ name, s, about }: { name: string; s: ListSummary; about?: SearchResponse['about'] }) {
  const live: { q: string; a: ReactNode }[] = [];
  if (s.total && s.cheapest) {
    live.push({
      q: t('themeFaq.cheapest.q', { name }),
      a: (
        <>
          {t('themeFaq.cheapest.a1', { name })}{' '}
          <Link to={`/set/${s.cheapest.set_num}`} className="font-semibold text-ink underline decoration-line underline-offset-4 hover:decoration-ink">
            {s.cheapest.name} ({s.cheapest.set_num})
          </Link>{' '}
          {t('themeFaq.cheapest.a2', { price: money(s.cheapest.price), shop: shopName(s.cheapest.shop ?? '') })}
        </>
      ),
    });
  }
  if (s.total > 1 && s.min_price != null && s.max_price != null && s.min_price !== s.max_price) {
    live.push({
      q: t('themeFaq.price.q', { name }),
      a: (
        <>
          {t('themeFaq.price.range', { min: money(s.min_price), max: money(s.max_price) })}
          {s.median_price != null && <> {t('themeFaq.price.median', { median: money(s.median_price) })}</>}
          {s.on_sale > 0 && <> {s.on_sale === 1 ? t('themeFaq.price.saleOne') : tn('summary.sale', s.on_sale)}</>}
        </>
      ),
    });
  }
  const all = [...(about?.faq ?? []), ...live];
  if (!all.length) return null;
  return (
    <section className="mt-12 border-t border-line pt-8" aria-labelledby="theme-faq">
      <h2 id="theme-faq" className="text-xl font-extrabold tracking-tight sm:text-2xl">
        {t('themeFaq.title', { name })}
      </h2>
      <dl className="mt-4 grid gap-x-10 gap-y-6 md:grid-cols-2">
        {all.map((x) => (
          <div key={x.q}>
            <dt className="font-bold">{x.q}</dt>
            <dd className="mt-1 text-pretty text-[15px] leading-relaxed text-ink-2">{x.a}</dd>
          </div>
        ))}
      </dl>
    </section>
  );
}

/** The set someone searched for by number, when no shop has it in stock: straight to its page */
function ExactSet({ s, className }: { s: NonNullable<SearchResponse['exact']>; className?: string }) {
  return (
    <Link
      to={`/set/${s.set_num}`}
      className={cx('flex items-center gap-4 rounded-2xl border border-line bg-surface p-3 transition hover:border-ink sm:gap-5 sm:p-4', className)}
    >
      <ProductImage src={s.image_url} alt={s.name} className="aspect-square w-20 shrink-0 overflow-hidden rounded-xl sm:w-28" />
      <div className="min-w-0 flex-1">
        <p className="text-sm text-ink-3">
          {[t('set.number', { num: s.set_num }), s.theme_name, s.year].filter(Boolean).join(' · ')}
        </p>
        <p className="mt-0.5 text-lg font-extrabold leading-snug">{s.name}</p>
        <p className="mt-1 text-sm text-ink-2">{s.has_offers ? t('results.exact.oos') : t('results.exact.nowhere')}</p>
      </div>
      <span className={buttonClasses('outline', 'md', 'hidden shrink-0 sm:inline-flex')}>{t('results.exact.open')}</span>
    </Link>
  );
}
