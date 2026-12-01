import { t } from '../../i18n';
import { isApp } from '../../lib/platform';
import { APP_STORE_URL, PLAY_URL } from '../../lib/site';
import { AppleIcon, GooglePlayIcon } from '../icons';

function StoreButton({ href, Icon, name, label }: { href: string; Icon: typeof AppleIcon; name: string; label: string }) {
  return (
    <a
      href={href}
      target="_blank"
      rel="noopener"
      aria-label={`${label} ${name}`}
      className="inline-flex h-14 min-w-[10.5rem] items-center gap-3 rounded-xl bg-ink px-4 text-bg ring-1 ring-bg/20 transition hover:opacity-90 focus-visible:outline-2 focus-visible:outline-offset-2"
    >
      <Icon size={28} />
      <span className="flex flex-col leading-tight">
        <span className="text-[11px] font-semibold text-bg/70">{label}</span>
        <span className="text-lg font-extrabold tracking-tight">{name}</span>
      </span>
    </a>
  );
}

/** Home page, under the hero: the Android and iPhone apps, one tap to the store (not shown inside the apps). */
export function AppBanner() {
  if (isApp) return null;
  return (
    <section className="mx-auto max-w-7xl px-4 pt-8 sm:px-6 sm:pt-10" aria-labelledby="app-banner-title">
      <div className="flex flex-col gap-5 rounded-3xl border border-line bg-surface p-5 sm:flex-row sm:items-center sm:justify-between sm:gap-8 sm:p-6">
        <div className="min-w-0 sm:max-w-2xl">
          <h2 id="app-banner-title" className="text-xl font-extrabold tracking-tight sm:text-2xl">
            {t('appBanner.title')}
          </h2>
          <p className="mt-1.5 text-pretty text-ink-2">{t('appBanner.text')}</p>
        </div>
        <div className="flex shrink-0 flex-wrap gap-3" role="group" aria-label={t('appBanner.label')}>
          {APP_STORE_URL && <StoreButton href={APP_STORE_URL} Icon={AppleIcon} name={t('appBanner.storeName')} label={t('appBanner.getOn')} />}
          <StoreButton href={PLAY_URL} Icon={GooglePlayIcon} name={t('appBanner.playName')} label={t('appBanner.getOn')} />
        </div>
      </div>
    </section>
  );
}
