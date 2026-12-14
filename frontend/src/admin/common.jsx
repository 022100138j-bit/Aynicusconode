import { useCallback, useEffect, useState } from 'react';
import { Link, Navigate, useLocation } from 'react-router-dom';
import './dashboard.css';

const icons = {
  home: <path d="m3 10 9-7 9 7v10a1 1 0 0 1-1 1h-5v-7H9v7H4a1 1 0 0 1-1-1Z" />,
  grid: <><rect x="3" y="3" width="7" height="7" rx="1" /><rect x="14" y="3" width="7" height="7" rx="1" /><rect x="3" y="14" width="7" height="7" rx="1" /><rect x="14" y="14" width="7" height="7" rx="1" /></>,
  users: <><path d="M16 21v-2a4 4 0 0 0-4-4H6a4 4 0 0 0-4 4v2M22 21v-2a4 4 0 0 0-3-3.87M16 3.13a4 4 0 0 1 0 7.75" /><circle cx="9" cy="7" r="4" /></>,
  user: <><circle cx="12" cy="7" r="4" /><path d="M4 21v-2a6 6 0 0 1 6-6h4a6 6 0 0 1 6 6v2Z" /></>,
  heart: <path d="M20.8 4.6a5.5 5.5 0 0 0-7.8 0L12 5.7l-1.1-1.1a5.5 5.5 0 0 0-7.8 7.8L12 21l8.8-8.6a5.5 5.5 0 0 0 0-7.8Z" />,
  plus: <path d="M12 5v14M5 12h14" />,
  external: <path d="M15 3h6v6m0-6L10 14M11 3H5a2 2 0 0 0-2 2v14a2 2 0 0 0 2 2h14a2 2 0 0 0 2-2v-6" />,
  edit: <path d="m16 3 5 5-12 12-6 1 1-6Zm-2 2 5 5" />,
  eye: <><path d="M2 12s3-7 10-7 10 7 10 7-3 7-10 7S2 12 2 12Z" /><circle cx="12" cy="12" r="3" /></>,
  message: <path d="M21 11a9 9 0 0 1-9 9 10 10 0 0 1-4-.8L3 21l1.8-5A9 9 0 1 1 21 11Z" />,
  menu: <path d="M3 6h18M3 12h18M3 18h18" />,
  flag: <path d="M4 22V3m0 0c5-4 11 4 16 0v11c-5 4-11-4-16 0" />,
  building: <path d="M3 21h18M5 21V7l7-4 7 4v14M9 10h1m4 0h1m-6 5h1m4 0h1m-4 6v-3h2v3" />,
};

export const states = {
  published: 'Publicado', draft: 'Borrador', hidden: 'Oculto',
  active: 'Activa', suspended: 'Suspendida', open: 'Abierto', resolved: 'Atendido',
  DRAFT: 'Borrador', PUBLISHED: 'Publicado', SUSPENDED: 'Suspendido', HIDDEN: 'Oculto',
};

export const roleLabels = { usuario: 'Usuario', organizador: 'Proveedor', administrador: 'Administrador' };
export const providerStates = { PENDING: 'Pendiente', APPROVED: 'Aprobada', REJECTED: 'Rechazada' };
export const providerRequestLink = '/mi-perfil#solicitud-proveedor';
export const imageTypes = 'image/jpeg,image/png,image/webp';

export function Icon({ name }) {
  return <svg viewBox="0 0 24 24" width="21" height="21" fill="none" stroke="currentColor" strokeWidth="1.65" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true">{icons[name]}</svg>;
}

export async function api(path, { method = 'GET', body, signal } = {}) {
  const request = { method, signal, credentials: 'same-origin' };
  if (body instanceof FormData) {
    request.body = body;
  } else if (body !== undefined) {
    request.headers = { 'Content-Type': 'application/json' };
    request.body = JSON.stringify(body);
  }
  const response = await fetch('/api' + path, request);
  if (response.status === 204) return null;
  const payload = await response.json().catch(() => null);
  if (!response.ok) {
    const error = new Error(payload?.error || 'No se pudo completar la solicitud.');
    error.status = response.status;
    throw error;
  }
  if (!payload || !Object.hasOwn(payload, 'data')) throw new Error('La API devolvió una respuesta inesperada.');
  return payload.data;
}

export function useData(path) {
  const [result, setResult] = useState({ path: null, data: null, error: '', status: 0, loading: true });
  const [revision, setRevision] = useState(0);
  const reload = useCallback(() => setRevision(value => value + 1), []);
  useEffect(() => {
    if (!path) return;
    const controller = new AbortController();
    setResult(previous => ({
      path, data: previous.path === path ? previous.data : null, error: '', status: 0, loading: true,
    }));
    api(path, { signal: controller.signal }).then(data => {
      if (!controller.signal.aborted) setResult({ path, data, error: '', status: 0, loading: false });
    }).catch(error => {
      if (!controller.signal.aborted) setResult({ path, data: null, error: error.message, status: error.status, loading: false });
    });
    return () => controller.abort();
  }, [path, revision]);
  if (!path) return { data: null, error: '', loading: false, reload };
  if (result.path !== path) return { data: null, error: '', loading: true, reload };
  return { ...result, reload };
}

export function useAction(onChanged) {
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState('');
  const [message, setMessage] = useState('');
  async function run(path, request, success, confirmText) {
    if (busy || (confirmText && !window.confirm(confirmText))) return false;
    setBusy(true);
    setError('');
    setMessage('');
    try {
      await api(path, request);
      setMessage(success);
      onChanged?.();
      return true;
    } catch (error) {
      setError(error.message);
      return false;
    } finally {
      setBusy(false);
    }
  }
  return { busy, error, message, run };
}

export function Feedback({ error, message, loading }) {
  return <>
    {error && <p className="notice error" role="alert">{error}</p>}
    {message && <p className="notice" role="status">{message}</p>}
    {loading && <p className="muted" role="status">Cargando…</p>}
  </>;
}

export function PageHeading({ title, description, children }) {
  return <div className="page-heading">
    <div><h1>{title}</h1>{description && <p className="muted">{description}</p>}</div>
    {children}
  </div>;
}

export function Stats({ values }) {
  return <div className="stats">{values.map(([label, value, icon]) => <div className="stat" key={label}>
    {icon && <Icon name={icon} />}<span>{label}</span><strong>{value ?? '—'}</strong>
  </div>)}</div>;
}

export function Table({ labels, children, empty = false }) {
  return <>
    <div className="table-wrap"><table>
      <thead><tr>{labels.map(label => <th scope="col" key={label}>{label}</th>)}</tr></thead>
      <tbody>{children}</tbody>
    </table></div>
    {empty && <p className="empty">No hay resultados en este apartado.</p>}
  </>;
}

export function imageUrl(path, fallback = 'images/placeholder.svg') {
  if (!path) return '/legacy/' + fallback;
  if (path.startsWith('assets/')) return '/legacy/' + path.slice(7);
  if (path.startsWith('uploads/')) return '/' + path;
  if (path.startsWith('/assets/')) return '/legacy/' + path.slice(8);
  return /^https:\/\/|^\/(?!\/)/.test(path) ? path : '/legacy/' + fallback;
}

const date = new Intl.DateTimeFormat('es-PE', {
  dateStyle: 'medium', timeStyle: 'short', timeZone: 'America/Lima',
});

export function dateLabel(value) {
  if (!value) return 'Por confirmar';
  const timestamp = new Date(value);
  return Number.isNaN(timestamp.valueOf()) ? value : date.format(timestamp);
}

const adminLinks = [
  ['/admin', 'summary', 'home', 'Resumen'],
  ['/admin/publicaciones', 'publications', 'grid', 'Servicios históricos'],
  ['/admin/usuarios', 'users', 'users', 'Usuarios'],
  ['/admin/solicitudes', 'providerRequests', 'message', 'Solicitudes de proveedor'],
  ['/admin/categorias', 'categories', 'grid', 'Categorías y subcategorías'],
  ['/admin/reportes', 'reports', 'flag', 'Reportes históricos'],
  ['/admin/empresas', 'companies', 'building', 'Empresas y micrositios'],
  ['/mi-perfil', 'account', 'user', 'Mi cuenta'],
];

const userLinks = [
  ['/mi-perfil', 'account', 'user', 'Mi perfil'],
  ['/favoritos', 'favorites', 'heart', 'Mis favoritos'],
];

function organizerLinks(user) {
  return [
    ['/panel', 'summary', 'home', 'Mi panel'],
    ['/panel/empresas', 'companies', 'building', 'Empresas y micrositios'],
    ['/perfil/' + user.id, 'profile', 'users', 'Mi perfil público'],
    ['/mi-perfil', 'account', 'user', 'Mi cuenta'],
  ];
}

export function PanelShell({ user, active, title, children }) {
  const [menu, setMenu] = useState(false);
  const location = useLocation();
  const logout = useAction(() => window.location.assign('/'));
  const admin = user.role === 'administrador';
  const name = user.public_name || user.name;
  const links = admin ? adminLinks : user.role === 'organizador' ? organizerLinks(user) : userLinks;

  useEffect(() => setMenu(false), [location.pathname, location.search]);
  useEffect(() => {
    function closeOnEscape(event) {
      if (event.key === 'Escape') setMenu(false);
    }
    if (menu) window.addEventListener('keydown', closeOnEscape);
    return () => window.removeEventListener('keydown', closeOnEscape);
  }, [menu]);
  useEffect(() => {
    document.title = title + ' · Ayni Cusco';
    window.scrollTo(0, 0);
  }, [title, location.pathname]);

  return <div className="panel-shell">
    <a className="skip" href="#contenido">Saltar al contenido</a>
    <aside className={'sidebar' + (menu ? ' open' : '')} id="panel-sidebar" aria-label="Navegación de la cuenta">
      <Link className="brand" to="/" aria-label="Ayni Cusco, inicio">
        <img className="brand-symbol" src="/legacy/brand/logo-chakana.svg" alt="Chakana de sol y luna" />
        <img className="brand-word" src="/legacy/brand/logo-ayni-cusco.svg" alt="Ayni Cusco" />
      </Link>
      <p className="eyebrow">{admin ? 'ADMINISTRACIÓN' : user.role === 'organizador' ? 'PROVEEDOR' : 'MI CUENTA'}</p>
      <nav aria-label="Panel de cuenta">
        {links.map(([to, key, icon, label]) => <Link className={'side-link' + (active === key ? ' selected' : '')}
          key={key} to={to} onClick={() => setMenu(false)} aria-current={active === key ? 'page' : undefined}>
          <Icon name={icon} /><span>{label}</span>
        </Link>)}
      </nav>
      <div className="sidebar-bottom">
        <Link className="btn ghost" to="/">Ver sitio <Icon name="external" /></Link>
        <div className="account-chip"><span className="avatar">{name?.[0]?.toUpperCase() || 'A'}</span>
          <div><strong>{name}</strong><small>{roleLabels[user.role]}</small></div>
        </div>
        <form onSubmit={event => { event.preventDefault(); logout.run('/auth/logout', { method: 'POST' }); }}>
          <button className="text-btn" disabled={logout.busy}>Cerrar sesión</button>
        </form>
        <Feedback error={logout.error} />
      </div>
    </aside>
    <button type="button" className="sidebar-backdrop" aria-label="Cerrar menú lateral" tabIndex={-1} hidden={!menu} onClick={() => setMenu(false)} />
    <div className="panel-main">
      <header className="panel-header">
        <button className="mobile-toggle btn ghost" type="button" aria-controls="panel-sidebar" aria-expanded={menu}
          aria-label={menu ? 'Cerrar menú lateral' : 'Abrir menú lateral'} onClick={() => setMenu(open => !open)}><Icon name="menu" /></button>
        <span>{title}</span>
        <Link to="/mi-perfil" aria-label="Mi cuenta"><Icon name="user" /></Link>
      </header>
      <main className="panel-content" id="contenido" tabIndex={-1}>
        <Feedback message={location.state?.message} />
        {children}
      </main>
    </div>
  </div>;
}

export function RequireAccount({ roles, children }) {
  const location = useLocation();
  const data = useData('/auth/me');
  if (data.error && data.status !== 401) return <main className="container section"><Feedback error={data.error} />
    <button type="button" className="btn" onClick={data.reload}>Reintentar</button></main>;
  if (data.loading) return <main className="container section"><Feedback loading /></main>;
  if (!data.data) return <Navigate replace to={'/ingresar?next=' + encodeURIComponent(location.pathname + location.search)} />;
  if (!roles.includes(data.data.role)) return <Navigate replace to="/mi-perfil" />;
  return children(data.data);
}

export const deletePrompt = 'Esta acción eliminará el contenido. ¿Continuar?';
