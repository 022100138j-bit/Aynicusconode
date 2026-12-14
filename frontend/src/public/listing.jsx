import { Link, Navigate, useLocation, useNavigate, useParams, useSearchParams } from 'react-router-dom';
import { Icon } from './Icon.jsx';
import {
  favoriteKey, companyPrice, publicationLink, searchPath, serviceCatalogPath, useResource,
} from './data.js';
import { AssetImage, Missing, Notice, usePageTitle, usePublicSession } from './PublicUI.jsx';

export function FavoriteButton({ publication, full = false }) {
  const { user, session, favoriteIds, pendingIds, favorites, toggleFavorite } = usePublicSession();
  const location = useLocation();
  const navigate = useNavigate();
  const key = favoriteKey(publication);
  const company = publication.origin === 'company';
  const saved = user && favorites.loading && publication.saved != null ? publication.saved : favoriteIds.has(key);
  const label = company ? (saved ? 'Quitar Me gusta' : 'Me gusta')
    : (saved ? 'Quitar de favoritos' : 'Guardar en favoritos');
  const buttonStyle = full ? 'btn ghost full' : 'icon-btn' + (saved ? ' saved' : '');
  function click() {
    if (!user) {
      navigate(searchPath('/ingresar', { return: location.pathname + location.search + location.hash }));
      return;
    }
    toggleFavorite(publication);
  }

  const button = (
    <button
      className={buttonStyle + (company ? ' service-like-button' : '')}
      type="button"
      aria-label={label}
      title={label}
      aria-pressed={saved}
      disabled={session.loading || favorites.loading || pendingIds.has(key)}
      onClick={click}
    ><Icon name="heart" />{full && label}</button>
  );
  return full ? button : <div className="favorite-form" data-saved={saved ? '1' : '0'}>{button}</div>;
}

export function CompanyServiceCard({ service, anchorId }) {
  const href = publicationLink(service);
  return (
    <article className="publication-card catalog-service-card" id={anchorId}>
      <div className="card-photo">
        <Link to={href}><AssetImage src={service.image} alt={service.title} loading="lazy" /></Link>
        <FavoriteButton publication={service} />
      </div>
      <div className="card-content">
        <h3><Link to={href}>{service.title}</Link></h3>
        <p className="catalog-company">{service.company_name}</p>
        {service.district && <p className="meta"><Icon name="pin" />{service.district}</p>}
        <strong className="price">{companyPrice(service.price_from)}</strong>
        <Link className="btn ghost" to={href}>Ver servicio <Icon name="arrow" /></Link>
      </div>
    </article>
  );
}

export function PublicationCard({ publication: p }) {
  if (p.origin === 'company') return <CompanyServiceCard service={p} />;
  const place = p.venue || p.district;
  return (
    <article className="publication-card">
      <div className="card-photo">
        <AssetImage src={p.image} alt={p.title} loading="lazy" />
        {p.category_name && <span className="photo-label">{p.category_name}</span>}
        <FavoriteButton publication={p} />
      </div>
      <div className="card-content">
        <h3>{p.title}</h3>
        {place && <p className="meta"><Icon name="pin" />{place}</p>}
        <p className="muted">Servicio archivado</p>
      </div>
    </article>
  );
}

export function PublicationGrid({ rows }) {
  return (
    <div className="grid grid-3">
      {rows.map(p => <PublicationCard key={favoriteKey(p)} publication={p} />)}
    </div>
  );
}

export function SearchBar({ path, current = '', placeholder, label = 'Buscar' }) {
  const navigate = useNavigate();
  return (
    <form className="search-bar" onSubmit={event => {
      event.preventDefault();
      const q = String(new FormData(event.currentTarget).get('q')).trim();
      navigate(searchPath(path, { q }));
    }}>
      <label className="search-field">
        <Icon name="search" /><span className="sr-only">{label}</span>
        <input key={current} name="q" defaultValue={current} placeholder={placeholder} maxLength={120} />
      </label>
      <button className="btn primary">Buscar</button>
    </form>
  );
}

export function Loading() {
  return <p className="muted" role="status">Cargando…</p>;
}

function idParam(value) {
  return /^[1-9]\d{0,9}$/.test(value || '') && Number(value) <= 4294967295 ? value : '';
}

function pageParam(query) {
  return Math.min(1000000, Math.max(1, Number.parseInt(query.get('page') ?? '1', 10) || 1));
}

function districtValues(values, selected) {
  return Array.from(new Set((values ?? []).map(item => item?.district ?? item).concat(selected).filter(Boolean)));
}

function Pagination({ meta, to }) {
  const page = meta?.page ?? 1;
  const pages = meta?.pages ?? 1;
  if (pages <= 1) return null;
  const left = Math.max(1, page - 2);
  const right = Math.min(pages, page + 2);
  return (
    <nav className="pagination" aria-label="Páginas">
      {Array.from({ length: right - left + 1 }, (_, index) => left + index).map(number => (
        <Link key={number} className={'btn small ' + (number === page ? 'primary' : 'ghost')} to={to(number)}
          aria-current={number === page ? 'page' : undefined}>{number}</Link>
      ))}
    </nav>
  );
}

function FilterSearch({ current, placeholder }) {
  return (
    <label className="discovery-search">
      <Icon name="search" /><span className="sr-only">{placeholder}</span>
      <input key={current} name="q" defaultValue={current} placeholder={placeholder} maxLength={120} />
    </label>
  );
}

function DistrictSelect({ label, current, districts }) {
  return (
    <label>
      <span className="sr-only">{label}</span>
      <select name="district" defaultValue={current} key={current + '|' + districts.length}>
        <option value="">{label}</option>
        {districts.map(district => <option key={district} value={district}>{district}</option>)}
      </select>
    </label>
  );
}

function ServiceFilters({ filters, districts }) {
  const navigate = useNavigate();
  return (
    <form className="discovery-filters service-filter-form" onSubmit={event => {
      event.preventDefault();
      const { q, district } = Object.fromEntries(new FormData(event.currentTarget));
      navigate(serviceCatalogPath({ q: q.trim(), cat: filters.cat, district }));
    }}>
      <FilterSearch current={filters.q} placeholder="¿Qué servicio necesitas?" />
      <DistrictSelect label="Distrito de la empresa" current={filters.district} districts={districts} />
      <button className="btn primary">Buscar</button>
    </form>
  );
}

function ServiceCategories({ categories, filters }) {
  if (!categories.length) return null;
  return (
    <section className="service-category-section" aria-labelledby="service-categories-heading">
      <div className="section-heading">
        <h2 id="service-categories-heading">Explora por categoría</h2>
        {filters.cat && (
          <Link className="gold-link" to={serviceCatalogPath({ ...filters, cat: '' })}>Quitar categoría</Link>
        )}
      </div>
      <div className="category-grid service-categories">
        {categories.map(category => {
          const selected = String(category.id) === filters.cat;
          return (
            <Link key={category.id} to={serviceCatalogPath({ ...filters, cat: category.id })}
              className={'category-tile' + (selected ? ' selected' : '')} aria-current={selected ? 'true' : undefined}>
              <AssetImage src={category.image} fallback="/legacy/images/service.jpg" alt="" loading="lazy" />
              <span>{category.name}</span>
            </Link>
          );
        })}
      </div>
    </section>
  );
}

export function Services() {
  usePageTitle('Servicios para eventos en Cusco');
  const [query] = useSearchParams();
  const categories = useResource('/categories?kind=service');
  const filters = {
    q: query.get('q') ?? '',
    cat: idParam(query.get('cat') || query.get('category_id')),
    district: query.get('district') ?? '',
  };
  const result = useResource(searchPath('/publications', {
    kind: 'service', q: filters.q, category_id: filters.cat, district: filters.district, page: pageParam(query), size: 8,
  }), 0, true);
  const rows = (result.data?.data ?? []).filter(service => service.origin === 'company');
  const meta = result.data?.meta;
  const districts = districtValues(meta?.districts, filters.district);
  const hasFilters = Object.values(filters).some(Boolean);

  return (
    <>
      <section className="hero listing-hero">
        <div className="hero-inner">
          <h1>Servicios para eventos en Cusco</h1>
          <p>Encuentra proveedores para tu próxima celebración.</p>
        </div>
      </section>
      <section className="container section service-catalog" aria-labelledby="service-heading">
        <ServiceFilters filters={filters} districts={districts} />
        <ServiceCategories categories={categories.data ?? []} filters={filters} />
        <div className="section-heading">
          <h2 id="service-heading">Servicios disponibles</h2>
          {hasFilters && <Link className="gold-link" to={serviceCatalogPath()}>Limpiar filtros</Link>}
        </div>
        <Notice error={categories.error} />
        {result.loading && <Loading />}
        <Notice error={result.error} />
        {!result.loading && !result.error && (rows.length ? (
          <PublicationGrid rows={rows} />
        ) : (
          <div className="empty panel-card">
            <Icon name="grid" />
            <h3>{hasFilters ? 'No encontramos servicios con estos filtros.' : 'Aún no hay servicios publicados.'}</h3>
          </div>
        ))}
        <Pagination meta={meta} to={value => serviceCatalogPath({ ...filters, page: value })} />
      </section>
    </>
  );
}

export function Favorites() {
  usePageTitle('Mis favoritos');
  const location = useLocation();
  const { user, session, favoriteRows: rows, favorites } = usePublicSession();
  if (!user && !session.loading && !session.error) {
    return <Navigate replace to={searchPath('/ingresar', { return: location.pathname + location.search })} />;
  }
  return (
    <section className="container section">
      <div className="page-heading"><div><h1>Mis favoritos</h1><p className="muted">Los servicios que quieres volver a encontrar.</p></div></div>
      {(session.loading || favorites.loading) && <Loading />}
      <Notice error={session.error || favorites.error} />
      {!!rows.length && <PublicationGrid rows={rows} />}
      {!session.loading && !favorites.loading && !session.error && !favorites.error && !rows.length && (
        <div className="empty panel-card">
          <Icon name="heart" /><h2>Guarda lo que te interesa.</h2><p>Usa el corazón de un servicio para encontrarlo aquí.</p>
          <Link className="btn primary" to={serviceCatalogPath()}>Explorar servicios</Link>
        </div>
      )}
    </section>
  );
}

export function PublicProfile() {
  const { id } = useParams();
  const profile = useResource(/^\d+$/.test(id) ? '/users/' + id : null);
  const owner = profile.data?.user ?? profile.data;
  const name = owner?.public_name || owner?.name;
  usePageTitle(name || 'Perfil de proveedor');
  if (profile.loading) return <div className="container section"><Loading /></div>;
  if (profile.error?.status === 404 || !profile.error && !owner) return <Missing>Este perfil no está disponible.</Missing>;
  if (profile.error) return <section className="container section"><Notice error={profile.error} /></section>;

  return (
    <>
      <section className="profile-cover">
        <div className="container">
          {owner.avatar ? <AssetImage className="avatar huge" src={owner.avatar} alt={'Foto de ' + name} /> : <span className="avatar huge">{Array.from(name ?? '?')[0]}</span>}
          <div><p className="eyebrow">PROVEEDOR EN AYNI CUSCO</p><h1>{name}</h1><p className="meta"><Icon name="pin" />{owner.district ? owner.district + ', ' : ''}Cusco</p></div>
        </div>
      </section>
      <div className="container section">
        <div className="panel-card prose preserve-breaks">{owner.bio || 'Proveedor de servicios para celebraciones en Cusco.'}</div>
      </div>
    </>
  );
}

export function About() {
  usePageTitle('Sobre nosotros');
  return (
    <>
      <section className="hero listing-hero"><div className="hero-inner">
        <p className="eyebrow">DESCUBRIR · CONECTAR · CELEBRAR</p><h1>Nos une Cusco.</h1>
        <p>Encuentra empresas locales para organizar tu celebración.</p>
      </div></section>
      <section className="container section about-content">
        <div><h2>La ciudad tiene mucho por compartir.</h2><p>Ayni Cusco reúne empresas que ofrecen servicios para celebraciones en Cusco. Consulta sus catálogos, guarda los servicios que te interesan y comunícate con los proveedores para cotizar.</p></div>
        <div className="panel-card">
          <h2>Publica tus servicios</h2>
          <p>Los proveedores aprobados administran sus micrositios y publican los servicios de sus empresas.</p>
          <p className="muted">Las contrataciones se coordinan directamente con el proveedor.</p>
          <Link className="btn primary" to="/registro">Ser parte de Ayni Cusco</Link>
        </div>
      </section>
    </>
  );
}

export function Credits() {
  usePageTitle('Créditos visuales');
  return (
    <section className="container section">
      <div className="page-heading"><h1>Créditos visuales</h1></div>
      <div className="panel-card">
        <h2>Fotografía cultural</h2>
        <p>McKay Savage, <em>Peru - Cusco 081 - traditional Andean dance fiesta</em>, 24 de abril de 2012.</p>
        <p><a href="https://commons.wikimedia.org/wiki/File:Peru_-_Cusco_081_-_traditional_Andean_dance_fiesta_(7143123755).jpg" target="_blank" rel="noopener noreferrer">Fuente: Wikimedia Commons</a> · <a href="https://creativecommons.org/licenses/by/2.0/" target="_blank" rel="noopener noreferrer">Licencia CC BY 2.0</a>.</p>
        <p className="muted">La imagen se presenta con encuadre adaptable y una capa oscura en algunas tarjetas.</p>
        <h2>Otras fotografías y tipografía</h2>
        <p>Fotografías decorativas de Unsplash. La relación de recursos está incluida en el README del proyecto. Cada organizador es responsable de sus propias imágenes.</p>
        <p>Tipografía Manrope, distribuida con su licencia SIL Open Font License. Identidad gráfica basada en los logotipos proporcionados por Ayni Cusco.</p>
      </div>
    </section>
  );
}
