import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import { t } from '../i18n';
import { api } from '../lib/api';
import { SITE_URL } from '../lib/site';
import { ShareButton } from './ShareButton';
import { Button } from './ui';

interface WishlistState {
  shared: boolean;
  token: string | null;
  showName: boolean;
}

/** "Podeli listu želja": turns the watchlist into a page anyone with the link can see (/zelje/<code>). */
export function WishlistShare() {
  const qc = useQueryClient();
  const q = useQuery({ queryKey: ['wishlist'], queryFn: () => api<WishlistState>('/api/me/wishlist') });
  const m = useMutation({
    mutationFn: (body: { shared?: boolean; renew?: boolean; showName?: boolean }) => api<WishlistState>('/api/me/wishlist', { method: 'PUT', json: body }),
    onSuccess: (data) => qc.setQueryData(['wishlist'], data),
  });
  if (!q.data) return null;
  const w = q.data;
  const path = `/zelje/${w.token}`;
  return (
    <section className="mb-6 rounded-2xl border border-line bg-surface p-4 sm:p-5" aria-labelledby="wish-share-title">
      <h2 id="wish-share-title" className="text-lg font-extrabold tracking-tight">
        {t('wish.share.title')}
      </h2>
      {!w.shared ? (
        <div className="mt-2 flex flex-col gap-3 sm:flex-row sm:items-center sm:justify-between">
          <p className="max-w-2xl text-pretty text-ink-2">{t('wish.share.text')}</p>
          <Button onClick={() => m.mutate({ shared: true })} disabled={m.isPending} className="shrink-0">
            {m.isPending ? t('wish.share.working') : t('wish.share.on')}
          </Button>
        </div>
      ) : (
        <div className="mt-3 space-y-3">
          <div className="flex flex-col gap-2 sm:flex-row">
            <input
              readOnly
              value={`${SITE_URL}${path}`}
              aria-label={t('wish.share.linkLabel')}
              onFocus={(e) => e.currentTarget.select()}
              className="min-w-0 flex-1 rounded-xl border border-line bg-bg px-3 py-2.5 text-sm text-ink-2"
            />
            <ShareButton path={path} title={t('wish.share.messageTitle')} text={t('wish.share.message')} label={t('wish.share.send')} className="shrink-0" />
          </div>
          <label className="flex items-center gap-2 text-sm font-semibold">
            <input type="checkbox" checked={w.showName} onChange={(e) => m.mutate({ showName: e.target.checked })} className="size-4 accent-ink" />
            {t('wish.share.name')}
          </label>
          <p className="max-w-3xl text-pretty text-sm text-ink-3">{t('wish.share.hint')}</p>
          <div className="flex flex-wrap gap-x-5 gap-y-1 text-sm font-bold">
            <button
              type="button"
              className="text-accent hover:underline"
              onClick={() => {
                if (window.confirm(t('wish.share.renewConfirm'))) m.mutate({ renew: true });
              }}
            >
              {t('wish.share.renew')}
            </button>
            <button type="button" className="text-deal hover:underline" onClick={() => m.mutate({ shared: false })}>
              {t('wish.share.off')}
            </button>
          </div>
        </div>
      )}
      {m.isError && <p className="mt-2 text-sm font-semibold text-deal">{t('wish.share.error')}</p>}
    </section>
  );
}
