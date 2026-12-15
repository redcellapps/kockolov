import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import { useState, type FormEvent } from 'react';
import { AdminNav } from '../components/admin/AdminNav';
import { Announcements } from '../components/admin/Announcements';
import { Barcodes } from '../components/admin/Barcodes';
import { Instagram } from '../components/admin/Instagram';
import { OfferReview } from '../components/admin/OfferReview';
import { Button, ShopDot, Spinner, cx } from '../components/ui';
import { useAuth } from '../lib/auth';
import { t } from '../i18n';
import { api } from '../lib/api';
import { ago, num, shopName } from '../lib/format';
import { usePageTitle } from '../lib/title';

interface Overview {
  runs: {
    id: number;
    shop_id: string;
    started_at: string;
    finished_at: string | null;
    status: string;
    pages: number;
    items: number;
    matched: number;
    new_items: number;
    price_changes: number;
    deactivated: number;
    error: string | null;
  }[];
  shops: {
    id: string;
    name: string;
    enabled: boolean;
    active_offers: number;
    unmatched: number;
    merch: number;
    hidden: number;
    name_matched: number;
  }[];
  users: number;
  crawlRunning: boolean;
  disk: { totalBytes: number; freeBytes: number; usedPct: number } | null;
}
const countryNames = new Intl.DisplayNames(['sr-Latn'], { type: 'region' });

/** Small flag (an image: Windows draws emoji flags as plain letters); empty until the account has signed in once */
function CountryFlag({ code }: { code?: string | null }) {
  if (!code) return <span className="inline-block h-3.5 w-5 shrink-0" aria-hidden />;
  let name = code;
  try {
    name = countryNames.of(code) ?? code;
  } catch {
    /* keep the code */
  }
  return <img src={`/flags/${code.toLowerCase()}.svg`} alt={code} title={name} loading="lazy" className="h-3.5 w-5 shrink-0 rounded-[2px] object-cover ring-1 ring-black/10" />;
}

interface AdminUser {
  id: number;
  email: string;
  name: string;
  role: string;
  digest_enabled: boolean;
  last_login_at: string | null;
  country?: string | null;
  accepted_at: string | null;
  invited_at: string | null;
  self_signup?: boolean;
  suspended_at?: string | null;
}

interface LinkResult {
  email: string;
  kind: 'invite' | 'reset' | 'verify';
  emailSent: boolean;
  link?: string;
  error?: string;
}

const STATUS: Record<string, string> = {
  ok: 'bg-save-soft text-save',
  failed: 'bg-deal-soft text-deal',
  suspicious: 'bg-brand/30 text-ink',
  running: 'bg-surface-2 text-ink-2',
};

function Box({ title, action, children }: { title: string; action?: React.ReactNode; children: React.ReactNode }) {
  return (
    <section className="rounded-3xl border border-line bg-surface p-5 sm:p-6">
      <div className="mb-4 flex items-center justify-between gap-3">
        <h2 className="text-lg font-extrabold">{title}</h2>
        {action}
      </div>
      {children}
    </section>
  );
}

export default function AdminPage() {
  const qc = useQueryClient();
  usePageTitle(t('title.admin'));
  const ov = useQuery({ queryKey: ['admin', 'overview'], queryFn: () => api<Overview>('/api/admin/overview'), refetchInterval: 15_000 });
  const users = useQuery({ queryKey: ['admin', 'users'], queryFn: () => api<AdminUser[]>('/api/admin/users') });
  const crawl = useMutation({
    mutationFn: () => api('/api/admin/crawl', { method: 'POST', json: {} }),
    onSettled: () => qc.invalidateQueries({ queryKey: ['admin'] }),
  });
  const me = useAuth().user;
  const suspend = useMutation({
    mutationFn: (v: { id: number; suspended: boolean }) =>
      api(`/api/admin/users/${v.id}/suspension`, { method: 'PUT', json: { suspended: v.suspended } }),
    onSettled: () => qc.invalidateQueries({ queryKey: ['admin', 'users'] }),
  });
  const remove = useMutation({
    mutationFn: (id: number) => api(`/api/admin/users/${id}`, { method: 'DELETE' }),
    onSettled: () => qc.invalidateQueries({ queryKey: ['admin', 'users'] }),
  });
  const [newUser, setNewUser] = useState({ email: '', name: '', role: 'user' });
  const [linkResult, setLinkResult] = useState<LinkResult | null>(null);
  const addUser = useMutation({
    mutationFn: () => api<LinkResult>('/api/admin/users', { method: 'POST', json: newUser }),
    onSuccess: (r) => {
      setLinkResult(r);
      setNewUser({ email: '', name: '', role: 'user' });
      void qc.invalidateQueries({ queryKey: ['admin', 'users'] });
    },
  });
  const resend = useMutation({
    mutationFn: (id: number) => api<LinkResult>(`/api/admin/users/${id}/invite`, { method: 'POST', json: {} }),
    onSuccess: (r) => {
      setLinkResult(r);
      void qc.invalidateQueries({ queryKey: ['admin', 'users'] });
    },
  });

  return (
    <div className="mx-auto max-w-7xl space-y-5 px-4 py-8 sm:px-6 sm:py-10">
      {ov.data?.disk && ov.data.disk.usedPct >= 80 && (
        <div
          role="alert"
          className={cx(
            'rounded-2xl border px-4 py-3 text-sm font-semibold',
            ov.data.disk.usedPct >= 90 ? 'border-deal bg-deal-soft text-deal' : 'border-line bg-surface-2 text-ink',
          )}
        >
          {t('admin.disk.warn', { pct: ov.data.disk.usedPct, free: (ov.data.disk.freeBytes / 1024 ** 3).toFixed(1).replace('.', ',') })}
        </div>
      )}
      <div className="flex flex-wrap items-center justify-between gap-3">
        <div className="flex flex-wrap items-center gap-x-5 gap-y-3">
          <h1 className="text-3xl font-extrabold tracking-tight">{t('admin.title')}</h1>
          <AdminNav />
        </div>
        <Button onClick={() => crawl.mutate()} disabled={crawl.isPending || ov.data?.crawlRunning}>
          {ov.data?.crawlRunning ? (
            <>
              <Spinner className="h-4 w-4" /> {t('admin.crawl.running')}
            </>
          ) : (
            t('admin.crawl')
          )}
        </Button>
      </div>
      {crawl.isSuccess && <p className="text-sm font-semibold text-save">{t('admin.crawl.started')}</p>}
      {crawl.isError && <p className="text-sm font-semibold text-deal">{(crawl.error as Error).message}</p>}

      <div className="grid gap-4 md:grid-cols-3">
        {ov.data?.shops.map((s) => (
          <div key={s.id} className="rounded-2xl border border-line bg-surface p-5">
            <div className="flex items-center gap-2 font-extrabold">
              <ShopDot shop={s.id} /> {s.name}
            </div>
            <dl className="mt-3 grid grid-cols-3 gap-x-2 gap-y-3 text-sm">
              <div>
                <dt className="text-xs text-ink-3">{t('admin.shop.active')}</dt>
                <dd className="tabular font-bold">{num(s.active_offers)}</dd>
              </div>
              <div>
                <dt className="text-xs text-ink-3">{t('admin.shop.unmatched')}</dt>
                <dd className="tabular font-bold">{num(s.unmatched)}</dd>
              </div>
              <div>
                <dt className="text-xs text-ink-3">{t('admin.shop.merch')}</dt>
                <dd className="tabular font-bold">{num(s.merch)}</dd>
              </div>
              <div>
                <dt className="text-xs text-ink-3">{t('admin.shop.hidden')}</dt>
                <dd className="tabular font-bold">{num(s.hidden)}</dd>
              </div>
              <div>
                <dt className="text-xs text-ink-3">{t('admin.shop.byName')}</dt>
                <dd className="tabular font-bold">{num(s.name_matched)}</dd>
              </div>
            </dl>
          </div>
        ))}
      </div>

      <Box title={t('admin.runs')}>
        <div className="overflow-x-auto">
          <table className="w-full min-w-[720px] text-sm">
            <thead className="text-left text-xs uppercase tracking-wide text-ink-3">
              <tr>
                <th className="py-2">{t('admin.runs.shop')}</th>
                <th>{t('admin.runs.status')}</th>
                <th>{t('admin.runs.started')}</th>
                <th className="text-right">{t('admin.runs.pages')}</th>
                <th className="text-right">{t('admin.runs.items')}</th>
                <th className="text-right">{t('admin.runs.matched')}</th>
                <th className="text-right">{t('admin.runs.new')}</th>
                <th className="text-right">{t('admin.runs.priceChanges')}</th>
                <th className="pl-4">{t('admin.runs.note')}</th>
              </tr>
            </thead>
            <tbody>
              {ov.data?.runs.map((r) => (
                <tr key={r.id} className="border-t border-line">
                  <td className="py-2 font-semibold">{shopName(r.shop_id)}</td>
                  <td>
                    <span className={cx('rounded-md px-2 py-0.5 text-xs font-bold', STATUS[r.status])}>{r.status}</span>
                  </td>
                  <td className="text-ink-2">{ago(r.started_at)}</td>
                  <td className="tabular text-right">{r.pages}</td>
                  <td className="tabular text-right">{num(r.items)}</td>
                  <td className="tabular text-right">{num(r.matched)}</td>
                  <td className="tabular text-right">{num(r.new_items)}</td>
                  <td className="tabular text-right">{num(r.price_changes)}</td>
                  <td className="max-w-xs truncate pl-4 text-ink-3" title={r.error ?? ''}>
                    {r.error}
                  </td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      </Box>

      <OfferReview shops={ov.data?.shops} />

      <Barcodes />

      <Box title={`${t('admin.users')} (${users.data?.length ?? 0})`}>
        <form
          className="mb-4 flex flex-wrap gap-2"
          onSubmit={(e: FormEvent) => {
            e.preventDefault();
            addUser.mutate();
          }}
        >
          <input
            required
            type="email"
            placeholder={t('admin.users.email')}
            value={newUser.email}
            onChange={(e) => setNewUser({ ...newUser, email: e.target.value })}
            className="h-10 min-w-56 flex-1 rounded-xl border border-line bg-surface px-3 text-sm outline-none focus:border-ink"
          />
          <input
            placeholder={t('admin.users.name')}
            value={newUser.name}
            onChange={(e) => setNewUser({ ...newUser, name: e.target.value })}
            className="h-10 w-40 rounded-xl border border-line bg-surface px-3 text-sm outline-none focus:border-ink"
          />
          <select
            value={newUser.role}
            onChange={(e) => setNewUser({ ...newUser, role: e.target.value })}
            className="h-10 rounded-xl border border-line bg-surface px-3 text-sm"
          >
            <option value="user">{t('admin.users.role.user')}</option>
            <option value="admin">{t('admin.users.role.admin')}</option>
          </select>
          <Button size="sm" className="h-10" type="submit" disabled={addUser.isPending}>
            {t('admin.users.add')}
          </Button>
        </form>
        <p className="-mt-1 mb-3 text-xs text-ink-3">{t('admin.users.inviteHint')}</p>
        {linkResult && <LinkNotice r={linkResult} />}
        {(addUser.isError || resend.isError) && (
          <p className="mb-3 text-sm font-semibold text-deal">{((addUser.error ?? resend.error) as Error).message}</p>
        )}
        <div className="overflow-x-auto">
          <table className="w-full min-w-[640px] text-sm">
            <tbody>
              {users.data?.map((u) => (
                <tr key={u.id} className="border-t border-line align-middle">
                  <td className="py-2.5 pr-3 font-semibold">
                    <span className="inline-flex items-center gap-2">
                      <CountryFlag code={u.country} />
                      {u.email}
                    </span>
                  </td>
                  <td className="pr-3 text-ink-2">{u.name}</td>
                  <td className="pr-3 text-ink-2">{u.role === 'admin' ? t('admin.users.role.admin') : t('admin.users.role.user')}</td>
                  <td className="pr-3">
                    {u.suspended_at && (
                      <span className="mr-2 inline-flex rounded-full bg-deal-soft px-2 py-0.5 text-xs font-bold text-deal">{t('admin.users.suspended')}</span>
                    )}
                    {u.accepted_at ? (
                      <span className="text-ink-3">{u.digest_enabled ? t('admin.users.digestOn') : t('admin.users.digestOff')}</span>
                    ) : (
                      <span className="inline-flex rounded-full bg-brand/30 px-2 py-0.5 text-xs font-bold text-ink">
                        {u.self_signup
                          ? t('admin.users.unconfirmed')
                          : u.invited_at
                            ? t('admin.users.pending', { when: ago(u.invited_at) })
                            : t('admin.users.pendingNoInvite')}
                      </span>
                    )}
                  </td>
                  <td className="pr-3 text-right text-ink-3">{u.last_login_at ? ago(u.last_login_at) : '—'}</td>
                  <td className="whitespace-nowrap text-right">
                    <button
                      type="button"
                      onClick={() => resend.mutate(u.id)}
                      disabled={resend.isPending}
                      className="cursor-pointer rounded-lg px-2 py-1 text-xs font-bold text-accent hover:bg-surface-2 disabled:opacity-50"
                    >
                      {u.accepted_at ? t('admin.users.reset') : u.self_signup ? t('admin.users.resendVerify') : t('admin.users.resend')}
                    </button>
                    {u.id !== me?.id && (
                      <>
                        <button
                          type="button"
                          onClick={() => {
                            const suspended = !u.suspended_at;
                            const msg = suspended ? t('admin.users.confirmSuspend', { email: u.email }) : t('admin.users.confirmRestore', { email: u.email });
                            if (window.confirm(msg)) suspend.mutate({ id: u.id, suspended });
                          }}
                          disabled={suspend.isPending}
                          className="cursor-pointer rounded-lg px-2 py-1 text-xs font-bold text-ink-2 hover:bg-surface-2 disabled:opacity-50"
                        >
                          {u.suspended_at ? t('admin.users.restore') : t('admin.users.suspend')}
                        </button>
                        <button
                          type="button"
                          onClick={() => {
                            if (window.confirm(t('admin.users.confirmDelete', { email: u.email }))) remove.mutate(u.id);
                          }}
                          disabled={remove.isPending}
                          className="cursor-pointer rounded-lg px-2 py-1 text-xs font-bold text-deal hover:bg-deal-soft disabled:opacity-50"
                        >
                          {t('admin.users.delete')}
                        </button>
                      </>
                    )}
                  </td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      </Box>

      <Instagram />

      <Announcements />
    </div>
  );
}

/** Result of sending an invitation or new-password link; shows the link itself when no e-mail went out. */
function LinkNotice({ r }: { r: LinkResult }) {
  const [copied, setCopied] = useState(false);
  if (r.emailSent) {
    return (
      <p role="status" className="mb-3 rounded-xl bg-save-soft px-3 py-2 text-sm font-semibold text-save">
        {r.kind === 'invite'
          ? t('admin.users.invited', { email: r.email })
          : r.kind === 'verify'
            ? t('admin.users.verifySent', { email: r.email })
            : t('admin.users.resetSent', { email: r.email })}
      </p>
    );
  }
  return (
    <div role="status" className="mb-3 rounded-xl bg-brand/20 px-3 py-2.5 text-sm">
      <p className="font-semibold">{t('admin.users.noMail', { email: r.email, error: r.error ?? '' })}</p>
      <div className="mt-2 flex flex-wrap items-center gap-2">
        <code className="min-w-0 flex-1 break-all rounded-lg bg-surface px-2 py-1.5 text-xs">{r.link}</code>
        <button
          type="button"
          className="cursor-pointer rounded-lg bg-ink px-3 py-1.5 text-xs font-bold text-bg"
          onClick={() => {
            navigator.clipboard?.writeText(r.link ?? '').then(
              () => setCopied(true),
              () => setCopied(false),
            );
          }}
        >
          {copied ? t('admin.users.copied') : t('admin.users.copy')}
        </button>
      </div>
    </div>
  );
}
