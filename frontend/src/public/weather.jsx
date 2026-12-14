import { useEffect, useState } from 'react';
import { Icon } from './Icon.jsx';
import { useResource } from './data.js';

const timeZone = 'America/Lima';
const dateFormat = new Intl.DateTimeFormat('es-PE', { timeZone, day: 'numeric', month: 'long', year: 'numeric' });
const timeFormat = new Intl.DateTimeFormat('es-PE', { timeZone, hourCycle: 'h23', hour: '2-digit', minute: '2-digit', second: '2-digit' });
const numbers = new Intl.NumberFormat('es-PE', { maximumFractionDigits: 1 });

const descriptions = {
  0: ['Despejado', 'sun'], 1: ['Mayormente despejado', 'sun'],
  2: ['Parcialmente nublado', 'cloud'], 3: ['Nublado', 'cloud'],
  45: ['Niebla', 'fog'], 48: ['Niebla con escarcha', 'fog'],
  51: ['Llovizna ligera', 'rain'], 53: ['Llovizna moderada', 'rain'], 55: ['Llovizna intensa', 'rain'],
  56: ['Llovizna helada ligera', 'rain'], 57: ['Llovizna helada intensa', 'rain'],
  61: ['Lluvia ligera', 'rain'], 63: ['Lluvia moderada', 'rain'], 65: ['Lluvia intensa', 'rain'],
  66: ['Lluvia helada ligera', 'rain'], 67: ['Lluvia helada intensa', 'rain'],
  71: ['Nevada ligera', 'snow'], 73: ['Nevada moderada', 'snow'], 75: ['Nevada intensa', 'snow'], 77: ['Granos de nieve', 'snow'],
  80: ['Chubascos ligeros', 'rain'], 81: ['Chubascos moderados', 'rain'], 82: ['Chubascos intensos', 'rain'],
  85: ['Chubascos de nieve ligeros', 'snow'], 86: ['Chubascos de nieve intensos', 'snow'],
  95: ['Tormenta', 'storm'], 96: ['Tormenta con granizo ligero', 'storm'], 99: ['Tormenta con granizo intenso', 'storm'],
};

function measure(value, unit) {
  return Number.isFinite(value) ? numbers.format(value) + unit : '—';
}

function lagMessage(payload) {
  if (payload?.status !== 'cached_fallback') return '';
  return ' No se pudo actualizar. Se muestra la última consulta disponible.';
}

function useWeather() {
  const [revision, setRevision] = useState(0);
  useEffect(() => {
    const refresh = () => setRevision(value => value + 1);
    const visible = () => {
      if (!document.hidden) refresh();
    };
    const timer = window.setInterval(refresh, 300000);
    document.addEventListener('visibilitychange', visible);
    return () => {
      window.clearInterval(timer);
      document.removeEventListener('visibilitychange', visible);
    };
  }, []);
  return useResource('/weather', revision);
}

function CuscoClock({ serverNow }) {
  const [now, setNow] = useState(Date.now);
  useEffect(() => {
    const initial = Number.isFinite(serverNow) ? serverNow * 1000 : Date.now();
    const received = performance.now();
    function tick() {
      setNow(initial + performance.now() - received);
    }
    tick();
    const timer = window.setInterval(tick, 1000);
    return () => window.clearInterval(timer);
  }, [serverNow]);

  const date = new Date(now);
  return <time className="cusco-clock" dateTime={date.toISOString()} title="Hora local de Cusco, America/Lima">{dateFormat.format(date)} · {timeFormat.format(date)} · Cusco</time>;
}

export function CurrentWeather() {
  const { data: payload, loading } = useWeather();
  const current = payload?.current;
  const [label, icon] = descriptions[current?.code] ?? ['Estado no disponible', 'cloud'];
  const currentIcon = current?.code <= 1 && current?.is_day === 0 ? 'moon' : icon;
  const title = Number.isFinite(current?.time)
    ? 'Estimación actual de Open-Meteo · ' + timeFormat.format(new Date(current.time * 1000)).slice(0, 5) + ' (Cusco)'
    : undefined;
  return (
    <>
      <div className="cusco-current" id="hero-weather" title={title}>
        {current && <Icon name={currentIcon} size={22} />}
        <span>
          {loading ? 'Consultando el clima de Cusco…' : current
            ? measure(current.temperature, ' °C') + ' · ' + label + ' · Cusco' + lagMessage(payload)
            : 'Clima de Cusco no disponible'}
        </span>
      </div>
      <CuscoClock serverNow={payload?.server_now} />
    </>
  );
}
