// Generador de datos de ejemplo (redes ficticias alrededor de Ciudad de México)
// para poder probar el dashboard sin necesidad de subir una DB real.

export function importSample() {
  const networks = generateSample(4200);
  return {
    kind: 'sample',
    table: 'datos de ejemplo',
    metaTable: null,
    metaUsed: 0,
    totalRows: networks.length,
    truncated: false,
    skipped: 0,
    schema: {},
    networks,
    withSsids: networks.filter((n) => n.ssid).length,
  };
}

function mulberry32(a) {
  return function () {
    a |= 0;
    a = (a + 0x6d2b79f5) | 0;
    let t = Math.imul(a ^ (a >>> 15), 1 | a);
    t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t;
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}

const SSID_POOL = [
  'Casa_5G', 'Casa_2.4G', 'INFINITUM_5F3A', 'INFINITUM_A9C2', 'TELMEX_1420',
  'Wi-Fi_24G', 'Wi-Fi_5G', 'Linksys', 'NETGEAR-89', 'AndroidAP', 'iPhone de Carlos',
  'Red-Emmanuel', 'Xfinity_Home', 'FIBERLINK_77', 'Totalplay_4B1D', 'MEGACABLE-9C',
  'HUAWEI-B315', 'TP-LINK_F0B8', 'MiFibra-503', 'WifiAlcaldia', 'Café Central Free',
  'Biblioteca Pública', 'Parque Reforma Guest', 'Plaza Insurgentes WiFi',
  'CONACYT_Visitantes', 'UNAM-RedInalambrica', 'Metro CDMX', 'CETRAM Balderas',
  'CoolSpot-98', 'OpenWrt-Net', 'Fresno 12', 'Condesa 4B', 'Del Valle 22', 'Roma Sur 3',
];

const AUTH_MODES = ['WPA2-PSK', 'WPA-PSK', 'WPA2-Enterprise', 'WPA3-SAE', 'WEP', 'open', 'WPA3-Personal'];

const HOTSPOTS = [
  // puntos calientes urbanos (lat, lng, radio)
  [19.4326, -99.1332, 0.012], // Centro Histórico
  [19.4199, -99.1645, 0.02], // Roma/Condesa
  [19.4219, -99.1872, 0.03], // Polanco
  [19.3683, -99.2596, 0.04], // Santa Fe
  [19.3598, -99.0692, 0.04], // Coyoacán/Sta Cruz
  [19.5071, -99.1236, 0.04], // Ecatepec
  [19.2396, -99.0844, 0.05], // Xochimilco/Tláhuac
  [19.5386, -99.1153, 0.03], // Coacalco
  [19.0474, -99.1337, 0.06], // Cuernavaca rumbo
];

function latLng(rnd, hotspot) {
  const [hlat, hlng, radius] = hotspot;
  // distribución gaussiana aproximada
  const u1 = rnd();
  const u2 = rnd();
  const r = radius * Math.sqrt(-2 * Math.log(u1 || 1e-9));
  const theta = 2 * Math.PI * u2;
  const dLat = (r * Math.cos(theta)) / 111.32;
  const dLng = (r * Math.sin(theta)) / (111.32 * Math.cos((hlat * Math.PI) / 180));
  return [hlat + dLat, hlng + dLng];
}

function mac(rnd) {
  const hex = () => Math.floor(rnd() * 256).toString(16).padStart(2, '0').toUpperCase();
  return `${hex()}:${hex()}:${hex()}:${hex()}:${hex()}:${hex()}`;
}

export function generateSample(count) {
  const rnd = mulberry32(0x5769474c);
  const now = Date.now();
  const day = 86400000;
  const networks = [];

  for (let i = 0; i < count; i++) {
    const hotspot = HOTSPOTS[Math.floor(rnd() * HOTSPOTS.length)];
    const [lat, lng] = latLng(rnd, hotspot);
    const isBT = rnd() < 0.12;
    let ssid = '';
    let auth = 'open';
    let channel = null;
    let rssi = Math.round(-35 - rnd() * 60);

    if (isBT) {
      ssid = rnd() < 0.5 ? `BT_${Math.floor(rnd() * 900 + 100)}` : '';
      auth = 'open';
      channel = Math.floor(rnd() * 40 + 1);
      rssi = Math.round(-45 - rnd() * 50);
    } else {
      const hidden = rnd() < 0.08;
      ssid = hidden ? '' : SSID_POOL[Math.floor(rnd() * SSID_POOL.length)];
      auth = AUTH_MODES[Math.floor(rnd() * AUTH_MODES.length)];
      const _5g = rnd() < 0.35;
      channel = _5g ? [36, 40, 44, 48, 149, 153, 157, 161, 165][Math.floor(rnd() * 9)] : Math.floor(rnd() * 13 + 1);
    }

    const ageDays = Math.floor(Math.pow(rnd(), 2.2) * 180);
    const first = now - ageDays * day - Math.floor(rnd() * 86400000 * 0.2);
    const last = first + Math.floor(rnd() * 86400000 * 3);

    networks.push({
      mac: mac(rnd),
      ssid,
      auth,
      firstSeen: first,
      lastSeen: last,
      channel,
      rssi,
      lat,
      lng,
      alt: Math.round(2200 + rnd() * 120),
      accuracy: Math.round(5 + rnd() * 25),
      type: isBT ? 'BT' : 'WIFI',
    });
  }
  return networks;
}
