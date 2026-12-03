import { useQuery } from '@tanstack/react-query';
import { isApp } from '../lib/platform';
import { InAppNotice } from './InAppNotice';
import { useEffect, useRef, useState, type ReactNode } from 'react';
import { Link, NavLink, useLocation } from 'react-router';
import { useAdsStatus } from '../ads/store';
import { t } from '../i18n';
import { api, type Stats } from '../lib/api';
import { useAuth } from '../lib/auth';
import { showBlackFriday } from '../lib/blackFriday';
import { showChristmas } from '../lib/christmas';
import { ago, displayCurrency, rateText } from '../lib/format';
import { LANDINGS } from '../lib/landings';
import { CONTACT_EMAIL, CREDITS, APP_STORE_URL, INSTAGRAM_URL, PLAY_URL } from '../lib/site';
import { ClockIcon, AppleIcon, GooglePlayIcon, HeartIcon, InstagramIcon } from './icons';
import { ErrorBoundary } from './ErrorBoundary';
import { Logo } from './Logo';
import { ScanButton } from './ScanButton';
import { SearchBox } from './SearchBox';
import { buttonClasses, cx } from './ui';

function UserMenu() {
  const { user, logout, registrationOpen, listings } = useAuth();
  const [open, setOpen] = useState(false);
  const ref = useRef<HTMLDivElement>(null);
  useEffect(() => {
    const close = (e: MouseEvent) => ref.current && !ref.current.contains(e.target as Node) && setOpen(false);
    document.addEventListener('mousedown', close);
    return () => document.removeEventListener('mousedown', close);
  }, []);
  if (!user) {
    return (
      // narrow phones (360 px) get tighter spacing; the smallest (320 px) keep only "Registracija",
      // whose page links to sign-in
      <div className="flex items-center gap-1.5 max-[399px]:gap-1">
        <Link to="/prijava" className="rounded-xl px-3 py-2 text-sm font-bold whitespace-nowrap hover:bg-surface-2 max-[399px]:px-2 max-[349px]:hidden">
          {t('nav.login')}
        </Link>
        {registrationOpen && (
          <Link to="/registracija" className={buttonClasses('primary', 'sm', 'whitespace-nowrap')}>
            {t('nav.register')}
          </Link>
        )}
      </div>
    );
  }
  const initial = (user.name || user.email).trim()[0]?.toUpperCase() ?? '?';
  return (
    <div className="relative" ref={ref}>
      <button
        onClick={() => setOpen((o) => !o)}
        className="grid h-10 w-10 place-items-center rounded-full bg-ink text-sm font-extrabold text-bg cursor-pointer"
        aria-label={t('nav.account')}
        aria-expanded={open}
      >
        {initial}
      </button>
      {open && (
        <div className="absolute right-0 top-12 z-50 w-60 overflow-hidden rounded-2xl border border-line bg-surface p-1.5 shadow-lift">
          <div className="px-3 py-2">
            <div className="truncate text-sm font-bold">{user.name || user.email}</div>
            {user.name && <div className="truncate text-xs text-ink-3">{user.email}</div>}
          </div>
          <div className="my-1 h-px bg-line" />
          {[
            ['/pracenje', t('nav.watchlist')],
            ...(listings ? [['/poruke', t('nav.messages')], ['/moji-oglasi', t('nav.myAds')]] : []),
            ['/nalog', t('nav.account')],
            ...(user.role === 'admin' ? [['/admin', t('nav.admin')]] : []),
          ].map(([to, label]) => (
            <Link key={to} to={to} onClick={() => setOpen(false)} className="block rounded-xl px-3 py-2 text-sm font-semibold hover:bg-surface-2">
              {label}
            </Link>
          ))}
          <button
            onClick={() => {
              setOpen(false);
              void logout();
            }}
            className="block w-full rounded-xl px-3 py-2 text-left text-sm font-semibold text-deal hover:bg-surface-2 cursor-pointer"
          >
            {t('nav.logout')}
          </button>
        </div>
      )}
    </div>
  );
}

function Header() {
  const { pathname } = useLocation();
  const { user, listings } = useAuth();
  const isHome = pathname === '/';
  const link = ({ isActive }: { isActive: boolean }) =>
    cx('rounded-xl px-3 py-2 text-sm font-bold transition', isActive ? 'bg-surface-2 text-ink' : 'text-ink-2 hover:text-ink');
  return (
    <header className="safe-top sticky top-0 z-40 border-b border-line/80 bg-bg/85 backdrop-blur-md">
      <div className="mx-auto flex h-16 max-w-7xl items-center gap-3 px-4 max-[399px]:gap-1.5 sm:gap-5 sm:px-6">
        <Link to="/" className="shrink-0" aria-label="Kockolov">
          <Logo compact />
        </Link>
        <nav className="hidden items-center gap-1 md:flex">
          <NavLink to="/ponude" className={link}>
            {t('nav.deals')}
          </NavLink>
          {showBlackFriday() && (
            <NavLink to="/crni-petak" className={link}>
              {t('nav.blackFriday')}
            </NavLink>
          )}
          {showChristmas() && (
            <NavLink to="/bozic" className={link}>
              {t('nav.christmas')}
            </NavLink>
          )}
          <NavLink to="/akcije" className={link}>
            {t('nav.promos')}
          </NavLink>
          <NavLink to="/pretraga" className={link}>
            {t('nav.search')}
          </NavLink>
          <NavLink to="/teme" className={link}>
            {t('nav.themes')}
          </NavLink>
          {listings && (
            <NavLink to="/oglasi" className={link}>
              {t('nav.ads')}
            </NavLink>
          )}
          <NavLink to="/blog" className={link}>
            {t('nav.blog')}
          </NavLink>
        </nav>
        <div className="flex-1">{!isHome && <SearchBox className="mx-auto hidden max-w-xl sm:block" />}</div>
        {user && (
          <NavLink to="/pracenje" className={({ isActive }) => cx(link({ isActive }), 'hidden items-center gap-1.5 sm:flex')}>
            <HeartIcon size={18} /> {t('nav.watchlist')}
          </NavLink>
        )}
        {user && listings && <MessagesLink />}
        <ScanButton className="hidden md:grid" />
        <UserMenu />
      </div>
      {/* mobile: nav + search */}
      <div className="border-t border-line/60 md:hidden">
        <div className="mx-auto flex max-w-7xl items-center">
          <nav className="scrollbar-none flex min-w-0 flex-1 gap-1 overflow-x-auto px-3 py-1.5 [&>a]:shrink-0 [&>a]:whitespace-nowrap">
            <NavLink to="/ponude" className={link}>
              {t('nav.deals')}
            </NavLink>
            {showBlackFriday() && (
              <NavLink to="/crni-petak" className={link}>
                {t('nav.blackFriday')}
              </NavLink>
            )}
            {showChristmas() && (
              <NavLink to="/bozic" className={link}>
                {t('nav.christmas')}
              </NavLink>
            )}
            <NavLink to="/akcije" className={link}>
              {t('nav.promos')}
            </NavLink>
            <NavLink to="/pretraga" className={link}>
              {t('nav.search')}
            </NavLink>
            <NavLink to="/teme" className={link}>
              {t('nav.themes')}
            </NavLink>
            {listings && (
              <NavLink to="/oglasi" className={link}>
                {t('nav.ads')}
              </NavLink>
            )}
            <NavLink to="/blog" className={link}>
              {t('nav.blog')}
            </NavLink>
            {user && (
              <NavLink to="/pracenje" className={link}>
                {t('nav.watchlist')}
              </NavLink>
            )}
          </nav>
          {/* the app: the box scanner, always at hand */}
          <ScanButton className="mr-2" />
        </div>
        {!isHome && (
          <div className="px-4 pb-3 sm:hidden">
            <SearchBox />
          </div>
        )}
      </div>
    </header>
  );
}

function Footer() {
  const { user, publicMode, fx } = useAuth();
  const stats = useQuery({
    queryKey: ['stats'],
    queryFn: () => api<Stats>('/api/stats'),
    enabled: !!user || publicMode,
    staleTime: 300_000,
  });
  return (
    <footer className="safe-bottom mt-20 border-t border-line">
      <div className="mx-auto flex max-w-7xl flex-col gap-6 px-4 py-10 sm:px-6 md:flex-row md:items-start md:justify-between">
        <div className="max-w-md">
          <Logo />
          <p className="mt-3 text-sm text-ink-2">{t('app.tagline')}</p>
          {stats.data?.last_update && (
            <p className="mt-2 flex items-center gap-1.5 text-sm text-ink-3">
              <ClockIcon size={14} />
              {t('footer.updated', { when: ago(stats.data.last_update) })}
            </p>
          )}
        </div>
        <div className="max-w-xl">
          <nav aria-label={t('footer.privacy')} className="flex flex-wrap gap-x-5 gap-y-2 text-sm font-semibold">
            <Link to="/blog" className="text-ink-2 hover:text-ink hover:underline">
              {t('footer.blog')}
            </Link>
            <Link to="/privatnost" className="text-ink-2 hover:text-ink hover:underline">
              {t('footer.privacy')}
            </Link>
            <Link to="/uslovi" className="text-ink-2 hover:text-ink hover:underline">
              {t('footer.terms')}
            </Link>
            <a href={`mailto:${CONTACT_EMAIL}`} className="text-ink-2 hover:text-ink hover:underline">
              {t('footer.contact')}: {CONTACT_EMAIL}
            </a>
            <a href={INSTAGRAM_URL} target="_blank" rel="noopener" className="inline-flex items-center gap-1.5 text-ink-2 hover:text-ink hover:underline">
              <InstagramIcon size={16} /> {t('footer.instagram')}
            </a>
            <a href={PLAY_URL} target="_blank" rel="noopener" className="inline-flex items-center gap-1.5 text-ink-2 hover:text-ink hover:underline">
              <GooglePlayIcon size={18} className="text-brand" /> {t('footer.googlePlay')}
            </a>
            {APP_STORE_URL && (
              <a href={APP_STORE_URL} target="_blank" rel="noopener" className="inline-flex items-center gap-1.5 text-ink-2 hover:text-ink hover:underline">
                <AppleIcon size={18} className="text-brand" /> {t('footer.appStore')}
              </a>
            )}
          </nav>
          {/* gift and age pages: also how search engines find them */}
          <div className="mt-4 space-y-1.5 text-sm">
            {(['gift', 'age'] as const).map((g) => (
              <p key={g} className="flex flex-wrap items-baseline gap-x-3 gap-y-1">
                <span className="font-semibold text-ink-3">{t(g === 'gift' ? 'landing.footer.gift' : 'landing.footer.age')}</span>
                {LANDINGS.filter((l) => l.group === g).map((l) => (
                  <Link key={l.path} to={l.path} className="text-ink-2 hover:text-ink hover:underline">
                    {t(l.short)}
                  </Link>
                ))}
              </p>
            ))}
          </div>
          <p className="mt-4 text-xs leading-relaxed text-ink-3">{t('footer.disclaimer')}</p>
          {displayCurrency() === 'EUR' && <p className="mt-2 text-xs leading-relaxed text-ink-3">{t('fx.note', { rate: rateText(fx?.eur.rate) })}</p>}
        </div>
      </div>
      <div className="border-t border-line">
        <div className="mx-auto flex max-w-7xl flex-wrap items-center gap-x-6 gap-y-1 px-4 py-4 text-xs text-ink-3 sm:px-6">
          <p className="font-semibold text-ink-2">{t('footer.copyright', { years: copyrightYears() })}</p>
          <p>
            {t('footer.madeBy')} <a href={CREDITS.authorUrl} target="_blank" rel="noopener" className="font-semibold text-ink-2 hover:text-ink hover:underline">{CREDITS.author}</a>
          </p>
          <p>
            {t('footer.poweredBy')}{' '}
            <a href={CREDITS.studioUrl} target="_blank" rel="noopener" className="font-semibold text-ink-2 hover:text-ink hover:underline">
              {CREDITS.studio}
            </a>
          </p>
        </div>
      </div>
    </footer>
  );
}

const LAUNCH_YEAR = 2026;
/** "2026", from next year "2026–2027": the year Kockolov started, through this one */
function copyrightYears(): string {
  const now = new Date().getFullYear();
  return now > LAUNCH_YEAR ? `${LAUNCH_YEAR}–${now}` : String(LAUNCH_YEAR);
}

export function Layout({ children }: { children: ReactNode }) {
  const { pathname } = useLocation();
  // Braces matter: newer Chrome returns a Promise from scrollTo, and an effect may only return a cleanup function
  useEffect(() => {
    window.scrollTo(0, 0);
  }, [pathname]);
  return (
    <div className="flex min-h-screen flex-col">
      {isApp && <InAppNotice />}
      <Header />
      <main className="flex-1">
        <ErrorBoundary resetKey={pathname}>{children}</ErrorBoundary>
      </main>
      <Footer />
    </div>
  );
}

/** Envelope with the number of unread messages (classifieds prototype) */
function MessagesLink() {
  const unread = useAdsStatus().unread;
  return (
    <NavLink to="/poruke" aria-label={t('nav.messages')} className="relative grid h-10 w-10 place-items-center rounded-xl text-ink-2 hover:bg-surface-2 hover:text-ink">
      <svg viewBox="0 0 24 24" width="20" height="20" fill="none" stroke="currentColor" strokeWidth="1.8" strokeLinecap="round" strokeLinejoin="round" aria-hidden>
        <rect x="3" y="5" width="18" height="14" rx="3" />
        <path d="m4 7 8 6 8-6" />
      </svg>
      {unread > 0 && <span className="absolute -right-0.5 -top-0.5 grid h-4.5 min-w-4.5 place-items-center rounded-full bg-deal px-1 text-[10px] font-extrabold leading-none text-white">{unread}</span>}
    </NavLink>
  );
}
