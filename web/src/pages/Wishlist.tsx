import { useQuery } from '@tanstack/react-query';
import { useEffect } from 'react';
import { Link, useParams } from 'react-router';
import { SetCard } from '../components/SetCard';
import { CardSkeleton, buttonClasses } from '../components/ui';
import { t } from '../i18n';
import { api, type SetSummary } from '../lib/api';
import { useAuth } from '../lib/auth';
import { usePageTitle } from '../lib/title';
import { NotFoundPage } from './Other';

/** The shared watchlist (Lista želja): public, no sign-in, never indexed. */
export default function WishlistPage() {
  const { kod = '' } = useParams();
  const { user } = useAuth();
  const q = useQuery({
    queryKey: ['wishlist', 'public', kod],
    queryFn: () => api<{ owner: string | null; items: SetSummary[] }>(`/api/wishlist/${encodeURIComponent(kod)}`),
    retry: false,
  });
  const owner = q.data?.owner ?? null;
  usePageTitle(owner ? t('wish.titleOf', { name: owner }) : t('title.wishlist'));
  useEffect(() => {
    const meta = document.createElement('meta');
    meta.name = 'robots';
    meta.content = 'noindex, nofollow';
    document.head.appendChild(meta);
    return () => {
      meta.remove();
    };
  }, []);

  if (q.isError) return <NotFoundPage title={t('wish.gone.title')} text={t('wish.gone.text')} />;
  return (
    <div className="mx-auto max-w-7xl px-4 py-8 sm:px-6 sm:py-10">
      <div className="mb-8">
        <h1 className="text-3xl font-extrabold tracking-tight sm:text-4xl">{owner ? t('wish.titleOf', { name: owner }) : t('wish.title')}</h1>
        <p className="mt-2 max-w-2xl text-pretty text-ink-2">{t('wish.subtitle')}</p>
      </div>
      {q.isLoading ? (
        <div className="grid grid-cols-2 gap-3 sm:gap-4 md:grid-cols-3 lg:grid-cols-4">
          {Array.from({ length: 8 }, (_, i) => (
            <CardSkeleton key={i} />
          ))}
        </div>
      ) : q.data?.items.length ? (
        <div className="grid grid-cols-2 gap-3 sm:gap-4 md:grid-cols-3 lg:grid-cols-4">
          {q.data.items.map((s) => (
            <SetCard key={s.set_num} s={s} />
          ))}
        </div>
      ) : (
        <div className="rounded-2xl border border-line bg-surface p-8 text-center">
          <h2 className="text-xl font-extrabold">{t('wish.empty.title')}</h2>
          <p className="mt-1 text-ink-2">{t('wish.empty.text')}</p>
        </div>
      )}
      {!user && (
        <div className="mt-10 flex flex-col gap-4 rounded-3xl border border-line bg-surface p-5 sm:flex-row sm:items-center sm:justify-between sm:p-6">
          <div className="max-w-2xl">
            <h2 className="text-xl font-extrabold tracking-tight">{t('wish.cta.title')}</h2>
            <p className="mt-1 text-pretty text-ink-2">{t('wish.cta.text')}</p>
          </div>
          <Link to="/prijava" className={buttonClasses('primary', 'lg', 'shrink-0')}>
            {t('wish.cta.button')}
          </Link>
        </div>
      )}
    </div>
  );
}
