import { useEffect, useState } from 'react';
import { Link, Route, Routes, useLocation } from 'react-router-dom';
import { api, favoriteKey, serviceCatalogPath, useResource } from './data.js';
import { Icon } from './Icon.jsx';
import { About, Credits, Favorites, PublicProfile, Services } from './listing.jsx';
import { CompanyServiceDetail } from './detail.jsx';
import { Auth, OwnProfile } from './auth.jsx';
import { Companies, Home, Microsite } from './companies.jsx';
import { Missing, Notice, PublicSession, usePublicSession } from './PublicUI.jsx';
import './public.css';

export function Brand() {
  return (
    <Link className="brand" to="/" aria-label="Ayni Cusco, inicio">
      <img className="brand-symbol" src="/legacy/brand/logo-chakana.svg" alt="Chakana de sol y luna" />
      <img className="brand-word" src="/legacy/brand/logo-ayni-cusco.svg" alt="Ayni Cusco" />
    </Link>
  );
}

const navLinks = [
  ['/', 'home', 'Inicio', 'home'],
  [serviceCatalogPath(), 'services', 'Servicios', 'grid'],
];

function activeSection({ pathname }) {
  if (pathname === '/') return 'home';
  if (/^\/(servicios?|micrositios|empresas)(\/|$)/.test(pathname)) return 'services';
  return pathname === '/favoritos' ? 'favorites' : null;
}

function Header() {
  const { user } = usePublicSession();
  const location = useLocation();
  const [openPath, setOpenPath] = useState(null);
  const open = openPath === location.key;
  const active = activeSection(location);
  const accountLabel = user ? 'Mi cuenta' : 'Ingresar';
  return (
    <header className="site-header public-navigation">
      <div className="nav-wrap">
        <Brand />
        <button
          type="button" className="mobile-toggle btn ghost" aria-controls="main-nav" aria-expanded={open}
          aria-label={open ? 'Cerrar menú' : 'Abrir menú'}
          onClick={() => setOpenPath(open ? null : location.key)}
        ><Icon name="menu" /></button>
        <nav className={'main-nav' + (open ? ' open' : '')} id="main-nav" aria-label="Principal" onKeyDown={event => {
          if (event.key === 'Escape') setOpenPath(null);
        }}>
          <div className="primary-nav-links">
            {navLinks.map(([path, key, label, icon]) => (
              <Link key={path} to={path} className={'nav-link' + (active === key ? ' selected' : '')}
                aria-current={active === key ? 'page' : undefined}>
                <Icon name={icon} /><span>{label}</span>
              </Link>
            ))}
          </div>
          <div className="account-nav-links">
            <Link className={'nav-link' + (active === 'favorites' ? ' selected' : '')} to="/favoritos"
              aria-current={active === 'favorites' ? 'page' : undefined} title="Favoritos">
              <Icon name="heart" /><span className="sr-only">Favoritos</span>
            </Link>
            <Link className="nav-link" to={user ? '/mi-perfil' : '/ingresar'} title={accountLabel}>
              <Icon name="user" /><span className="sr-only">{accountLabel}</span>
            </Link>
          </div>
        </nav>
      </div>
    </header>
  );
}

function Footer() {
  return (
    <footer className="site-footer container">
      <Brand />
      <div>
        <Link to={serviceCatalogPath()}>Servicios</Link>
        <Link to="/empresas">Empresas</Link>
        <Link to="/sobre-nosotros">Sobre nosotros</Link>
      </div>
      <p>Hecho para descubrir y celebrar Cusco. <Link to="/creditos">Créditos visuales</Link></p>
    </footer>
  );
}

function PublicRouteContent() {
  const { pathname, hash, key } = useLocation();
  useEffect(() => {
    if (!hash) window.scrollTo(0, 0);
  }, [pathname, hash]);
  useEffect(() => {
    if (!hash) return;
    const anchorId = hash.slice(1);
    const container = document.getElementById('contenido');
    const reveal = () => {
      const target = document.getElementById(anchorId);
      if (!target) return false;
      target.scrollIntoView();
      return true;
    };
    if (reveal() || !container) return;
    const observer = new MutationObserver(() => {
      if (reveal()) observer.disconnect();
    });
    observer.observe(container, { childList: true, subtree: true });
    return () => observer.disconnect();
  }, [pathname, hash, key]);
  if (pathname.replace(/\/$/, '').toLowerCase() === '/mi-perfil') return <OwnProfile />;
  return (
    <>
      <a className="skip" href="#contenido">Saltar al contenido</a>
      <Header />
      <main id="contenido" tabIndex={-1}>
        <div className="flash-wrap container"><PublicFeedback /></div>
        <Routes>
          <Route index element={<Home />} />
          <Route path="servicios" element={<Services />} />
          <Route path="sobre-nosotros" element={<About />} />
          <Route path="creditos" element={<Credits />} />
          <Route path="favoritos" element={<Favorites />} />
          <Route path="perfil/:id" element={<PublicProfile />} />
          <Route path="ingresar" element={<Auth key="login" mode="login" />} />
          <Route path="registro" element={<Auth key="register" mode="register" />} />
          <Route path="recuperar" element={<Auth key="forgot" mode="forgot" />} />
          <Route path="restablecer" element={<Auth key="reset" mode="reset" />} />
          <Route path="empresas" element={<Companies />} />
          <Route path="micrositios/:slug" element={<Microsite />} />
          <Route path="micrositios/:companySlug/servicios/:serviceSlug" element={<CompanyServiceDetail />} />
          <Route path="*" element={<Missing>Esta página no está disponible.</Missing>} />
        </Routes>
      </main>
      <Footer />
    </>
  );
}

function PublicFeedback() {
  const { feedback } = usePublicSession();
  return <Notice error={feedback?.error}>{feedback?.message}</Notice>;
}

export default function PublicApp() {
  const [revision, setRevision] = useState(0);
  const [favoriteRevision, setFavoriteRevision] = useState(0);
  const [pendingIds, setPendingIds] = useState(new Set());
  const [feedback, setFeedback] = useState(null);
  const session = useResource('/auth/me', revision);
  const user = session.data ?? null;
  const favoriteCacheKey = user?.id + ':' + favoriteRevision;
  const legacyFavorites = useResource(user ? '/me/favorites' : null, favoriteCacheKey);
  const serviceFavorites = useResource(user ? '/me/service-favorites' : null, favoriteCacheKey);
  const favorites = { loading: legacyFavorites.loading || serviceFavorites.loading, error: legacyFavorites.error || serviceFavorites.error };
  const favoriteRows = [
    ...(legacyFavorites.data ?? []).map(item => item.publication ?? item),
    ...(serviceFavorites.data ?? []).map(item => ({ ...item, kind: 'service', origin: 'company' })),
  ];
  const favoriteIds = new Set(favoriteRows.map(favoriteKey));

  useEffect(() => {
    const reload = () => setRevision(value => value + 1);
    window.addEventListener('ayni:session-changed', reload);
    return () => window.removeEventListener('ayni:session-changed', reload);
  }, []);

  async function toggleFavorite(publication) {
    const key = favoriteKey(publication);
    const resource = publication.origin === 'company' ? 'service-favorites' : 'favorites';
    if (pendingIds.has(key)) return;
    const saved = favoriteIds.has(key);
    setPendingIds(previous => new Set(previous).add(key));
    setFeedback(null);
    try {
      await api('/me/' + resource + '/' + publication.id, { method: saved ? 'DELETE' : 'PUT' });
      setFavoriteRevision(value => value + 1);
      setFeedback({ message: saved ? 'Se quitó de tus favoritos.' : 'Se guardó en tus favoritos.' });
    } catch (error) {
      setFeedback({ error });
    } finally {
      setPendingIds(previous => {
        const next = new Set(previous);
        next.delete(key);
        return next;
      });
    }
  }

  return (
    <PublicSession.Provider value={{
      user, session, favoriteRows, favoriteIds, pendingIds, favorites, toggleFavorite, feedback,
    }}>
      <PublicRouteContent />
    </PublicSession.Provider>
  );
}
