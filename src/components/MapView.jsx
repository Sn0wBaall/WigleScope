import { useEffect, useLayoutEffect, useMemo, useState } from 'react';
import { createPortal } from 'react-dom';
import { MapContainer, TileLayer, useMap } from 'react-leaflet';
import 'react-leaflet-cluster';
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
  const bounds = useMemo(() => {
    const box = L.latLngBounds([]);
    for (const p of points) box.extend([p.lat, p.lng]);
    return box;
  }, [points]);
  useEffect(() => {
    if (bounds.isValid()) map.fitBounds(bounds, { padding: [28, 28], maxZoom: 16 });
  }, [bounds, map]);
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
  const size = count > 1000 ? 56 : count > 100 ? 48 : 40;
  const r = size / 2;
  return L.divIcon({
    html: `<div class="cluster-icon" style="width:${size}px;height:${size}px;">${fmtInt(count)}</div>`,
    className: '',
    iconSize: L.point(size, size),
    iconAnchor: L.point(r, r),
  });
};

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

function NetworkMarkers({ networks, onProgress }) {
  const map = useMap();
  const [popup, setPopup] = useState(null);
  useEffect(() => {
    let cancelled = false;
    let timer;
    let position = 0;
    let open = null;
    // shortcut: Canvas no permite tabular por cada punto; la tabla sigue accesible, virtualizar marcadores si se requiere foco en el mapa.
    const renderer = networks.length > 5000 ? L.canvas() : undefined;
    const group = L.markerClusterGroup({
      maxClusterRadius: 60,
      showCoverageOnHover: false,
      zoomToBoundsOnClick: false,
      spiderfyOnMaxZoom: false,
      iconCreateFunction: createClusterIcon,
    });
    map.addLayer(group);

    const showPopup = (marker) => {
      const element = document.createElement('div');
      const layer = L.popup({ minWidth: 230 }).setLatLng(marker.getLatLng()).setContent(element);
      map.openPopup(layer);
      setPopup({ element, network: marker.network, layer });
    };
    const closeCluster = (restore = true) => {
      if (!open) return;
      const { members, rendered, timer: openTimer, center, zoom } = open;
      open = null;
      clearTimeout(openTimer);
      for (const marker of rendered) {
        marker.off('click', onMarkerClick);
        map.removeLayer(marker);
      }
      group.addLayers(members);
      onProgress(position);
      map.closePopup();
      if (restore) map.setView(center, zoom);
    };
    const onMarkerClick = ({ target }) => showPopup(target);
    const openCluster = ({ layer }) => {
      const members = layer.getAllChildMarkers();
      if (!members.length) return;
      const clusterBounds = layer.getBounds();
      closeCluster(false);
      open = { members, rendered: [], timer: null, center: map.getCenter(), zoom: map.getZoom() };
      group.removeLayers(members);
      map.fitBounds(clusterBounds, { padding: [28, 28], maxZoom: 18 });
      onProgress(Math.max(0, position - members.length));
      const addMembers = () => {
        if (!open) return;
        const end = Math.min(open.rendered.length + 2000, members.length);
        for (let i = open.rendered.length; i < end; i++) {
          map.addLayer(members[i]);
          members[i].on('click', onMarkerClick);
          open.rendered.push(members[i]);
        }
        onProgress(Math.max(0, position - members.length + end));
        if (end < members.length) open.timer = setTimeout(addMembers, 0);
      };
      open.timer = setTimeout(addMembers, 0);
    };
    const onKeyDown = (event) => {
      if (event.key !== 'Escape' || !open) return;
      event.preventDefault();
      closeCluster();
      map.getContainer().focus();
    };
    const onPopupClose = () => setPopup(null);
    group.on('click', ({ layer }) => showPopup(layer));
    group.on('clusterclick', openCluster);
    group.on('clusterkeypress', (event) => {
      if (event.originalEvent?.key === 'Enter' || event.originalEvent?.key === ' ') {
        event.originalEvent.preventDefault();
        openCluster(event);
      }
    });
    document.addEventListener('keydown', onKeyDown);
    map.on('popupclose', onPopupClose);

    const addBatch = () => {
      if (cancelled) return;
      const batch = [];
      const end = Math.min(position + 2000, networks.length);
      for (; position < end; position++) {
        const n = networks[position];
        const marker = L.circleMarker([n.lat, n.lng], {
          renderer,
          radius: 4,
          className: 'network-marker',
          color: '#0b0e14',
          weight: 1,
          fillColor: n.type === 'BT' ? COLOR_BT : n.type === 'CELL' ? COLOR_CELL : COLOR_WIFI,
          fillOpacity: 0.85,
        });
        marker.network = n;
        batch.push(marker);
      }
      group.addLayers(batch);
      onProgress(position);
      if (position < networks.length) timer = setTimeout(addBatch, 0);
    };
    timer = setTimeout(addBatch, 0);

    return () => {
      cancelled = true;
      clearTimeout(timer);
      if (open) {
        clearTimeout(open.timer);
        for (const marker of open.rendered) map.removeLayer(marker);
      }
      document.removeEventListener('keydown', onKeyDown);
      map.off('popupclose', onPopupClose);
      map.closePopup();
      setPopup(null);
      map.removeLayer(group);
    };
  }, [networks, map, onProgress]);
  useLayoutEffect(() => { popup?.layer.update(); }, [popup]);

  return popup && createPortal(<NetworkPopup n={popup.network} />, popup.element);
}

function FocusMarker({ focus }) {
  const map = useMap();
  const [popup, setPopup] = useState(null);
  useEffect(() => {
    if (!focus?.net) return;
    const n = focus.net;
    const marker = L.circleMarker([n.lat, n.lng], {
      radius: 6, color: '#fff', weight: 2,
      fillColor: n.type === 'BT' ? COLOR_BT : n.type === 'CELL' ? COLOR_CELL : COLOR_WIFI,
      fillOpacity: 1,
    }).addTo(map);
    const content = document.createElement('div');
    const layer = L.popup({ minWidth: 230 }).setLatLng(marker.getLatLng()).setContent(content);
    map.openPopup(layer);
    setPopup({ content, layer });
    const onClose = () => setPopup(null);
    map.on('popupclose', onClose);
    return () => {
      map.off('popupclose', onClose);
      map.removeLayer(marker);
      map.closePopup();
      setPopup(null);
    };
  }, [focus, map]);
  useLayoutEffect(() => { popup?.layer.update(); }, [popup]);
  return popup && focus?.net && createPortal(<NetworkPopup n={focus.net} />, popup.content);
}

export default function MapView({ networks, bounds, focus }) {
  const t = useLanguage();
  const [tile, setTile] = useState('sat');
  const [loaded, setLoaded] = useState(0);
  const counts = useMemo(() => ({
    wifi: networks.filter((n) => n.type === 'WIFI').length,
    bt: networks.filter((n) => n.type === 'BT').length,
    cell: networks.filter((n) => n.type === 'CELL').length,
  }), [networks]);
  const activeFocus = useMemo(() => focus?.net && networks.includes(focus.net) ? focus : null, [networks, focus]);
  useEffect(() => { setLoaded(0); }, [networks]);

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
          <FlyTo focus={activeFocus} />

          <NetworkMarkers networks={networks} onProgress={setLoaded} />
          <FocusMarker focus={activeFocus} />
        </MapContainer>
      </div>
      {loaded < networks.length && (
        <div className="px-4 py-2 text-xs text-gray-300">
          <label htmlFor="map-progress">{t('Cargando puntos en el mapa')}: {fmtInt(loaded)} {t('de')} {fmtInt(networks.length)}</label>
          <progress id="map-progress" value={loaded} max={networks.length} className="processing-progress mt-1.5 w-full" />
        </div>
      )}

      {/* Leyenda */}
      <div className="map-legend pointer-events-none">
        <div className="font-semibold text-gray-200 mb-1.5">{t('Leyenda')}</div>
        <div className="flex items-center gap-2">
          <span className="w-3 h-3 rounded-full" style={{ background: COLOR_WIFI }} />
          <span>WiFi ({fmtInt(counts.wifi)})</span>
        </div>
        <div className="flex items-center gap-2 mt-1">
          <span className="w-3 h-3 rounded-full" style={{ background: COLOR_BT }} />
          <span>Bluetooth ({fmtInt(counts.bt)})</span>
        </div>
        <div className="flex items-center gap-2 mt-1">
          <span className="w-3 h-3 rounded-full" style={{ background: COLOR_CELL }} />
          <span>{t('Celular/otras')} ({fmtInt(counts.cell)})</span>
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
