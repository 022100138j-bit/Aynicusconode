import { Component, lazy, Suspense, useCallback, useState } from 'react';
import './company-location.css';

const OpenFreeMap = lazy(() => import('./OpenFreeMap.jsx'));

class MapErrorBoundary extends Component {
  state = { failed: false };

  static getDerivedStateFromError() {
    return { failed: true };
  }

  render() {
    if (this.state.failed) {
      return <p className="company-map-placeholder muted" role="alert">No se pudo cargar el mapa interactivo.</p>;
    }
    return this.props.children;
  }
}

export function companyPoint({ latitude, longitude } = {}) {
  if (latitude == null || longitude == null || String(latitude).trim() === '' || String(longitude).trim() === '') {
    return null;
  }
  const lat = Number(latitude);
  const lng = Number(longitude);
  if (!Number.isFinite(lat) || Math.abs(lat) > 90 || !Number.isFinite(lng) || Math.abs(lng) > 180) return null;
  return { latitude: lat, longitude: lng };
}

export function openStreetMapLink({ latitude, longitude }) {
  const query = new URLSearchParams({ mlat: latitude, mlon: longitude });
  return 'https://www.openstreetmap.org/?' + query + '#map=17/' + latitude + '/' + longitude;
}

export function CompanyMap(props) {
  return (
    <MapErrorBoundary>
      <Suspense fallback={<p className="company-map-placeholder muted" role="status">Cargando mapa…</p>}>
        <OpenFreeMap {...props} />
      </Suspense>
    </MapErrorBoundary>
  );
}

export function CompanyLocationField({ company }) {
  const [coordinates, setCoordinates] = useState(() => ({
    latitude: company?.latitude ?? '',
    longitude: company?.longitude ?? '',
  }));
  const [editing, setEditing] = useState(false);
  const point = companyPoint(coordinates);
  const pickPoint = useCallback(({ latitude, longitude }) => {
    setCoordinates({ latitude: latitude.toFixed(7), longitude: longitude.toFixed(7) });
  }, []);

  return (
    <fieldset className="company-location-field">
      <legend>Ubicación en el mapa</legend>
      <p className="muted" role="status">
        {point ? 'Hay un punto marcado. Guarda la empresa para publicar la ubicación.' : 'Marca el local que quieres mostrar en el micrositio.'}
      </p>
      <div className="actions company-location-actions">
        <button className="btn ghost" type="button" aria-expanded={editing} onClick={() => setEditing(value => !value)}>
          {editing ? 'Cerrar selector' : point ? 'Editar ubicación' : 'Marcar ubicación'}
        </button>
        {point && (
          <button className="btn ghost" type="button" onClick={() => setCoordinates({ latitude: '', longitude: '' })}>
            Quitar ubicación
          </button>
        )}
      </div>
      {editing ? (
        <div className="company-location-picker">
          <p className="muted">Pulsa sobre tu local en el mapa. Puedes arrastrar el marcador para ajustar el punto.</p>
          <CompanyMap point={point} onPick={pickPoint} label="Selector de ubicación de la empresa" />
        </div>
      ) : null}
      <details className="company-location-coordinates">
        <summary>Ingresar coordenadas</summary>
        <div className="form-grid">
          <label className="field">Latitud
            <input name="latitude" type="number" inputMode="decimal" min={-90} max={90} step="any"
              value={coordinates.latitude} onChange={event => {
                const latitude = event.target.value;
                setCoordinates(value => ({ ...value, latitude }));
              }} />
          </label>
          <label className="field">Longitud
            <input name="longitude" type="number" inputMode="decimal" min={-180} max={180} step="any"
              value={coordinates.longitude} onChange={event => {
                const longitude = event.target.value;
                setCoordinates(value => ({ ...value, longitude }));
              }} />
          </label>
        </div>
      </details>
    </fieldset>
  );
}
