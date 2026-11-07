// Helpers de parsing para datos de WiGLE

export function parseDate(v) {
  if (v == null) return null;
  if (typeof v === 'number') {
    if (!Number.isFinite(v) || v <= 0) return null;
    // epoch en segundos o milisegundos
    return v > 1e12 ? v : v * 1000;
  }
  if (typeof v !== 'string') return null;
  const s = v.trim();
  if (!s) return null;

  // string numérica (epoch)
  if (/^\d+(\.\d+)?$/.test(s)) {
    const n = parseFloat(s);
    return n > 1e12 ? n : n * 1000;
  }

  // "2024-05-01 12:34:56 GMT/UTC" -> convertir a Z
  const fixed = s
    .replace(/\s+GMT$/i, ' Z')
    .replace(/\s+UTC$/i, ' Z')
    .replace(/\s+Z$/i, 'Z');
  const d = new Date(fixed);
  return Number.isNaN(d.getTime()) ? null : d.getTime();
}

export function formatDate(ms) {
  if (!ms) return '—';
  const d = new Date(ms);
  const p = (n) => String(n).padStart(2, '0');
  return `${d.getFullYear()}-${p(d.getMonth() + 1)}-${p(d.getDate())} ${p(d.getHours())}:${p(d.getMinutes())}`;
}

export function formatDay(ms) {
  if (!ms) return '—';
  const d = new Date(ms);
  const p = (n) => String(n).padStart(2, '0');
  return `${d.getFullYear()}-${p(d.getMonth() + 1)}-${p(d.getDate())}`;
}

export function normalizeAuth(auth) {
  if (!auth) return 'Desconocida';
  const a = String(auth).toUpperCase();
  if (a.includes('WPA3')) return 'WPA3';
  if (a.includes('WPA2')) return 'WPA2';
  if (a.includes('WPA')) return 'WPA';
  if (a.includes('WEP')) return 'WEP';
  if (a.includes('OPEN') || a.includes('NONE') || a === 'O') return 'Abierta';
  return 'Otro';
}

export function normalizeType(type) {
  if (!type) return 'WIFI';
  const t = String(type).trim().toUpperCase();
  if (t.includes('BT') || t.includes('BLUETOOTH') || t === 'BLE' || t === 'B') return 'BT';
  if (t === 'W' || t === 'WIFI' || t.startsWith('W')) return 'WIFI';
  // códigos de un carácter de la app WiGLE: L (LTE), G (GSM), D (CDMA), E, C (celular)…
  if (/^[A-Z]$/.test(t)) return 'CELL';
  return t;
}

// Convierte frecuencia en MHz a número de canal (la app guarda 5785 en vez de 157)
export function freqToChannel(v) {
  if (v == null) return null;
  if (v >= 2412 && v <= 2484) return Math.round((v - 2412) / 5) + 1; // 2.4 GHz
  if (v >= 4900 && v <= 5900) return Math.round((v - 5000) / 5); // 5 GHz
  return null;
}

export function toNum(v) {
  if (v == null || v === '') return null;
  const n = Number(v);
  return Number.isFinite(n) ? n : null;
}

export function fmtInt(n) {
  return Number.isFinite(n) ? n.toLocaleString('es-MX') : '—';
}

export function fmtRssi(v) {
  return v == null ? '—' : `${Math.round(v)} dBm`;
}