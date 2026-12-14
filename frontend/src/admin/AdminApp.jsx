import { Link, Navigate, Route, Routes, useSearchParams } from 'react-router-dom';
import {
  Feedback, Icon, PageHeading, PanelShell, RequireAccount, Stats, Table, dateLabel,
  roleLabels, states, useAction, useData,
} from './common';
import Categories from './Categories.jsx';
import CompanyManager from './CompanyManager';
import ProviderRequests from './ProviderRequests.jsx';

const sections = [
  ['publicaciones', 'publications', 'Servicios históricos'],
  ['usuarios', 'users', 'Usuarios'],
  ['categorias', 'categories', 'Categorías y subcategorías'],
  ['reportes', 'reports', 'Reportes históricos'],
];
const description = 'Administra el directorio de servicios para eventos de Ayni Cusco.';

export default function AdminApp() {
  return <RequireAccount roles={['administrador']}>{user => <Routes>
    <Route index element={<AdminScreen user={user} section="summary" title="Panel de administración"><Summary /></AdminScreen>} />
    {sections.map(([path, section, title]) => <Route key={path} path={path} element={
      <AdminScreen user={user} section={section} title={title}>
        {section === 'categories' ? <Categories /> : <AdminList key={section} section={section} user={user} />}
      </AdminScreen>
    } />)}
    <Route path="solicitudes" element={
      <AdminScreen user={user} section="providerRequests" title="Solicitudes de proveedor" description="Revisa quién solicita permiso para gestionar empresas y publicar sus servicios.">
        <ProviderRequests />
      </AdminScreen>
    } />
    <Route path="empresas/*" element={<PanelShell user={user} active="companies" title="Administración">
      <CompanyManager admin />
    </PanelShell>} />
    <Route path="*" element={<Navigate replace to="/admin" />} />
  </Routes>}</RequireAccount>;
}

function AdminScreen({ user, section, title, children, description: intro = description }) {
  return <PanelShell user={user} active={section} title="Administración">
    <PageHeading title={title} description={section === 'publications' ? 'Consulta el historial de servicios independientes.' : intro}>
      <Link className="btn ghost" to="/">Ver sitio <Icon name="external" /></Link>
    </PageHeading>
    {children}
  </PanelShell>;
}

function Summary() {
  const summary = useData('/admin/summary');
  const recent = useData('/admin/publications');
  const stats = summary.data;
  const rows = (recent.data?.rows || recent.data?.items || recent.data || []).slice(0, 8);

  return <>
    <Feedback error={summary.error} loading={summary.loading} />
    <Stats values={[
      ['Usuarios', stats?.users], ['Servicios de empresa', stats?.company_services],
      ['Servicios visibles', stats?.published_company_services], ['Reportes abiertos', stats?.reports],
    ]} />
    <div className="grid grid-2">
      <section className="panel-card"><h2>Organiza la información</h2>
        <p>Crea categorías y subcategorías para que los visitantes encuentren servicios.</p>
        <Link className="btn primary" to="/admin/categorias">Categorías y subcategorías</Link>
      </section>
      <section className="panel-card"><h2>Empresas y micrositios</h2>
        <p>Gestiona las empresas del directorio y sus servicios.</p>
        <Link className="btn" to="/admin/empresas">Gestionar empresas</Link>
      </section>
    </div>
    <section className="panel-card">
      <h2>Servicios históricos recientes</h2>
      <Feedback error={recent.error} loading={recent.loading} />
      {!recent.loading && !recent.error && <Table labels={['Título', 'Autor', 'Fecha de registro']} empty={!rows.length}>
        {rows.map(row => <tr key={row.id}><td>{row.title}</td><td>{authorName(row)}</td><td>{dateLabel(row.created_at)}</td></tr>)}
      </Table>}
    </section>
  </>;
}

const labels = {
  publications: ['Servicio', 'Autor', 'Fecha de registro'],
  users: ['Cuenta', 'Perfil', 'Estado', 'Acciones'],
  reports: ['Reporte', 'Servicio histórico', 'Estado', 'Acciones'],
};

function authorName(row) {
  return typeof row.author === 'string' ? row.author : row.author?.name || row.user?.name || row.user_name || row.organizer_name || '';
}

function searchText(row, section) {
  const parts = {
    publications: [row.title, authorName(row)],
    users: [row.name, row.email],
    reports: [row.reason, row.publication_title || row.publication?.title],
  };
  return parts[section].filter(Boolean).join(' ').toLocaleLowerCase('es');
}

function AdminList({ section, user }) {
  const [params, setParams] = useSearchParams();
  const query = params.get('q') || '';
  const requestedPage = Math.max(1, Number.parseInt(params.get('page') || '1', 10) || 1);
  const request = useData('/admin/' + section);
  const action = useAction(request.reload);
  const rows = request.data?.rows || request.data?.items || request.data || [];
  const matching = rows.filter(row => searchText(row, section).includes(query.toLocaleLowerCase('es')));
  if (section === 'reports') matching.sort((left, right) => Number(right.state === 'open') - Number(left.state === 'open'));
  const pageCount = Math.max(1, Math.ceil(matching.length / 25));
  const page = Math.min(requestedPage, pageCount);
  const visible = matching.slice((page - 1) * 25, page * 25);
  function goPage(pageNumber) {
    const next = new URLSearchParams();
    if (query) next.set('q', query);
    if (pageNumber > 1) next.set('page', pageNumber);
    setParams(next);
  }
  function search(event) {
    event.preventDefault();
    const value = String(new FormData(event.currentTarget).get('q')).trim();
    setParams(value ? { q: value } : {});
  }
  return <>
    <form className="actions panel-card dashboard-search" onSubmit={search} key={query}>
      <label className="field">Buscar<input type="search" name="q" maxLength={100} defaultValue={query} placeholder="Buscar en este apartado" /></label>
      <button className="btn primary">Buscar</button>
      <button className="btn ghost" type="button" onClick={event => {
        event.currentTarget.form.elements.namedItem('q').value = '';
        setParams({});
      }}>Limpiar</button>
      {request.data && <span className="muted">{matching.length} resultados</span>}
    </form>
    <Feedback error={request.error || action.error} message={action.message} loading={request.loading && !request.data} />
    {request.data && <section className="panel-card dashboard-section">
      <Table labels={labels[section]} empty={!visible.length}>
        {visible.map(row => <AdminRow key={row.id} row={row} section={section} action={action} user={user} />)}
      </Table>
    </section>}
    {pageCount > 1 && <nav className="actions" aria-label="Páginas">
      {page > 1 && <button className="btn" onClick={() => goPage(page - 1)}>Anterior</button>}
      <span>Página {page} de {pageCount}</span>
      {page < pageCount && <button className="btn" onClick={() => goPage(page + 1)}>Siguiente</button>}
    </nav>}
  </>;
}

function AdminRow({ row, section, action, user }) {
  if (section === 'publications') return <tr>
    <td><strong>{row.title}</strong></td><td>{authorName(row)}</td><td>{dateLabel(row.created_at)}</td>
  </tr>;

  if (section === 'users') return <tr>
    <td><strong>{row.name}</strong><p className="muted">{row.email}</p></td>
    <td>{roleLabels[row.role]}<p className="muted">{row.auth_method === 'google' || row.google_linked ? 'Vinculada a Google' : 'Correo y contraseña'}</p></td>
    <td>{states[row.state]}</td>
    <td>{row.id === user.id || row.role === 'administrador' ? <span className="muted">Protegida</span> : <div className="actions">
      <button className="btn small ghost" disabled={action.busy} onClick={() => action.run('/admin/users/' + row.id,
        { method: 'PATCH', body: { state: row.state === 'active' ? 'suspended' : 'active' } }, 'Estado de la cuenta actualizado.')}>
        {row.state === 'active' ? 'Suspender' : 'Reactivar'}
      </button>
      {row.role === 'organizador' && <button className="btn small ghost danger" disabled={action.busy}
        onClick={() => action.run('/admin/users/' + row.id, { method: 'PATCH', body: { role: 'usuario' } },
          'Permiso de proveedor revocado.', '¿Revocar el permiso de proveedor de esta cuenta?')}>
        Revocar permiso
      </button>}
    </div>}</td>
  </tr>;

  return <tr>
    <td><p className="dashboard-preserve-lines">{row.reason}</p><small className="muted">{authorName(row)} · {dateLabel(row.created_at)}</small></td>
    <td>{row.publication_title || row.publication?.title}</td><td>{states[row.state]}</td>
    <td><div className="actions">
      {row.state === 'open' && <button className="btn small ghost" disabled={action.busy} onClick={() => action.run('/admin/reports/' + row.id,
        { method: 'PATCH', body: { state: 'resolved' } }, 'Reporte atendido.')}>Marcar atendido</button>}
    </div></td>
  </tr>;
}

export { default as OrganizerApp } from './OrganizerApp';
