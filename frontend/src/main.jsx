import { lazy, Suspense } from 'react';
import { createRoot } from 'react-dom/client';
import { BrowserRouter, Routes, Route, Navigate, useLocation, useParams } from 'react-router-dom';
import PublicApp from './public/PublicApp.jsx';
import { companyServiceLink, useResource } from './public/data.js';

const AdminApp = lazy(() => import('./admin/AdminApp.jsx'));
const OrganizerApp = lazy(() => import('./admin/OrganizerApp.jsx'));
const legacyPages = {
  'index.php': '/', 'servicios.php': '/servicios',
  'servicio.php': '/servicio', 'sobre-nosotros.php': '/sobre-nosotros', 'creditos.php': '/creditos',
  'favoritos.php': '/favoritos', 'perfil.php': '/perfil', 'login.php': '/ingresar', 'registro.php': '/registro',
  'recuperar.php': '/recuperar', 'restablecer.php': '/restablecer', 'mi-perfil.php': '/mi-perfil',
  'publicar.php': '/publicar', 'panel.php': '/panel', 'admin.php': '/admin',
};
const legacyTabs = {
  publications: '/admin/publicaciones', users: '/admin/usuarios', categories: '/admin/categorias',
  reports: '/admin/reportes',
};

function PreviousCompanyService() {
  const { id } = useParams();
  const resource = useResource('/services/' + encodeURIComponent(id) + '/public');
  if (resource.loading) return <p className="container section" role="status">Cargando servicio…</p>;
  if (!resource.data?.company_slug || !resource.data.slug) return <Navigate to="/servicios" replace />;
  return <Navigate to={companyServiceLink(resource.data.company_slug, resource.data.slug)} replace />;
}

function AyniCusco() {
  const { pathname, search, hash } = useLocation();
  const page = pathname.slice(1);
  if (Object.hasOwn(legacyPages, page)) {
    const query = new URLSearchParams(search);
    let target = legacyPages[page];
    const id = query.get('id');
    if (['/servicio', '/perfil'].includes(target) && /^\d+$/.test(id || '')) {
      target += '/' + id;
      query.delete('id');
    }
    const tab = query.get('tab');
    if (page === 'admin.php' && Object.hasOwn(legacyTabs, tab)) {
      target = legacyTabs[tab];
      query.delete('tab');
    }
    return <Navigate to={target + (query.size ? '?' + query : '') + hash} replace />;
  }
  if ((pathname === '/' && hash === '#servicios')
    || /^\/servicio(?:\/\d+)?\/?$/.test(pathname) || /^\/servicios\/\d+\/?$/.test(pathname)) {
    return <Navigate to={'/servicios' + search} replace />;
  }

  return <Suspense fallback={<div aria-busy="true" />}>
    <Routes>
      <Route path="/admin/*" element={<AdminApp />} />
      <Route path="/panel/*" element={<OrganizerApp />} />
      <Route path="/publicar" element={<OrganizerApp />} />
      <Route path="/servicio/empresa/:id" element={<PreviousCompanyService />} />
      <Route path="/*" element={<PublicApp />} />
    </Routes>
  </Suspense>;
}

createRoot(document.getElementById('root')).render(<BrowserRouter><AyniCusco /></BrowserRouter>);
