import { Link, Navigate, Route, Routes, useNavigate, useParams } from 'react-router-dom';
import {
  Feedback, Icon, PageHeading, Table, deletePrompt, imageTypes, imageUrl, states, useAction, useData,
} from './common';
import { micrositeLink } from '../public/data.js';
import { CompanyLocationField } from '../location/CompanyLocation.jsx';

const companyStates = ['DRAFT', 'PUBLISHED', 'SUSPENDED'];
const serviceStates = ['DRAFT', 'PUBLISHED', 'HIDDEN'];

export default function CompanyManager({ admin = false }) {
  const base = (admin ? '/admin' : '/panel') + '/empresas';
  return <Routes>
    <Route index element={<CompanyList admin={admin} base={base} />} />
    {!admin && <Route path="nueva" element={<CompanyForm base={base} />} />}
    <Route path=":companyId" element={<CompanyDetail admin={admin} base={base} />} />
    {!admin && <>
      <Route path=":companyId/editar" element={<CompanyForm base={base} />} />
      <Route path=":companyId/servicios/nuevo" element={<ServiceForm base={base} />} />
      <Route path=":companyId/servicios/:serviceId/editar" element={<ServiceForm base={base} />} />
    </>}
    <Route path="*" element={<Navigate replace to={base} />} />
  </Routes>;
}

function CompanyList({ admin, base }) {
  const list = useData('/companies');
  return <>
    <PageHeading title={admin ? 'Empresas y micrositios' : 'Mis empresas y micrositios'}
      description={admin ? 'Revisa las empresas y modera la visibilidad de sus micrositios y servicios.' : 'Publica un micrositio con los datos de tu empresa y su catálogo de servicios.'}>
      {!admin && <Link to={base + '/nueva'} className="btn primary"><Icon name="plus" /> Crear empresa</Link>}
    </PageHeading>
    <Feedback error={list.error} loading={list.loading} />
    {list.data && (list.data.length ? <div className="grid grid-2">
      {list.data.map(company => <article key={company.id} className="panel-card">
        {(company.cover || company.logo) && <img className="dashboard-cover" src={imageUrl(company.cover || company.logo)} alt="" loading="lazy" />}
        <div className="dashboard-company-title">
          <h2>{company.name}</h2><span className="badge">{states[company.state]}</span>
        </div>
        <p className="muted">{admin ? company.owner?.public_name || company.owner?.name : company.district}</p>
        <div className="actions">
          <Link className="btn small" to={base + '/' + company.id}>{admin ? 'Revisar' : 'Gestionar'}</Link>
          {company.state === 'PUBLISHED' && <Link className="btn small ghost" to={micrositeLink(company.slug)}>Ver micrositio <Icon name="external" /></Link>}
        </div>
      </article>)}
    </div> : <div className="empty"><p>{admin ? 'No hay empresas registradas.' : 'Aún no tienes empresas.'}</p></div>)}
  </>;
}

function CompanyDetail({ admin, base }) {
  const { companyId } = useParams();
  const companyPath = '/companies/' + encodeURIComponent(companyId);
  const list = useData(companyPath);
  const services = useData('/services?company_id=' + encodeURIComponent(companyId));
  const navigate = useNavigate();
  const action = useAction(() => { list.reload(); services.reload(); });
  const company = list.data;
  const canEdit = !admin && company?.state !== 'SUSPENDED';
  const companyRoute = base + '/' + companyId;
  async function removeCompany() {
    if (await action.run(companyPath, { method: 'DELETE' }, 'Empresa eliminada.',
      'Se eliminarán la empresa, su micrositio y sus servicios. ¿Continuar?')) navigate(base, { state: { message: 'Empresa eliminada.' } });
  }

  return <>
    <PageHeading title={company?.name || 'Empresa'} description={company?.district}>
      <div className="actions">
        <Link className="btn ghost" to={base}>Volver</Link>
        {company?.state === 'PUBLISHED' && <Link to={micrositeLink(company.slug)} className="btn ghost">Ver micrositio <Icon name="external" /></Link>}
        {company && canEdit && <Link to={companyRoute + '/editar'} className="btn primary"><Icon name="edit" /> Editar empresa</Link>}
      </div>
    </PageHeading>
    <Feedback error={list.error || services.error || action.error} message={action.message} loading={list.loading && !company} />
    {company && <>
      {company.state === 'SUSPENDED' && !admin && <p className="notice">La administración suspendió la empresa. Puedes consultar sus datos y servicios mientras está suspendida.</p>}
      <section className="panel-card">
        {company.cover && <img className="dashboard-cover" src={imageUrl(company.cover)} alt="" />}
        <div className="dashboard-company-title">
          <h2>Micrositio</h2><span className="badge">{states[company.state]}</span>
        </div>
        {admin && <p className="muted">Propietario: {company.owner?.public_name || company.owner?.name || '—'}</p>}
        <p className="dashboard-preserve-lines">{company.description}</p>
        <div className="actions">
          {admin && <StateForm label="Estado del micrositio" current={company.state} options={companyStates} busy={action.busy}
            save={state => action.run(companyPath, { method: 'PUT', body: { state } }, 'Estado del micrositio actualizado.')} />}
          {canEdit && <button type="button" className="btn ghost danger" disabled={action.busy} onClick={removeCompany}>Eliminar empresa</button>}
        </div>
      </section>
      <section className="panel-card">
        <div className="page-heading"><h2>Servicios de la empresa</h2>
          {canEdit && <Link className="btn primary small" to={companyRoute + '/servicios/nuevo'}><Icon name="plus" /> Crear servicio</Link>}
        </div>
        <Feedback loading={services.loading && !services.data} />
        {services.data && <Table labels={['Servicio', 'Categoría', 'Estado', 'Acciones']} empty={!services.data.length}>
          {services.data.map(service => {
            const servicePath = '/services/' + service.id;
            return <tr key={service.id}>
              <td><strong>{service.title}</strong>{service.price != null && <p className="muted">S/ {service.price}</p>}</td>
              <td>{service.category?.name || service.category_name}</td>
              <td><span className="badge">{states[service.state]}</span></td>
              <td><div className="actions">
                {admin && <StateForm label={'Estado de ' + service.title} current={service.state} options={serviceStates} busy={action.busy}
                  save={state => action.run(servicePath, { method: 'PUT', body: { state } }, 'Estado del servicio actualizado.')} />}
                {canEdit && <>
                  <Link className="btn small" to={companyRoute + '/servicios/' + service.id + '/editar'}>Editar</Link>
                  <button type="button" className="btn small ghost danger" disabled={action.busy}
                    onClick={() => action.run(servicePath, { method: 'DELETE' }, 'Servicio eliminado.', deletePrompt)}>Eliminar</button>
                </>}
              </div></td>
            </tr>;
          })}
        </Table>}
      </section>
    </>}
  </>;
}

function StateForm({ label, options, current, busy, save }) {
  return <form className="inline-form" key={current} onSubmit={event => {
    event.preventDefault();
    const state = new FormData(event.currentTarget).get('state');
    if (state !== current) save(state);
  }}>
    <select name="state" defaultValue={current} aria-label={label}>
      {options.map(value => <option key={value} value={value}>{states[value]}</option>)}
    </select>
    <button className="btn ghost small" disabled={busy}>Guardar estado</button>
  </form>;
}

function galleryInput(form, current) {
  const removed = new Set(form.getAll('remove_images[]'));
  const kept = (current?.images || []).filter(item => !removed.has(String(item.id))).map(item => item.id);
  const added = form.getAll('images').filter(file => file.size);
  if (kept.length + added.length > 10) return null;
  form.delete('remove_images[]');
  form.delete('images');
  for (const file of added) form.append('images', file);
  form.set('keep_image_ids', JSON.stringify(kept));
  for (const name of ['logo', 'cover']) if (!form.get(name)?.size) form.delete(name);
  return form;
}

function CompanyForm({ base }) {
  const { companyId } = useParams();
  const path = companyId ? '/companies/' + encodeURIComponent(companyId) : '/companies';
  const item = useData(companyId ? path : null);
  const company = item.data;
  const action = useAction();
  const navigate = useNavigate();
  const back = base + (companyId ? '/' + companyId : '');
  const disabled = company?.state === 'SUSPENDED';

  return <>
    <PageHeading title={companyId ? 'Editar empresa' : 'Crear empresa'} description="Configura los datos, el contacto y las imágenes de tu micrositio.">
      <Link className="btn ghost" to={back}>Volver</Link></PageHeading>
    <Feedback error={item.error || action.error} loading={item.loading} />
    {disabled && <p className="notice">Una empresa suspendida vuelve a ser editable cuando la administración la reactiva.</p>}
    {(!companyId || company) && !disabled && <form className="panel-card" onSubmit={async event => {
      event.preventDefault();
      const form = galleryInput(new FormData(event.currentTarget), company);
      if (!form) {
        event.currentTarget.querySelector('[name=images]').setCustomValidity('La galería admite hasta diez fotos.');
        event.currentTarget.reportValidity();
        return;
      }
      const message = companyId ? 'Empresa actualizada.' : 'Empresa creada.';
      if (await action.run(path, { method: companyId ? 'PUT' : 'POST', body: form }, message)) navigate(back, { state: { message } });
    }} encType="multipart/form-data" aria-busy={action.busy}>
      <div className="form-grid">
        <label className="field">Nombre de la empresa *<input name="name" required maxLength={150} defaultValue={company?.name} /></label>
        <label className="field">Dirección del micrositio<input name="slug" maxLength={100} defaultValue={company?.slug} placeholder="mi-empresa" />
          <small>Identificador del enlace público. Puedes dejarlo vacío al crear la empresa.</small></label>
        <label className="field">Distrito<input name="district" maxLength={100} defaultValue={company?.district ?? 'Cusco'} /></label>
        <label className="field">Dirección<input name="address" maxLength={250} defaultValue={company?.address ?? ''} /></label>
        <label className="field">Enlace de Google Maps
          <input name="google_maps_url" type="url" maxLength={2048} defaultValue={company?.google_maps_url ?? ''}
            placeholder="https://maps.app.goo.gl/…" />
          <small>Pega el enlace que genera Compartir en Google Maps.</small>
        </label>
        <label className="field">WhatsApp<input name="whatsapp" type="tel" maxLength={25} defaultValue={company?.whatsapp ?? ''} placeholder="51 + tus nueve dígitos" />
          <small>Usa el número de la empresa para recibir consultas de fechas y disponibilidad.</small></label>
        <label className="field">Estado<select name="state" defaultValue={company?.state || 'DRAFT'}>
          {companyStates.slice(0, 2).map(state => <option key={state} value={state}>{states[state]}</option>)}
        </select></label>
      </div>
      <label className="field">Descripción<textarea name="description" rows={6} maxLength={10000} defaultValue={company?.description ?? ''} /></label>
      <div className="form-grid">
        <label className="field">Logo<input name="logo" type="file" accept={imageTypes} />
          {company?.logo && <img className="image-preview dashboard-preview" src={imageUrl(company.logo)} alt="Logo actual" />}</label>
        <label className="field">Foto de portada<input name="cover" type="file" accept={imageTypes} />
          {company?.cover && <img className="image-preview dashboard-preview" src={imageUrl(company.cover)} alt="Portada actual" />}</label>
      </div>
      <CompanyLocationField key={company?.id ?? 'new-company'} company={company} />
      <GalleryFields images={company?.images} />
      <div className="actions"><button className="btn primary" disabled={action.busy}>Guardar empresa</button></div>
    </form>}
  </>;
}

function ServiceForm({ base }) {
  const { companyId, serviceId } = useParams();
  const path = serviceId ? '/services/' + encodeURIComponent(serviceId) : '/services';
  const company = useData('/companies/' + encodeURIComponent(companyId));
  const item = useData(serviceId ? path : null);
  const categories = useData('/categories?kind=service');
  const action = useAction();
  const navigate = useNavigate();
  const service = item.data;
  const back = base + '/' + companyId;
  const companyMismatch = service && String(service.company_id) !== companyId;
  const hidden = service?.state === 'HIDDEN';

  return <>
    <PageHeading title={serviceId ? 'Editar servicio de la empresa' : 'Crear servicio de la empresa'} description={company.data?.name}>
      <Link className="btn ghost" to={back}>Volver</Link>
    </PageHeading>
    <Feedback error={item.error || company.error || categories.error || action.error} loading={company.loading || item.loading || categories.loading} />
    {companyMismatch && <p className="notice error" role="alert">El servicio pertenece a otra empresa.</p>}
    {company.data?.state === 'SUSPENDED' && <p className="notice">La empresa está suspendida.</p>}
    {hidden && <p className="notice">La administración ocultó este servicio. Puedes editar sus datos. La administración controla su visibilidad.</p>}
    {company.data && company.data.state !== 'SUSPENDED' && categories.data && (!serviceId || service) && !companyMismatch &&
      <form className="panel-card" onSubmit={async event => {
        event.preventDefault();
        const form = galleryInput(new FormData(event.currentTarget), service);
        if (!form) {
          event.currentTarget.querySelector('[name=images]').setCustomValidity('La galería admite hasta diez fotos.');
          event.currentTarget.reportValidity();
          return;
        }
        form.set('company_id', companyId);
        const message = serviceId ? 'Servicio actualizado.' : 'Servicio creado.';
        if (await action.run(path, { method: serviceId ? 'PUT' : 'POST', body: form }, message)) navigate(back, { state: { message } });
      }} encType="multipart/form-data" aria-busy={action.busy}>
        <div className="form-grid">
          <label className="field">Título *<input name="title" maxLength={150} required defaultValue={service?.title} /></label>
          <label className="field">Identificador del servicio<input name="slug" maxLength={100} defaultValue={service?.slug} placeholder="mi-servicio" /></label>
          <label className="field">Categoría *<select name="category_id" required defaultValue={service?.category_id || ''}>
            <option value="">Seleccionar categoría</option>
            {categories.data.map(category => <option key={category.id} value={category.id}>{category.name}</option>)}
          </select></label>
          <label className="field">Precio (S/)<input name="price" type="number" min="0" max="99999999.99" step="0.01" defaultValue={service?.price ?? ''} /></label>
          {!hidden && <label className="field">Estado<select name="state" defaultValue={service?.state || 'DRAFT'}>
            {serviceStates.slice(0, 2).map(state => <option key={state} value={state}>{states[state]}</option>)}
          </select></label>}
        </div>
        <label className="field">Descripción *<textarea name="description" rows={6} required maxLength={10000} defaultValue={service?.description ?? ''} /></label>
        <GalleryFields images={service?.images} />
        <div className="actions"><button className="btn primary" disabled={action.busy}>Guardar servicio</button></div>
      </form>}
  </>;
}

function GalleryFields({ images = [] }) {
  return <fieldset className="dashboard-gallery">
    <legend>Galería de imágenes</legend>
    <label className="field">Nuevas fotos<input type="file" name="images" accept={imageTypes} multiple
      onChange={event => event.currentTarget.setCustomValidity('')} />
      <small>Hasta diez fotos de 5 MB cada una. Formatos JPG, PNG y WEBP.</small>
    </label>
    {images.length > 0 && <div className="grid grid-3 dashboard-gallery">
      {images.map(item => <label key={item.id}><img className="dashboard-cover" src={imageUrl(item.url)} alt="Foto de la galería" loading="lazy" />
        <input type="checkbox" name="remove_images[]" value={item.id}
          onChange={event => event.currentTarget.form.elements.namedItem('images').setCustomValidity('')} /> Retirar esta foto
      </label>)}
    </div>}
  </fieldset>;
}
