// Detección automática de columnas del esquema de WiGLE.
// Funciona con el export CSV (MAC, SSID, AuthMode, FirstSeen, ...) y con
// tablas SQLite de la app (variantes de nombres según versión).

const ALIASES = {
  mac: ['mac', 'bssid', 'netid', 'mac_address', 'macaddr', 'address', 'addr', 'bssid_id'],
  ssid: ['ssid', 'name', 'networkname', 'netname', 'essid'],
  auth: ['authmode', 'auth_mode', 'auth', 'security', 'encryption', 'flags', 'crypto', 'authentication', 'capabilities'],
  firstSeen: ['firstseen', 'first_seen', 'firsttime', 'first_time', 'first_seen_time', 'firstseen_ts', 'first_seen_ts'],
  lastSeen: ['lastseen', 'last_seen', 'lasttime', 'last_time', 'lastupdt', 'last_update', 'lastseen_ts', 'last_seen_ts', 'last_seen_time'],
  channel: ['channel', 'chan', 'freq', 'frequency', 'freqmhz', 'channel_1'],
  rssi: ['rssi', 'signal', 'level', 'strength', 'sl', 'dbm', 'signalstrength', 'bestlevel'],
  lat: ['currentlatitude', 'current_latitude', 'latitude', 'lat', 'lat_deg', 'latdeg', 'glat', 'lastlat', 'bestlat'],
  lng: ['currentlongitude', 'current_longitude', 'longitude', 'lon', 'lng', 'lon_deg', 'londeg', 'glon', 'lastlon', 'bestlon'],
  alt: ['altitudemeters', 'altitude_meters', 'altitude', 'alt', 'altitude_m', 'altm', 'altitude_meters_1'],
  accuracy: ['accuracymeters', 'accuracy_meters', 'accuracy', 'acc', 'hdop'],
  type: ['type', 'nettype', 'network_type', 'net_type', 'kind', 'category', 'types'],
};

const norm = (s) =>
  String(s || '')
    .trim()
    .toLowerCase()
    .replace(/\s+/g, '_')
    .replace(/^-+|-+$/g, '');

export function inferSchema(columns) {
  const schema = {};
  const used = new Set();
  for (const [field, aliases] of Object.entries(ALIASES)) {
    for (const col of columns) {
      const key = norm(col);
      if (!used.has(key) && aliases.includes(key)) {
        schema[field] = col;
        used.add(key);
        break;
      }
    }
  }
  return schema;
}

export function schemaScore(schema) {
  let score = 0;
  const required = ['mac', 'lat', 'lng'];
  const important = ['ssid', 'rssi', 'channel', 'auth', 'firstSeen', 'lastSeen'];
  required.forEach((k) => {
    if (schema[k]) score += 3;
  });
  important.forEach((k) => {
    if (schema[k]) score += 1;
  });
  return score;
}

export function hasUsableSchema(schema) {
  return Boolean(schema.mac && schema.lat && schema.lng);
}