// Agregaciones para las tarjetas y gráficas

import { normalizeAuth, formatDay } from './wigle.js';

export function computeStats(networks) {
  const total = networks.length;

  let uniqueSSIDs = 0;
  let wifi = 0;
  let bt = 0;
  let other = 0;
  let rssiSum = 0;
  let rssiCount = 0;
  let minFirst = Infinity;
  let maxLast = -Infinity;
  let anyDate = false;

  const ssidCounts = new Map();
  const securityCounts = new Map();
  const channelCounts = new Map();
  const perDay = new Map();

  for (const n of networks) {
    if (n.type === 'BT') bt++;
    else if (n.type === 'WIFI') wifi++;
    else other++;

    if (n.ssid) {
      const key = n.ssid.toUpperCase();
      ssidCounts.set(key, (ssidCounts.get(key) || 0) + 1);
      if (ssidCounts.get(key) === 1) uniqueSSIDs++;
    }

    const sec = normalizeAuth(n.auth);
    securityCounts.set(sec, (securityCounts.get(sec) || 0) + 1);

    if (n.channel != null) {
      const ch = String(n.channel);
      channelCounts.set(ch, (channelCounts.get(ch) || 0) + 1);
    }

    if (n.rssi != null) {
      rssiSum += n.rssi;
      rssiCount++;
    }

    if (n.firstSeen) {
      anyDate = true;
      if (n.firstSeen < minFirst) minFirst = n.firstSeen;
      const day = formatDay(n.firstSeen);
      perDay.set(day, (perDay.get(day) || 0) + 1);
    }
    if (n.lastSeen && n.lastSeen > maxLast) maxLast = n.lastSeen;
  }

  const topSSIDs = [...ssidCounts.entries()]
    .sort((a, b) => b[1] - a[1])
    .slice(0, 10)
    .map(([ssid, count]) => ({ ssid, count }));

  const security = [...securityCounts.entries()]
    .map(([name, value]) => ({ name, value }))
    .sort((a, b) => b.value - a.value);

  const channels = [...channelCounts.entries()]
    .map(([ch, value]) => ({ channel: Number(ch), value }))
    .sort((a, b) => b.value - a.value)
    .slice(0, 14);

  const timeline = [...perDay.entries()]
    .map(([day, value]) => ({ day, value }))
    .sort((a, b) => (a.day < b.day ? -1 : 1));

  return {
    total,
    uniqueSSIDs,
    wifi,
    bt,
    other,
    avgRssi: rssiCount ? rssiSum / rssiCount : null,
    minFirst: anyDate ? minFirst : null,
    maxLast: maxLast !== -Infinity ? maxLast : null,
    topSSIDs,
    security,
    channels,
    timeline,
  };
}

function normalizeSpaces(value) {
  return value.trim().replace(/\s+/g, ' ');
}

function wildcard(pattern) {
  return new RegExp(`^${pattern.split('*').map((part) => part.replace(/[.*+?^${}()|[\]\\]/g, '\\$&')).join('.*')}$`, 'i');
}

// Filtros en vivo
export function applyFilters(networks, f) {
  const q = normalizeSpaces(f.q || '').toLowerCase();
  // shortcut: SSIDs que contienen comas no pueden excluirse por separado; usar etiquetas si hace falta.
  const excludedSsids = (f.excludeSsid || '').split(',').map((s) => normalizeSpaces(s).toLowerCase()).filter(Boolean);
  const exactSsids = new Set(excludedSsids.filter((s) => !s.includes('*')));
  const ssidPatterns = excludedSsids.filter((s) => s.includes('*')).map(wildcard);
  const searchPattern = q.includes('*') ? wildcard(q) : null;
  const secs = f.securities;
  const channel = f.channel;
  const minRssi = f.minRssi;
  // -95 dBm (o nulo) significa "sin límite": se muestran TODAS las señales,
  // incluidas las más débiles que la app WiGLE también registra.
  const noRssiLimit = minRssi == null || minRssi <= -95;
  const hasSsids = exactSsids.size > 0 || ssidPatterns.length > 0;
  if (!hasSsids && !f.hideHidden && !f.types?.size && !q && !secs?.size && channel == null && noRssiLimit) return networks;

  return networks.filter((n) => {
    if (f.types?.size && !f.types.has(n.type)) return false;
    if (channel != null && n.channel !== channel) return false;
    if (!noRssiLimit && (n.rssi == null || n.rssi < minRssi)) return false;
    if (f.hideHidden && !n.ssid?.trim()) return false;
    const ssid = (hasSsids || q) ? normalizeSpaces(n.ssid || '') : '';
    if (hasSsids && (exactSsids.has(ssid.toLowerCase()) || (ssid && ssidPatterns.some((pattern) => pattern.test(ssid))))) return false;
    if (q) {
      const hay = `${ssid} ${n.mac}`.toLowerCase();
      if (searchPattern ? !searchPattern.test(ssid) && !searchPattern.test(n.mac || '') : !hay.includes(q)) return false;
    }
    if (secs && secs.size > 0) {
      const sec = normalizeAuth(n.auth);
      if (!secs.has(sec)) return false;
    }
    return true;
  });
}
