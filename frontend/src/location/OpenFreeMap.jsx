import { useEffect, useRef, useState } from 'react';
import { Map as MapLibreMap, Marker, NavigationControl, setWorkerUrl } from 'maplibre-gl';
import workerUrl from 'maplibre-gl/dist/maplibre-gl-worker.mjs?worker&url';
import 'maplibre-gl/dist/maplibre-gl.css';

setWorkerUrl(workerUrl);

const cuscoCenter = [-71.9785, -13.517];
const styleUrl = 'https://tiles.openfreemap.org/styles/liberty';
const mercatorLatitude = 85.0511288;

function position(longitude, latitude) {
  return [longitude, Math.max(-mercatorLatitude, Math.min(mercatorLatitude, latitude))];
}

function mapPoint(lngLat) {
  const { lat, lng } = lngLat.wrap();
  return { latitude: lat, longitude: lng };
}

export default function OpenFreeMap({ point, label, onPick }) {
  const host = useRef(null);
  const mapRef = useRef(null);
  const markerRef = useRef(null);
  const firstPoint = useRef(point);
  const [status, setStatus] = useState('loading');
  const latitude = point?.latitude;
  const longitude = point?.longitude;

  useEffect(() => {
    const start = firstPoint.current;
    let map;
    try {
      map = new MapLibreMap({
        container: host.current,
        style: styleUrl,
        center: start ? position(start.longitude, start.latitude) : cuscoCenter,
        zoom: start ? 16 : 12,
        scrollZoom: false,
        cooperativeGestures: true,
        dragRotate: false,
        renderWorldCopies: false,
        locale: { 'NavigationControl.ZoomIn': 'Acercar', 'NavigationControl.ZoomOut': 'Alejar' },
      });
    } catch {
      setStatus('unavailable');
      return;
    }
    const marker = new Marker({ color: '#e7b447', draggable: Boolean(onPick) });
    marker.getElement().setAttribute('aria-label', onPick ? 'Marcador de ubicación' : label);
    mapRef.current = map;
    markerRef.current = marker;
    map.addControl(new NavigationControl({ showCompass: false }), 'top-right');
    const timeout = window.setTimeout(() => setStatus('unavailable'), 12000);
    map.once('load', () => {
      window.clearTimeout(timeout);
      setStatus('ready');
    });
    if (onPick) {
      map.on('click', event => onPick(mapPoint(event.lngLat)));
      marker.on('dragend', () => onPick(mapPoint(marker.getLngLat())));
    }
    return () => {
      window.clearTimeout(timeout);
      marker.remove();
      map.remove();
      mapRef.current = null;
      markerRef.current = null;
    };
  }, [label, onPick]);

  useEffect(() => {
    const map = mapRef.current;
    const marker = markerRef.current;
    if (!map || !marker) return;
    if (latitude == null || longitude == null) {
      marker.remove();
      return;
    }
    const coordinates = position(longitude, latitude);
    marker.setLngLat(coordinates);
    if (!marker.getElement().isConnected) marker.addTo(map);
    if (!map.getBounds().contains(coordinates)) map.jumpTo({ center: coordinates, zoom: 16 });
  }, [latitude, longitude, label, onPick]);

  return (
    <div className="company-map">
      <div ref={host} className="company-map-canvas" role="region" aria-label={label} />
      {status !== 'ready' && (
        <p className="company-map-status muted" role="status">
          {status === 'loading' ? 'Cargando mapa…' : 'No se pudo cargar el mapa interactivo.'}
        </p>
      )}
      {onPick && status === 'ready' && (
        <button className="btn small ghost" type="button" onClick={() => onPick(mapPoint(mapRef.current.getCenter()))}>
          Marcar centro del mapa
        </button>
      )}
    </div>
  );
}
