import { Link, useParams, useSearchParams } from 'react-router-dom';
import { CompanyMap, companyPoint, openStreetMapLink } from '../location/CompanyLocation.jsx';
import {
  backgroundPhoto, imageUrl, micrositeLink, searchPath, serviceCatalogPath, useResource,
} from './data.js';
import { companyLocationUrl } from './detail.jsx';
import { Gallery } from './Gallery.jsx';
import { Icon } from './Icon.jsx';
import { CompanyServiceCard, Loading, SearchBar } from './listing.jsx';
import { AssetImage, Missing, Notice, usePageTitle } from './PublicUI.jsx';
import { CurrentWeather } from './weather.jsx';
import './company-showcase.css';

const coverFallback = '/legacy/images/service.jpg';

function MicrositeLink({ company, children, ...props }) {
  return <Link to={micrositeLink(company.slug)} {...props}>{children}</Link>;
}

function HomeCompanyCard({ company }) {
  const serviceCover = company.services?.find(service => service.images?.[0]?.url)?.images[0].url;
  const cover = company.cover || company.images?.[0]?.url || serviceCover;
  const summary = company.description?.trim() || company.services?.[0]?.title;

  return (
    <article className="publication-card home-company-card">
      <div className="card-photo">
        <AssetImage src={cover} alt="" loading="lazy" />
      </div>
      <div className="card-content">
        <div className="company-directory-card-info">
          {company.logo
            ? <AssetImage className="company-directory-logo" src={company.logo} alt="" loading="lazy" />
            : <span className="company-directory-logo" aria-hidden="true"><Icon name="grid" /></span>}
          <div>
            <h3>{company.name}</h3>
            {summary && <p className="company-preview muted">{summary}</p>}
            {company.district && <p className="meta"><Icon name="pin" />{company.district}</p>}
          </div>
        </div>
        <MicrositeLink company={company} className="btn ghost" aria-label={'Ver empresa ' + company.name}>
          Ver empresa <Icon name="arrow" />
        </MicrositeLink>
      </div>
    </article>
  );
}

export function Home() {
  usePageTitle('Encuentra servicios para tu evento en Cusco');
  const [params] = useSearchParams();
  const q = params.get('q')?.trim().slice(0, 120) ?? '';
  const companies = useResource(searchPath('/companies', { view: 'public', has_services: '1', q }));
  const rows = companies.data ?? [];

  return (
    <>
      <section className="hero home-hero home-directory-hero">
        <div className="hero-inner">
          <h1>Encuentra servicios para tu evento <span>en Cusco</span></h1>
          <SearchBar path="/" current={q} placeholder="Busca una empresa o un servicio" label="Buscar empresas o servicios" />
          <div className="home-directory-weather"><CurrentWeather /></div>
        </div>
      </section>
      <section className="container section home-company-directory" aria-labelledby="company-directory-heading">
        <div className="section-heading">
          <h2 id="company-directory-heading">Empresas en Cusco</h2>
          {q && <Link className="gold-link" to="/">Ver todas las empresas</Link>}
        </div>
        {companies.loading && <Loading />}
        <Notice error={companies.error} />
        {!companies.loading && !companies.error && (rows.length ? (
          <div className="grid grid-3">
            {rows.map(company => <HomeCompanyCard key={company.id} company={company} />)}
          </div>
        ) : (
          <div className="panel-card muted">
            {q ? 'No encontramos empresas para esta búsqueda.' : 'Aún no hay empresas con servicios publicados.'}
          </div>
        ))}
      </section>
    </>
  );
}

export function Companies() {
  usePageTitle('Empresas en Cusco');
  const [params] = useSearchParams();
  const q = params.get('q') ?? '';
  const companies = useResource(searchPath('/companies', { view: 'public', q }));
  const rows = companies.data ?? [];

  return (
    <>
      <section className="hero listing-hero">
        <div className="hero-inner">
          <h1>Empresas en Cusco</h1>
          <p>Descubre quién puede ayudarte a organizar tu próxima celebración.</p>
          <SearchBar path="/empresas" current={q} placeholder="Buscar por nombre de empresa" label="Buscar empresas" />
        </div>
      </section>
      <section className="container section">
        <div className="section-heading">
          <h2>Directorio de empresas</h2>
          <Link className="gold-link" to={serviceCatalogPath()}>Ver servicios <Icon name="arrow" /></Link>
        </div>
        {companies.loading && <Loading />}
        {companies.error && <Notice error={companies.error} />}
        {!companies.loading && !companies.error && (rows.length ? (
          <div className="grid grid-3">
            {rows.map(company => (
              <article className="publication-card" key={company.id}>
                <div className="card-photo">
                  <MicrositeLink company={company}>
                    <AssetImage src={company.cover ?? company.logo} fallback={coverFallback} alt={company.name} loading="lazy" />
                  </MicrositeLink>
                </div>
                <div className="card-content">
                  <h3><MicrositeLink company={company}>{company.name}</MicrositeLink></h3>
                  {company.district && <p className="meta"><Icon name="pin" />{company.district}</p>}
                  {company.description && <p className="company-preview muted">{company.description}</p>}
                  <MicrositeLink company={company} className="btn ghost">Ver micrositio <Icon name="arrow" /></MicrositeLink>
                </div>
              </article>
            ))}
          </div>
        ) : (
          <div className="empty panel-card">
            <Icon name="grid" /><h3>{q ? 'No encontramos empresas para esta búsqueda.' : 'Todavía no hay empresas publicadas.'}</h3>
            {q && <Link className="btn ghost" to="/empresas">Ver todas las empresas</Link>}
          </div>
        ))}
      </section>
    </>
  );
}

export function Microsite() {
  const { slug } = useParams();
  const resource = useResource('/microsites/' + encodeURIComponent(slug));
  const company = resource.data;
  usePageTitle(company?.name || 'Micrositio');
  if (resource.loading) return <section className="container section"><Loading /></section>;
  if (resource.error?.status === 404 || (!resource.error && !company)) {
    return <Missing to="/empresas" linkLabel="Explorar empresas">Este micrositio no está disponible.</Missing>;
  }
  if (resource.error) return <section className="container section"><Notice error={resource.error} /></section>;

  const photo = imageUrl(company.cover, coverFallback);
  const point = companyPoint(company);
  const mapQuery = point ? [point.latitude, point.longitude].join(',')
    : company.address && [company.address, company.district, 'Cusco', 'Perú'].filter(Boolean).join(', ');
  const map = companyLocationUrl(company.google_maps_url) || companyLocationUrl(company.address)
    || (mapQuery && searchPath('https://www.google.com/maps/search/', { api: 1, query: mapQuery }));
  const digits = String(company.whatsapp || '').replace(/\D/g, '');
  const number = digits.length === 9 ? '51' + digits : digits;
  const services = company.services ?? [];

  return (
    <div className="company-page">
      <section className="company-cover" style={{ '--company-cover': backgroundPhoto(photo, coverFallback) }}>
        <div className="container">
          <Link className="back-link" to="/empresas"><Icon name="arrow-left" />Volver a empresas</Link>
          <div className="company-hero">
            {company.logo && <AssetImage className="avatar huge company-logo" src={company.logo} alt="" />}
            <div>
              <h1>{company.name}</h1>
              {company.district && <p className="meta"><Icon name="pin" />{company.district}</p>}
              {company.description && <p className="company-intro preserve-breaks">{company.description}</p>}
              <div className="actions">
                {/^[1-9]\d{7,14}$/.test(number) && (
                  <a className="btn primary" href={'https://wa.me/' + number} target="_blank" rel="noopener noreferrer">
                    <Icon name="message" />Contactar por WhatsApp
                  </a>
                )}
                {map && <a className="btn ghost" href={map} target="_blank" rel="noopener noreferrer">Ver ubicación <Icon name="external" /></a>}
              </div>
            </div>
          </div>
        </div>
      </section>
      <section className="container section company-section">
        <div className="section-heading"><h2>Nuestros servicios</h2></div>
        {services.length
          ? <div className="grid grid-3">{services.map(service => (
            <CompanyServiceCard key={service.id} anchorId={'servicio-' + service.id} service={{
              ...service, origin: 'company', company_slug: company.slug, company_name: company.name,
              district: company.district, price_from: service.price,
            }} />
          ))}</div>
          : <p className="muted">La empresa aún no tiene servicios publicados.</p>}
      </section>
      <Gallery className="container section company-section" images={company.images} title="Galería de la empresa" subject={company.name} />
      {point && (
        <section id="ubicacion" className="container section company-section company-location" aria-labelledby="company-location-title">
          <div className="section-heading"><h2 id="company-location-title">Ubicación</h2></div>
          <CompanyMap key={company.slug} point={point} label={'Ubicación de ' + company.name} />
          <a className="btn ghost" href={openStreetMapLink(point)} target="_blank" rel="noopener noreferrer">
            Abrir ubicación <Icon name="external" />
          </a>
        </section>
      )}
    </div>
  );
}
