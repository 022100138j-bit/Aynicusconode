import { useEffect, useState } from 'react';

export async function api(path, { body, headers, withMeta = false, ...options } = {}) {
  const requestHeaders = new Headers(headers);
  requestHeaders.set('Accept', 'application/json');
  let requestBody = body;
  if (body != null && !(body instanceof FormData)) {
    requestHeaders.set('Content-Type', 'application/json');
    requestBody = JSON.stringify(body);
  }
  const response = await fetch('/api' + path, {
    credentials: 'same-origin',
    ...options,
    headers: requestHeaders,
    body: requestBody,
  });
  if (response.status === 204) return null;
  const payload = await response.json().catch(() => null);
  if (!response.ok || !payload) {
    const error = new Error(payload?.error || 'No se pudo completar la consulta. Inténtalo de nuevo.');
    error.status = response.status;
    throw error;
  }
  return withMeta ? payload : payload.data ?? null;
}

export function useResource(path, revision = 0, withMeta = false) {
  const key = path && path + '|' + revision;
  const [result, setResult] = useState(null);
  useEffect(() => {
    if (!path) return;
    const controller = new AbortController();
    api(path, { signal: controller.signal, withMeta }).then(
      data => {
        if (!controller.signal.aborted) setResult({ key, data });
      },
      error => {
        if (!controller.signal.aborted) setResult({ key, error });
      }
    );
    return () => controller.abort();
  }, [key, path, withMeta]);
  return result?.key === key ? result : { loading: Boolean(path) };
}

export function imageUrl(value, fallback = '/legacy/images/placeholder.svg') {
  if (!value) return fallback;
  if (/^https?:\/\//i.test(value)) {
    try {
      const url = new URL(value);
      if (!url.username && !url.password) return url.href;
    } catch {
      return fallback;
    }
  }
  if (!value.includes('..') && /^\/?(?:assets|legacy|uploads)\/[\w./ -]+\.(?:png|jpe?g|webp|svg)$/i.test(value)) {
    return '/' + value.replace(/^\//, '').replace(/^assets\//, 'legacy/');
  }
  return fallback;
}

export function backgroundPhoto(photo, fallback) {
  const layer = source => 'url(' + JSON.stringify(source) + ')';
  return photo === fallback ? layer(photo) : layer(photo) + ', ' + layer(fallback);
}

export function externalUrl(value) {
  if (!value) return null;
  try {
    const url = new URL(value);
    if (['https:', 'http:'].includes(url.protocol) && !url.username && !url.password) return url.href;
  } catch {
    return null;
  }
  return null;
}

const publicationDate = new Intl.DateTimeFormat('es-PE', {
  timeZone: 'America/Lima', year: 'numeric', month: 'numeric', day: 'numeric',
  hour: '2-digit', minute: '2-digit', hourCycle: 'h23',
});

const months = ['ene', 'feb', 'mar', 'abr', 'may', 'jun', 'jul', 'ago', 'sep', 'oct', 'nov', 'dic'];

export function dateLabel(value) {
  const date = new Date(value ?? '');
  if (!Number.isFinite(date.getTime())) return '';
  const parts = Object.fromEntries(publicationDate.formatToParts(date).map(part => [part.type, part.value]));
  return parts.day + ' ' + months[Number(parts.month) - 1] + ' ' + parts.year + ' · ' + parts.hour + ':' + parts.minute;
}

const amounts = new Intl.NumberFormat('en-US', { minimumFractionDigits: 2, maximumFractionDigits: 2 });

export function companyPrice(price) {
  return price == null ? 'Solicitar cotización' : 'S/ ' + amounts.format(Number(price));
}

export function companyServiceLink(companySlug, serviceSlug) {
  return micrositeLink(companySlug) + '/servicios/' + encodeURIComponent(serviceSlug);
}

export function micrositeLink(slug) {
  return '/micrositios/' + encodeURIComponent(slug);
}

export function publicationLink(publication) {
  if (publication.origin === 'company') return companyServiceLink(publication.company_slug, publication.slug);
  return null;
}

export function serviceCatalogPath(values = {}) {
  return searchPath('/servicios', values);
}

export function favoriteKey(publication) {
  return (publication.origin === 'company' ? 'company:' : 'publication:') + publication.id;
}

export function searchPath(path, values) {
  const query = new URLSearchParams();
  for (const [name, value] of Object.entries(values)) {
    if (value !== undefined && value !== null && value !== '') query.set(name, value);
  }
  return query.size ? path + '?' + query : path;
}

export function localReturn(value, fallback = '/panel') {
  if (typeof value !== 'string' || !value.startsWith('/') || value.startsWith('//') || value.includes('\\')) return fallback;
  try {
    const url = new URL(value, location.origin);
    return url.origin === location.origin ? url.pathname + url.search + url.hash : fallback;
  } catch {
    return fallback;
  }
}
