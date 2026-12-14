import { Link, Navigate, Route, Routes, useLocation } from 'react-router-dom';
import { Feedback, Icon, PageHeading, PanelShell, RequireAccount, Stats, providerRequestLink, useData } from './common';
import CompanyManager from './CompanyManager';

export default function OrganizerApp() {
  const { pathname } = useLocation();
  const path = pathname.replace(/\/+$/, '');
  const publishing = path === '/publicar';
  const companyRoute = path === '/panel/empresas' || path.startsWith('/panel/empresas/') || path === '/panel/servicios';

  return <RequireAccount roles={['usuario', 'organizador', 'administrador']}>{user => {
    if (user.role === 'usuario') return <Navigate replace to={path === '/panel' ? '/mi-perfil' : providerRequestLink} />;
    if (user.role === 'administrador') {
      return <Navigate replace to={publishing || companyRoute ? '/admin/empresas' : '/admin'} />;
    }
    if (publishing) return <Navigate replace to="/panel/empresas" />;
    return <Routes>
      <Route index element={<OrganizerSummary user={user} />} />
      <Route path="servicios" element={<Navigate replace to="/panel/empresas" />} />
      <Route path="empresas/*" element={<PanelShell user={user} active="companies" title="Mi panel"><CompanyManager /></PanelShell>} />
      <Route path="*" element={<Navigate replace to="/panel" />} />
    </Routes>;
  }}</RequireAccount>;
}

function OrganizerSummary({ user }) {
  const companies = useData('/companies');
  const rows = companies.data;
  const publicCompanies = rows?.filter(company => company.state === 'PUBLISHED');
  const services = rows?.flatMap(company => company.services ?? []);
  const publicServices = publicCompanies?.flatMap(company => company.services ?? [])
    .filter(service => service.state === 'PUBLISHED' && service.category?.active !== false);

  return <PanelShell user={user} active="summary" title="Mi panel">
    <PageHeading title={'Hola, ' + (user.public_name || user.name)} description="Administra tus empresas, micrositios y servicios.">
      <Link className="btn primary" to="/panel/empresas"><Icon name="building" /> Gestionar empresas</Link>
    </PageHeading>
    <Feedback error={companies.error} loading={companies.loading && !rows} />
    <Stats values={[
      ['Empresas', rows?.length, 'building'],
      ['Micrositios publicados', publicCompanies?.length, 'eye'],
      ['Servicios registrados', services?.length, 'grid'],
      ['Servicios visibles', publicServices?.length, 'external'],
    ]} />
    <p className="notice">Crea cada servicio desde su empresa. Indica el WhatsApp del micrositio para recibir consultas sobre fechas y disponibilidad.</p>
  </PanelShell>;
}
