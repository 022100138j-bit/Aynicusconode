import { useState } from 'react';
import { Link, useParams } from 'react-router-dom';
import { externalUrl, micrositeLink, companyPrice, serviceCatalogPath, useResource } from './data.js';
import { Gallery } from './Gallery.jsx';
import { Icon } from './Icon.jsx';
import { FavoriteButton, Loading } from './listing.jsx';
import { AssetImage, Missing, Notice, usePageTitle } from './PublicUI.jsx';

function ExternalLink({ href, children, ...props }) {
  return <a href={href} target="_blank" rel="noopener noreferrer" {...props}>{children}</a>;
}

function Share({ children, className, title, onMessage }) {
  async function share() {
    try {
      if (navigator.share) {
        await navigator.share({ title, url: location.href });
      } else if (navigator.clipboard) {
        await navigator.clipboard.writeText(location.href);
        onMessage('Enlace copiado.');
      } else {
        onMessage('Copia el enlace desde la barra de direcciones.');
      }
    } catch (error) {
      if (error.name !== 'AbortError') onMessage('Copia el enlace desde la barra de direcciones.');
    }
  }

  return <button className={className} type="button" onClick={share}><Icon name="share" />{children}</button>;
}

export function companyLocationUrl(address) {
  const href = externalUrl(address);
  if (!href) return null;
  const url = new URL(href);
  if (url.protocol !== 'https:' || url.port) return null;
  if (['maps.app.goo.gl', 'maps.google.com', 'maps.google.com.pe'].includes(url.hostname)) return url.href;
  const mapPath = /^\/maps(?:\/|$)/.test(url.pathname);
  const mapHosts = ['goo.gl', 'google.com', 'www.google.com', 'google.com.pe', 'www.google.com.pe'];
  return mapPath && mapHosts.includes(url.hostname) ? url.href : null;
}

export function CompanyServiceDetail() {
  const { companySlug, serviceSlug } = useParams();
  const [feedback, setFeedback] = useState(null);
  const endpoint = '/microsites/' + encodeURIComponent(companySlug) + '/services/' + encodeURIComponent(serviceSlug);
  const detail = useResource(endpoint);
  const service = detail.data;
  usePageTitle(service?.title || 'Servicio');
  if (detail.loading) return <section className="container section"><Loading /></section>;
  if (detail.error?.status === 404 || (!detail.error && !service)) {
    return <Missing to={serviceCatalogPath()} linkLabel="Explorar servicios">Este servicio no está disponible.</Missing>;
  }
  if (detail.error) return <section className="container section"><Notice error={detail.error} /></section>;

  const companyPath = micrositeLink(service.company_slug);
  const map = companyLocationUrl(service.address);
  const address = map ? null : service.address;
  return (
    <section className="container section company-service-page">
      <Link className="gold-link" to={serviceCatalogPath()}><Icon name="arrow-left" />Volver a servicios</Link>
      <h1>{service.title}</h1>
      <p className="company-service-byline muted">
        <Link to={companyPath}>{service.company_name}</Link>
        {service.district && <> · {service.district}</>}
      </p>
      <div className="company-service-layout">
        <AssetImage className="company-service-cover" src={service.image} fallback="/legacy/images/service.jpg" alt={service.title} />
        <aside className="panel-card company-service-contact">
          <h2>{service.company_name}</h2>
          {service.district && <p className="meta"><Icon name="pin" />{service.district}</p>}
          {address && <p className="muted">{address}</p>}
          {map && <ExternalLink className="gold-link" href={map}>Ver ubicación en Google Maps <Icon name="external" /></ExternalLink>}
          {service.price_from != null && <strong className="price">{companyPrice(service.price_from)}</strong>}
          {service.whatsapp && (
            <ExternalLink className="btn primary" href={'/api' + endpoint + '/outbound/whatsapp'}>
              <Icon name="message" />Consultar por WhatsApp
            </ExternalLink>
          )}
          <Link className="btn ghost" to={companyPath}>Ver micrositio</Link>
          <FavoriteButton publication={service} full />
          <Share className="btn ghost full" title={service.title} onMessage={message => setFeedback({ endpoint, message })}>
            Compartir servicio
          </Share>
          <Notice>{feedback?.endpoint === endpoint && feedback.message}</Notice>
        </aside>
        <div className="company-service-content">
          <section className="detail-section">
            <h2>Sobre el servicio</h2>
            <div className="prose preserve-breaks">{service.description}</div>
          </section>
        </div>
      </div>
      <Gallery className="service-photo-gallery" images={service.images} title="Galería del servicio" subject={service.title} />
    </section>
  );
}
