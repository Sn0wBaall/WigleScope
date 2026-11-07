import { useEffect, useState } from 'react';
import { MapContainer, TileLayer, CircleMarker, Popup, useMap } from 'react-leaflet';
import MarkerClusterGroup from 'react-leaflet-cluster';
import L from 'leaflet';
import { formatDate, fmtRssi, fmtInt } from '../lib/wigle.js';
import { useLanguage } from '../lib/language.jsx';

const TILES = {
  dark: 'https://{s}.basemaps.cartocdn.com/dark_all/{z}/{x}/{y}{r}.png',
  osm: 'https://{s}.tile.openstreetmap.org/{z}/{x}/{y}.png',
  sat: 'https://server.arcgisonline.com/ArcGIS/rest/services/World_Imagery/MapServer/tile/{z}/{y}/{x}',
};

const TILE_ATTRIBUTIONS = {
  dark: '&copy; <a href="https://www.openstreetmap.org/copyright">OpenStreetMap</a> &copy; <a href="https://carto.com/attributions">CARTO</a>',
  osm: '&copy; <a href="https://www.openstreetmap.org/copyright">OpenStreetMap</a>',
  sat: '&copy; <a href="https://www.esri.com/">Esri</a>, Maxar, Earthstar Geographics y la comunidad GIS',
};

const TILE_LABELS = { dark: 'Oscuro', osm: 'Calles', sat: 'Satélite' };

const COLOR_WIFI = '#6366f1';
const COLOR_BT = '#a855f7';
const COLOR_CELL = '#f59e0b';

function FitBounds({ points }) {
  const map = useMap();
  useEffect(() => {
    if (!points.length) return;
    map.fitBounds(points.map((p) => [p.lat, p.lng]), { padding: [28, 28], maxZoom: 16 });
  }, [points, map]);
  return null;
}

function FlyTo({ focus }) {
  const map = useMap();
  useEffect(() => {
    if (focus && focus.net) {
      map.setView([focus.net.lat, focus.net.lng], Math.max(map.getZoom(), 17));
    }
  }, [focus, map]);
  return null;
}

const createClusterIcon = (cluster) => {
  const count = cluster.getChildCount();
  const size = count > 1000 ? 52 : count > 100 ? 44 : 34;
  const r = size / 2;
  return L.divIcon({
    html: `<div class="cluster-icon" style="width:${size}px;height:${size}px;">${fmtInt(count)}</div>`,
    className: '',
    iconSize: L.point(size, size),
    iconAnchor: L.point(r, r),
  });
};

// Los marcadores que crea Leaflet por defecto (p. ej. al hacer spiderfy de un
// clúster en zoom máximo) usarían el PNG roto del icono default con bundlers.
// Les asignamos un hint estilizado acorde al tema.
L.Marker.prototype.options.icon = L.divIcon({
  className: '',
  html: '<div class="dot-marker"></div>',
  iconSize: L.point(12, 12),
  iconAnchor: L.point(6, 6),
});

function popupTypeColor(n) {
  if (n.type === 'BT') return 'text-purple-400';
  if (n.type === 'CELL') return 'text-amber-400';
  return 'text-indigo-400';
}

function NetworkPopup({ n }) {
  const t = useLanguage();
  const rows = [
    [t('Tipo'), <span key="t" className={popupTypeColor(n)}>{n.type}</span>],
    [t('Seguridad'), n.auth ? t(n.auth) : '—'],
    [t('Canal'), n.channel != null ? n.channel : '—'],
    ['RSSI', fmtRssi(n.rssi)],
    [t('Primera vez'), formatDate(n.firstSeen)],
    [t('Última vez'), formatDate(n.lastSeen)],
    [t('Altitud'), n.alt != null ? `${Math.round(n.alt)} m` : '—'],
    [t('Precisión'), n.accuracy != null ? `±${Math.round(n.accuracy)} m` : '—'],
    [t('Coords'), `${n.lat.toFixed(5)}, ${n.lng.toFixed(5)}`],
  ];
  return (
    <div className="min-w-[230px]">
      <div className="font-bold text-white text-sm max-w-[250px] break-words">
        {n.ssid || <span className="text-gray-500 italic">{t('<ssid oculto>')}</span>}
      </div>
      <div className="font-mono text-[11px] text-gray-400 mb-2 break-all">{n.mac || '—'}</div>
      <dl className="grid grid-cols-[auto_1fr] gap-x-4 gap-y-1 text-[12px]">
        {rows.map(([k, v]) => (
          <div key={k} className="contents">
            <dt className="text-gray-500">{k}</dt>
            <dd className="text-gray-200 text-right">{v}</dd>
          </div>
        ))}
      </dl>
    </div>
  );
}

export default function MapView({ networks, bounds, focus }) {
  const t = useLanguage();
  const [tile, setTile] = useState('sat');

  return (
    <div className="card !p-0 relative overflow-hidden">
      <div className="h-[min(540px,65dvh)] min-h-[300px] w-full">
        <MapContainer
          center={[19.4326, -99.1332]}
          zoom={11}
          scrollWheelZoom
          className="h-full w-full z-0"
        >
          <TileLayer
            attribution={TILE_ATTRIBUTIONS[tile]}
            url={TILES[tile]}
          />
          <FitBounds points={bounds} />
          <FlyTo focus={focus} />

          <MarkerClusterGroup
            chunkedLoading
            maxClusterRadius={60}
            showCoverageOnHover={false}
            spiderfyOnMaxZoom
            iconCreateFunction={createClusterIcon}
          >
            {networks.map((n, i) => (
              <CircleMarker
                key={`${n.mac || i}-${i}`}
                center={[n.lat, n.lng]}
                radius={n.type === 'BT' ? 5 : n.type === 'CELL' ? 6 : 4}
                pathOptions={{
                  className: 'network-marker',
                  color: '#0b0e14',
                  weight: 1,
                  fillColor: n.type === 'BT' ? COLOR_BT : n.type === 'CELL' ? COLOR_CELL : COLOR_WIFI,
                  fillOpacity: 0.85,
                }}
              >
                <Popup>
                  <NetworkPopup n={n} />
                </Popup>
              </CircleMarker>
            ))}
          </MarkerClusterGroup>
        </MapContainer>
      </div>

      {/* Leyenda */}
      <div className="map-legend pointer-events-none">
        <div className="font-semibold text-gray-200 mb-1.5">{t('Leyenda')}</div>
        <div className="flex items-center gap-2">
          <span className="w-3 h-3 rounded-full" style={{ background: COLOR_WIFI }} />
          <span>WiFi ({fmtInt(networks.filter((x) => x.type === 'WIFI').length)})</span>
        </div>
        <div className="flex items-center gap-2 mt-1">
          <span className="w-3 h-3 rounded-full" style={{ background: COLOR_BT }} />
          <span>Bluetooth ({fmtInt(networks.filter((x) => x.type === 'BT').length)})</span>
        </div>
        <div className="flex items-center gap-2 mt-1">
          <span className="w-3 h-3 rounded-full" style={{ background: COLOR_CELL }} />
          <span>{t('Celular/otras')} ({fmtInt(networks.filter((x) => x.type === 'CELL').length)})</span>
        </div>
      </div>

      {/* Selector de tiles */}
      <div role="group" aria-label={t('Mapa base')} className="absolute top-3 right-3 z-[1000] flex gap-1 rounded-lg bg-dark-800/90 border border-dark-500 p-1 backdrop-blur">
        {Object.entries(TILE_LABELS).map(([key, label]) => (
          <button
            key={key}
            onClick={() => setTile(key)}
            aria-pressed={tile === key}
            className={`px-2.5 py-1 rounded-md text-[11px] font-medium transition-colors ${
              tile === key ? 'bg-accent-dark text-white' : 'text-gray-400 hover:text-gray-200'
            }`}
          >
            {t(label)}
          </button>
        ))}
      </div>
    </div>
  );
}
