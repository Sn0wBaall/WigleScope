// Lógica pura de normalización y unión de tablas de WiGLE.
// Sin dependencias de navegador: se puede importar desde Node para pruebas.

import { parseDate, toNum, normalizeType, freqToChannel } from './wigle.js';

export const str = (v) => (v == null ? '' : String(v).trim());

export const normKey = (v) => (v == null ? '' : String(v).trim().toUpperCase());

// Canal a partir de la frecuencia en MHz (columnas frequency/freq de la app WiGLE)
export function channelFromValue(v) {
  const n = toNum(v);
  if (n == null) return null;
  if (n > 200) return freqToChannel(n); // 2412..2484 / 4900..5900 MHz
  return n; // ya es número de canal
}

// Construye el objeto normalizado de una red; devuelve null si no es usable.
export function buildNetwork(raw, schema) {
  const pick = (k) => {
    const col = schema[k];
    return col == null ? undefined : raw[col];
  };

  const lat = toNum(pick('lat'));
  const lng = toNum(pick('lng'));
  if (lat == null || lng == null) return null;
  if (lat < -90 || lat > 90 || lng < -180 || lng > 180) return null;

  return {
    mac: str(pick('mac')),
    ssid: str(pick('ssid')),
    auth: str(pick('auth')),
    firstSeen: parseDate(pick('firstSeen')),
    lastSeen: parseDate(pick('lastSeen')),
    channel: channelFromValue(pick('channel')),
    rssi: toNum(pick('rssi')),
    lat,
    lng,
    alt: toNum(pick('alt')),
    accuracy: toNum(pick('accuracy')),
    type: pick('type') == null ? 'WIFI' : normalizeType(pick('type')),
  };
}

export function rowToObject(columns, row) {
  const obj = {};
  for (let i = 0; i < columns.length; i++) obj[columns[i]] = row[i];
  return obj;
}

// Elige la tabla de puntos (coordenadas) y la de metadatos (con SSID) del backup
// de la app WiGLE: `location` (por escaneo) + `network` (por red única).
export function choosePointAndMetaTables(tables) {
  const points = [...tables]
    .filter((t) => t.usable)
    .sort((a, b) => b.count - a.count)[0];
  const meta = tables.find((t) => t !== points && t.schema.mac && t.schema.ssid) || null;
  return { points, meta };
}

// Enriquece cada red con la info de la tabla `network` (SSID, seguridad, canal, tipo)
export function joinNetworkInfo(networks, netInfo) {
  for (const n of networks) {
    const info = netInfo.get(normKey(n.mac));
    if (!info) continue;
    if (!n.ssid) n.ssid = info.ssid;
    if (!n.auth) n.auth = info.auth;
    if (n.channel == null) n.channel = info.channel;
    if (info.type) n.type = info.type;
  }
  return networks;
}