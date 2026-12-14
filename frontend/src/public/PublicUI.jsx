import { createContext, useContext, useEffect } from 'react';
import { Link } from 'react-router-dom';
import { imageUrl } from './data.js';

export const PublicSession = createContext(null);

export function usePublicSession() {
  return useContext(PublicSession);
}

export function usePageTitle(title) {
  useEffect(() => {
    document.title = title + ' · Ayni Cusco';
  }, [title]);
}

export function Notice({ error, children }) {
  if (error) return <p className="notice error" role="alert">{error.message || error}</p>;
  if (children) return <p className="notice" role="status">{children}</p>;
  return null;
}

export function Missing({ children = 'Esta página no está disponible.', to = '/servicios', linkLabel = 'Explorar servicios' }) {
  usePageTitle('No disponible');
  return (
    <section className="container section empty">
      <h1>{children}</h1>
      <p>Puede que se haya retirado o que el enlace haya cambiado.</p>
      <Link className="btn primary" to={to}>{linkLabel}</Link>
    </section>
  );
}

export function AssetImage({ src, fallback = '/legacy/images/placeholder.svg', ...props }) {
  return <img
    {...props} src={imageUrl(src, fallback)}
    onError={event => {
      const picture = event.currentTarget;
      if (picture.getAttribute('src') !== fallback) picture.src = fallback;
    }}
  />;
}
