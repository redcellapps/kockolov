import type { ReactNode } from 'react';
import { Navigate, Route, Routes, useLocation, type NavigateProps } from 'react-router';
import { Layout } from './components/Layout';
import { Spinner } from './components/ui';
import { useAuth } from './lib/auth';
import AccountPage from './pages/Account';
import AdminPage from './pages/Admin';
import AdminOffersPage from './pages/AdminOffers';
import BlackFridayPage from './pages/BlackFriday';
import ChristmasPage from './pages/Christmas';
import { BlogListPage, BlogPostPage } from './pages/Blog';
import Home from './pages/Home';
import InvitePage from './pages/Invite';
import LoginPage from './pages/Login';
import { DealsPage, NotFoundPage, ThemesPage, WatchlistPage } from './pages/Other';
import WishlistPage from './pages/Wishlist';
import PrivacyPage from './pages/Privacy';
import DeleteAccountPage from './pages/DeleteAccount';
import SearchPage from './pages/Search';
import SetDetail from './pages/SetDetail';
import UnsubscribePage from './pages/Unsubscribe';
import TvPage from './pages/Tv';
import ListingDetail from './ads/ListingDetail';
import ListingsPage from './ads/ListingsPage';
import MyListings from './ads/MyListings';
import MessagesPage from './ads/MessagesPage';
import NewListing from './ads/NewListing';
import AdminListings from './pages/AdminListings';
import AdminPromosPage from './pages/AdminPromos';
import PromosPage from './pages/Promos';
import TermsPage from './pages/Terms';

/**
 * A redirect. A page drawn on the server can't redirect from inside (and would come out empty): there it
 * gives up, and the server sends its plain copy of the page instead (entry-server.tsx).
 */
function Redirect(props: NavigateProps) {
  if (import.meta.env.SSR) throw new Error(`redirects to ${String(props.to)}`);
  return <Navigate {...props} />;
}

/** While the site is private, every page except login needs a session. */
function Gate({ children, needUser, needAdmin, needAds }: { children: ReactNode; needUser?: boolean; needAdmin?: boolean; needAds?: boolean }) {
  const { user, publicMode, loading, listings } = useAuth();
  const loc = useLocation();
  if (loading) {
    return (
      <div className="grid min-h-[60vh] place-items-center">
        <Spinner className="h-8 w-8" />
      </div>
    );
  }
  if (!user && (needUser || needAdmin || !publicMode)) {
    return <Redirect to="/prijava" replace state={{ from: loc.pathname + loc.search }} />;
  }
  if (needAdmin && user?.role !== 'admin') return <Redirect to="/" replace />;
  if (needAds && !listings) return <Redirect to="/" replace />; // Oglasi are off (LISTINGS_MODE) or not for this user yet
  return <>{children}</>;
}

/** Login, sign-up and forgotten-password page; once signed in, continue to the page the user originally wanted. */
function LoginRoute() {
  const { user, loading } = useAuth();
  const loc = useLocation();
  if (!loading && user) {
    const from = (loc.state as { from?: string } | null)?.from;
    return <Redirect to={from && !['/prijava', '/registracija', '/zaboravljena-lozinka'].includes(from) ? from : '/'} replace />;
  }
  return <LoginPage />;
}

export default function App() {
  return (
    <Layout>
      <Routes>
        <Route path="/prijava" element={<LoginRoute />} />
        <Route path="/registracija" element={<LoginRoute />} />
        <Route path="/zaboravljena-lozinka" element={<LoginRoute />} />
        <Route path="/poziv/:token" element={<InvitePage />} />
        <Route path="/potvrda/:token" element={<InvitePage />} />
        <Route path="/odjava/:token" element={<UnsubscribePage />} />
        <Route path="/privatnost" element={<PrivacyPage />} />
        <Route path="/uslovi" element={<TermsPage />} />
        <Route path="/brisanje-naloga" element={<DeleteAccountPage />} />
        <Route path="/blog" element={<Gate><BlogListPage /></Gate>} />
        <Route path="/blog/:slug" element={<Gate><BlogPostPage /></Gate>} />
        <Route path="/" element={<Gate><Home /></Gate>} />
        <Route path="/admin/oglasi" element={<Gate needAds needAdmin><AdminListings /></Gate>} />
        <Route path="/oglasi" element={<Gate needAds><ListingsPage /></Gate>} />
        <Route path="/oglasi/novi" element={<Gate needAds needUser><NewListing /></Gate>} />
        <Route path="/oglasi/:id" element={<Gate needAds><ListingDetail /></Gate>} />
        <Route path="/poruke" element={<Gate needAds needUser><MessagesPage /></Gate>} />
        <Route path="/poruke/:id" element={<Gate needAds needUser><MessagesPage /></Gate>} />
        <Route path="/oglasi/:id/izmeni" element={<Gate needAds needUser><NewListing /></Gate>} />
        <Route path="/moji-oglasi" element={<Gate needAds needUser><MyListings /></Gate>} />
        <Route path="/pretraga" element={<Gate><SearchPage /></Gate>} />
        <Route path="/tema/:slug" element={<Gate><SearchPage /></Gate>} />
        <Route path="/pokloni/:landing" element={<Gate><SearchPage /></Gate>} />
        <Route path="/uzrast/:landing" element={<Gate><SearchPage /></Gate>} />
        <Route path="/ponude" element={<Gate><DealsPage /></Gate>} />
        <Route path="/akcije" element={<Gate><PromosPage /></Gate>} />
        <Route path="/crni-petak" element={<Gate><BlackFridayPage /></Gate>} />
        <Route path="/bozic" element={<Gate><ChristmasPage /></Gate>} />
        <Route path="/admin/akcije" element={<Gate needAdmin><AdminPromosPage /></Gate>} />
        <Route path="/teme" element={<Gate><ThemesPage /></Gate>} />
        <Route path="/set/:setNum" element={<Gate><SetDetail /></Gate>} />
        <Route path="/zelje/:kod" element={<Gate><WishlistPage /></Gate>} />
        <Route path="/pracenje" element={<Gate needUser><WatchlistPage /></Gate>} />
        <Route path="/nalog" element={<Gate needUser><AccountPage /></Gate>} />
        <Route path="/tv" element={<Gate needUser><TvPage /></Gate>} />
        <Route path="/admin" element={<Gate needAdmin><AdminPage /></Gate>} />
        <Route path="/admin/ponude" element={<Gate needAdmin><AdminOffersPage /></Gate>} />
        <Route path="*" element={<NotFoundPage />} />
      </Routes>
    </Layout>
  );
}
