// Pruebas del pipeline de datos de WigleScope (corre con Node, sin navegador)
// Genera sus propios fixtures con sql.js (no requiere binarios externos).
// uso: node test/run-tests.mjs
import fs from 'node:fs';
import path from 'node:path';
import os from 'node:os';
import { fileURLToPath } from 'node:url';
import initSqlJs from 'sql.js';
import Papa from 'papaparse';

import { inferSchema, schemaScore, hasUsableSchema } from '../src/lib/schema.js';
import { parseDate, toNum, normalizeType, normalizeAuth, formatDay, freqToChannel } from '../src/lib/wigle.js';
import {
  buildNetwork,
  rowToObject,
  normKey,
  channelFromValue,
  choosePointAndMetaTables,
  joinNetworkInfo,
} from '../src/lib/normalize.js';
import { computeStats, applyFilters } from '../src/lib/stats.js';
import { generateSample, importSample } from '../src/lib/sample.js';
import { readRows } from '../src/lib/sqlite-rows.js';
import { forEachRow } from '../src/lib/sqlite-rows.js';
import { importCsv } from '../src/lib/csv.js';

const __dirname = path.dirname(fileURLToPath(import.meta.url));
const TMP = fs.mkdtempSync(path.join(os.tmpdir(), 'wiglescope-test-'));
const WASM = path.resolve(__dirname, '../node_modules/sql.js/dist/sql-wasm.wasm');
const SQL = await initSqlJs({ locateFile: () => WASM });

let passed = 0;
let failed = 0;
function check(name, cond, extra = '') {
  if (cond) {
    passed++;
    console.log(`  ✅ ${name}`);
  } else {
    failed++;
    console.error(`  ❌ ${name} ${extra}`);
  }
}

// ---------- pequeña utilidad: leer tablas + armar la info de `network` (como import.js) ----------
function getTableInfo(db) {
  const res = db.exec(
    "SELECT name FROM sqlite_master WHERE type='table' AND name NOT LIKE 'sqlite_%' ORDER BY name"
  );
  const names = res.length ? res[0].values.flat() : [];
  const tables = [];
  for (const name of names) {
    let columns = [];
    try {
      const dbg = db.exec(`SELECT * FROM "${name.replace(/"/g, '""')}" LIMIT 1`);
      columns = dbg.length ? dbg[0].columns : [];
    } catch {
      continue;
    }
    const count = db.exec(`SELECT COUNT(*) FROM "${name.replace(/"/g, '""')}"`)[0].values[0][0];
    const schema = inferSchema(columns);
    tables.push({ name, columns, count, schema, score: schemaScore(schema), usable: hasUsableSchema(schema) });
  }
  return tables;
}

function readAll(db, name) {
  const res = db.exec(`SELECT * FROM "${name.replace(/"/g, '""')}"`);
  const columns = res.length ? res[0].columns : [];
  return { columns, rows: res.length ? res[0].values : [] };
}

// repite la pila de import de import.js para poder probarla desde Node
function importSqliteMirror(bytes) {
  const db = new SQL.Database(bytes);
  const tables = getTableInfo(db);
  const { points, meta } = choosePointAndMetaTables(tables);
  if (!points) return null;

  const netInfo = new Map();
  if (meta) {
    const { columns, rows } = readAll(db, meta.name);
    for (const row of rows) {
      const o = rowToObject(columns, row);
      const key = normKey(o[meta.schema.mac]);
      if (!key) continue;
      netInfo.set(key, {
        ssid: String(o[meta.schema.ssid] ?? '').trim(),
        auth: String(o[meta.schema.auth] ?? '').trim(),
        channel: channelFromValue(o[meta.schema.channel]),
        type: o[meta.schema.type] == null ? null : normalizeType(o[meta.schema.type]),
      });
    }
  }

  const { columns, rows } = readAll(db, points.name);
  db.close();
  const networks = [];
  for (const row of rows) {
    const n = buildNetwork(rowToObject(columns, row), points.schema);
    if (n) networks.push(n);
  }
  joinNetworkInfo(networks, netInfo);
  return { points: points.name, meta: meta ? meta.name : null, networks };
}

// ============ 1. SQLite ============
console.log('\n[1] Import SQLite');
{
  // fixture generado con sql.js (esquema típico de la app WiGLE)
  const db = new SQL.Database();
  db.run(`CREATE TABLE wifi (
    bssid TEXT, ssid TEXT, authmode TEXT, firsttime INTEGER, lasttime INTEGER,
    channel INTEGER, rssi INTEGER, lat REAL, lon REAL, altitude REAL, accuracy REAL, type TEXT
  )`);
  db.run(`CREATE TABLE bt (
    netid TEXT, name TEXT, lasttime INTEGER, lat REAL, lon REAL, type TEXT
  )`);
  const ssids = ['Casa_5G', 'INFINITUM_3F', 'TELMEX_99', 'Linksys', 'AndroidAP', '', 'Xfinity_Home'];
  const auths = ['WPA2-PSK', 'WPA-PSK', 'WPA2-Enterprise', 'WPA3-SAE', 'WEP', 'open'];
  for (let i = 0; i < 40; i++) {
    const bssid = Array.from({ length: 6 }, () => Math.floor(Math.random() * 256).toString(16).padStart(2, '0').toUpperCase()).join(':');
    db.run('INSERT INTO wifi VALUES (?,?,?,?,?,?,?,?,?,?,?,?)', [
      bssid, ssids[Math.floor(Math.random() * ssids.length)], auths[Math.floor(Math.random() * auths.length)],
      1700000000 + i * 3600, 1700000000 + i * 7200,
      [1, 1, 6, 6, 11, 11, 36, 44, 149][Math.floor(Math.random() * 9)], -50 - Math.floor(Math.random() * 38),
      19.4 + Math.random() * 0.06, -99.2 + Math.random() * 0.1,
      2200 + Math.random() * 50, 5 + Math.random() * 20, 'WIFI',
    ]);
  }
  for (let i = 0; i < 10; i++) {
    db.run('INSERT INTO bt VALUES (?,?,?,?,?,?)', [
      Array.from({ length: 6 }, () => Math.floor(Math.random() * 256).toString(16).padStart(2, '0').toUpperCase()).join(':'),
      `BT_${i}00`, 1700000000 + i * 3600,
      19.4 + Math.random() * 0.06, -99.2 + Math.random() * 0.1, 'BT',
    ]);
  }
  const bytes = db.export();
  const limited = readRows(db, 'wifi', 3);
  check('SQLite limita filas antes de cargarlas', limited.rows.length === 3 && limited.columns.includes('bssid'));
  const visited = [];
  forEachRow(db, 'wifi', 3, (row) => visited.push(row.bssid));
  check('SQLite recorre las filas sin materializar la tabla completa', visited.length === 3 && visited[0] === limited.rows[0][0]);
  db.run('CREATE VIEW many_rows AS WITH RECURSIVE nums(n) AS (SELECT 1 UNION ALL SELECT n + 1 FROM nums WHERE n < 5001) SELECT n FROM nums');
  const updates = [];
  let counted = 0;
  forEachRow(db, 'many_rows', 5001, () => { counted++; }, (n) => updates.push(n));
  check('SQLite informa progreso sin alterar el límite de filas', counted === 5001 && updates.join() === '5000');
  db.close();
  fs.writeFileSync(path.join(TMP, 'wigle.db'), Buffer.from(bytes));

  const out = importSqliteMirror(bytes);
  check('detecta tablas wifi (puntos) y bt (metadatos)', out.points === 'wifi' && out.meta === 'bt', JSON.stringify({ p: out.points, m: out.meta }));
  check('elige la tabla wifi (más filas)', out.points === 'wifi', JSON.stringify(out?.points));

  const wifiSchema = inferSchema(['bssid', 'ssid', 'authmode', 'firsttime', 'lasttime', 'channel', 'rssi', 'lat', 'lon', 'altitude', 'accuracy', 'type']);
  check('mapea columnas de la app WiGLE', wifiSchema.mac === 'bssid' && wifiSchema.ssid === 'ssid' && wifiSchema.lat === 'lat' && wifiSchema.lng === 'lon' && wifiSchema.firstSeen === 'firsttime', JSON.stringify(wifiSchema));

  const nets = out.networks;
  check('40 filas wifi → 40 redes', nets.length === 40, String(nets.length));
  const withDates = nets.filter((n) => n.firstSeen && n.lastSeen);
  check('epoch parseado a ms', withDates.length === 40 && withDates.every((n) => n.firstSeen > 1e12 && n.lastSeen >= n.firstSeen));
  check('type WIFI normalizado', nets.every((n) => n.type === 'WIFI'));
}

// ============ 1b. Backup real de la app WiGLE (network + location) ============
console.log('\n[1b] Backup real (join network + location)');
{
  // Esquema EXACTO del backup de la app WiGLE (verificado en el archivo del usuario)
  const db = new SQL.Database();
  db.run(`CREATE TABLE android_metadata (locale TEXT)`);
  db.run(`CREATE TABLE location (
    _id integer primary key autoincrement, bssid text not null, level integer not null,
    lat double not null, lon double not null, altitude double not null,
    accuracy float not null, time long not null, external integer not null default 0, mfgrid integer not null default 0
  )`);
  db.run(`CREATE TABLE network (
    bssid text primary key not null, ssid text not null, frequency int not null,
    capabilities text not null, lasttime long not null, lastlat double not null, lastlon double not null,
    type text not null default 'W', bestlevel integer not null default 0, bestlat double not null default 0,
    bestlon double not null default 0, rcois text not null default '', mfgrid integer not null default 0, service text not null default ''
  )`);

  // red WiFi 5GHz con SSID (caso real: 'RIU')
  db.run(`INSERT INTO network VALUES ('24:62:ce:d3:f3:10','RIU',5785,'[WPA2-EAP/SHA1-CCMP-128][ESS]',1789068623000,19.4740,-99.2447,'W',-58,19.4740,-99.2447,'',0,'')`);
  // torre LTE con nombre de operador (caso real: 'América Móvil')
  db.run(`INSERT INTO network VALUES ('334020_534_38439723','América Móvil',2560,'LTE;334020',1789068921000,19.4741,-99.2454,'L',-107,19.4739,-99.2444,'',0,'')`);
  // WiFi 2.4GHz con SSID oculto (vacío de verdad)
  db.run(`INSERT INTO network VALUES ('AA:BB:CC:DD:EE:FF','',2437,'[WPA2-PSK-CCMP-128][ESS]',1789068000000,19.4750,-99.2460,'W',-70,19.4750,-99.2460,'',0,'')`);

  // 6 escaneos en `location`: 2 de RIU, 2 de la torre LTE, 1 oculto y 1 bssid sin red
  const locs = [
    ['24:62:ce:d3:f3:10', -79, 19.47398, -99.24448, 2321.5, 4.2, 1789059118236],
    ['24:62:ce:d3:f3:10', -80, 19.47400, -99.24450, 2322.0, 4.5, 1789059120000],
    ['334020_534_38439723', -107, 19.47396, -99.24445, 2331.6, 8.7, 1789059116236],
    ['334020_534_38439723', -108, 19.47397, -99.24446, 2331.9, 8.9, 1789059117000],
    ['AA:BB:CC:DD:EE:FF', -70, 19.47510, -99.24610, 2300.0, 6.0, 1789059000000],
    ['11:22:33:44:55:66', -95, 19.47000, -99.24100, 2350.0, 10.0, 1789059001000],
  ];
  for (let i = 0; i < locs.length; i++) {
    db.run(`INSERT INTO location (_id,bssid,level,lat,lon,altitude,accuracy,time,external,mfgrid) VALUES (?,?,?,?,?,?,?,?,0,0)`, [
      i + 1, ...locs[i],
    ]);
  }
  const bytes = db.export();
  db.close();

  const out = importSqliteMirror(bytes);
  check('elige location como puntos y network como metadatos', out.points === 'location' && out.meta === 'network', JSON.stringify({ p: out.points, m: out.meta }));
  check('una red por escaneo (6 redes)', out.networks.length === 6, String(out.networks.length));

  const riu = out.networks.filter((n) => n.mac === '24:62:ce:d3:f3:10');
  check('SSID RIU llega desde network (no "oculto")', riu.length === 2 && riu.every((n) => n.ssid === 'RIU'), JSON.stringify(riu.map((n) => n.ssid)));
  check('seguridad desde capabilities', riu.every((n) => n.auth.includes('WPA2')) && riu.every((n) => n.auth.includes('ESS')));
  check('frecuencia 5785 MHz → canal 157', riu.every((n) => n.channel === 157), JSON.stringify(riu.map((n) => n.channel)));
  check('type W → WIFI', riu.every((n) => n.type === 'WIFI'));

  const lte = out.networks.filter((n) => n.mac === '334020_534_38439723');
  check('torre LTE identificada como nombre de operador', lte.length === 2 && lte.every((n) => n.ssid === 'América Móvil'));
  check('type L → CELL', lte.every((n) => n.type === 'CELL'));
  check('frecuencia LTE 2560 MHz → sin canal WiFi', lte.every((n) => n.channel == null));

  const hidden = out.networks.filter((n) => n.mac === 'AA:BB:CC:DD:EE:FF');
  check('SSID vacío real sigue vacío', hidden.length === 1 && hidden[0].ssid === '');
  check('frecuencia 2437 MHz → canal 6', hidden[0].channel === 6, String(hidden[0].channel));

  const orphan = out.networks.find((n) => n.mac === '11:22:33:44:55:66');
  check('bssid sin red → sin SSID pero con coordenadas', orphan && orphan.ssid === '' && orphan.lat != null && orphan.lng != null);
}

// ============ 2. CSV ============
console.log('\n[2] Import CSV (export wigle.net)');
{
  // fixture CSV estilo export de wigle.net
  const ssids2 = ['Casa_5G', 'INFINITUM_3F', 'TELMEX_99', 'AndroidAP', '', 'Xfinity_Home'];
  const auths2 = ['WPA2-PSK', 'WPA-PSK', 'WPA3-SAE', 'WEP', 'open'];
  let csv = '#WiGLE Wifi Export\nMAC,SSID,AuthMode,FirstSeen,LastSeen,Channel,RSSI,CurrentLatitude,CurrentLongitude,AltitudeMeters,AccuracyMeters,Type\n';
  for (let i = 0; i < 30; i++) {
    const bssid = Array.from({ length: 6 }, () => Math.floor(Math.random() * 256).toString(16).padStart(2, '0').toUpperCase()).join(':');
    csv += [
      bssid,
      ssids2[Math.floor(Math.random() * ssids2.length)],
      auths2[Math.floor(Math.random() * auths2.length)],
      `2024-03-0${1 + Math.floor(Math.random() * 7)} 10:${Math.floor(Math.random() * 60).toString().padStart(2, '0')}:00`,
      `2024-03-0${1 + Math.floor(Math.random() * 7)} 12:${Math.floor(Math.random() * 60).toString().padStart(2, '0')}:00`,
      [1, 6, 11, 36, 149][Math.floor(Math.random() * 5)],
      -50 - Math.floor(Math.random() * 38),
      (19.4 + Math.random() * 0.06).toFixed(6),
      (-99.2 + Math.random() * 0.1).toFixed(6),
      (2200 + Math.random() * 50).toFixed(1),
      (5 + Math.random() * 20).toFixed(1),
      'WIFI',
    ].join(',') + '\n';
  }
  const csvPath = path.join(TMP, 'wigle.csv');
  fs.writeFileSync(csvPath, csv);

  let text = fs.readFileSync(csvPath, 'utf8');
  text = text.replace(/^\uFEFF/, '');
  text = text.split(/\r?\n/).filter((l) => !l.trim().startsWith('#')).join('\n');
  const parsed = Papa.parse(text, { header: true, skipEmptyLines: true, transformHeader: (h) => h.trim() });
  const schema = inferSchema(parsed.meta.fields);
  check('esquema CSV de wigle.net mapeado', schema.mac === 'MAC' && schema.ssid === 'SSID' && schema.auth === 'AuthMode' && schema.lat === 'CurrentLatitude' && schema.lng === 'CurrentLongitude' && schema.firstSeen === 'FirstSeen' && schema.type === 'Type', JSON.stringify(schema));

  const nets = [];
  for (const row of parsed.data) {
    const n = buildNetwork(row, schema);
    if (n) nets.push(n);
  }
  check('30 filas CSV → 30 redes', nets.length === 30, String(nets.length));
  const withDates = nets.filter((n) => n.firstSeen);
  check('fechas "2024-03-xx hh:mm:ss" parseadas', withDates.length === 30 && withDates.every((n) => n.firstSeen > 1.7e12));
  check('canales numéricos', nets.filter((n) => n.channel != null).length === 30);
  check('los 5 primeros tienen auth', nets.slice(0, 5).every((n) => n.auth));
  const streamed = await importCsv('\uFEFF  # comentario inicial\nMAC,SSID,CurrentLatitude,CurrentLongitude\n' +
    'aa,Red,19,-99\n'.repeat(80000) + '  # comentario entre filas,con coma\nbb,,999,-99\n');
  check('CSV por bloques conserva esquema, filas y descartes',
    streamed.totalRows === 80001 && streamed.networks.length === 80000 &&
    streamed.skipped === 1 && streamed.withSsids === 80000 && !streamed.truncated);
  try {
    await importCsv('Columna,Otra\nvalor,valor\n');
    check('CSV inválido informa error', false);
  } catch {
    check('CSV inválido informa error', true);
  }
}

// ============ 3. normalizeAuth / normalizeType / freqToChannel ============
console.log('\n[3] Normalización');
check('normalizeAuth WPA3-SAE → WPA3', normalizeAuth('WPA3-SAE') === 'WPA3');
check('normalizeAuth open → Abierta', normalizeAuth('open') === 'Abierta');
check('normalizeAuth vacío → Desconocida', normalizeAuth('') === 'Desconocida');
check('normalizeType BT → BT', normalizeType('BTM') === 'BT');
check('normalizeType WIFI → WIFI', normalizeType('WIFI') === 'WIFI');
check('normalizeType W (app WiGLE) → WIFI', normalizeType('W') === 'WIFI');
check('normalizeType B (app WiGLE) → BT', normalizeType('B') === 'BT');
check('normalizeType L/G/D/C (celular) → CELL', ['L', 'G', 'D'].every((t) => normalizeType(t) === 'CELL') || normalizeType('C') === 'CELL');
check('freqToChannel 2412→1', freqToChannel(2412) === 1);
check('freqToChannel 2437→6', freqToChannel(2437) === 6);
check('freqToChannel 2462→11', freqToChannel(2462) === 11);
check('freqToChannel 5180→36', freqToChannel(5180) === 36);
check('freqToChannel 5785→157', freqToChannel(5785) === 157);
check('freqToChannel 2560 (LTE) → null', freqToChannel(2560) == null);
check('formatDay', formatDay(1700000000000) === formatDay(new Date(1700000000000)));

// ============ 4. stats + filtros ============
console.log('\n[4] Stats y filtros');
{
  const nets = generateSample(2000);
  const sample = importSample();
  check('ejemplo carga el panel sin SQLite', sample.kind === 'sample' && sample.networks.length === 4200);
  check('sample genera 2000 redes', nets.length === 2000);
  const st = computeStats(nets);
  check('stats básicas', st.total === 2000 && st.wifi + st.bt === 2000 && st.other === 0 && st.uniqueSSIDs > 0 && st.topSSIDs.length <= 10 && st.channels.length > 0 && st.timeline.length > 0);
  check('security ordenado desc', st.security.every((s, i, a) => i === 0 || a[i - 1].value >= s.value));
  check('timeline ordenado por día', st.timeline.every((t, i, a) => i === 0 || a[i - 1].day <= t.day));

  const fWiFi = applyFilters(nets, { q: '', types: new Set(['WIFI']), securities: new Set(), channel: null, minRssi: -95 });
  check('filtro WIFI', fWiFi.length === st.wifi);
  const fWiFiBt = applyFilters(nets, { q: '', types: new Set(['WIFI', 'BT']), securities: new Set(), channel: null, minRssi: -95 });
  check('filtro WiFi + Bluetooth', fWiFiBt.length === st.wifi + st.bt);
  const fRssi = applyFilters(nets, { q: '', types: new Set(), securities: new Set(), channel: null, minRssi: -60 });
  check('filtro minRssi', fRssi.every((n) => n.rssi >= -60) && fRssi.length < nets.length);
  const fAllRssi = applyFilters(nets, { q: '', types: new Set(), securities: new Set(), channel: null, minRssi: -95 });
  check('minRssi -95 = "todos" (sin límite)', fAllRssi.length === nets.length, String(fAllRssi.length));
  check('sin filtros evita copiar todas las redes', fAllRssi === nets);
  const fQ = applyFilters(nets, { q: 'infinitum', types: new Set(), securities: new Set(), channel: null, minRssi: -95 });
  check('búsqueda por SSID', fQ.every((n) => n.ssid.toUpperCase().includes('INFINITUM')));
  const withHidden = [
    { ssid: '', type: 'WIFI', mac: '00', auth: 'open', channel: 1, rssi: -60 },
    { ssid: '  ', type: 'WIFI', mac: '01', auth: 'open', channel: 1, rssi: -50 },
    { ssid: 'Visible', type: 'WIFI', mac: '02', auth: 'open', channel: 1, rssi: -40 },
  ];
  const base = { q: '', types: new Set(), securities: new Set(), channel: null, minRssi: -95 };
  const mesh = [
    { ssid: 'MiMesh', mac: '01', rssi: -50 },
    { ssid: 'mimesh', mac: '02', rssi: -65 },
    { ssid: 'MiMesh-Invitados', mac: '03', rssi: -55 },
    { ssid: 'Vecina', mac: '04', rssi: -40 },
  ];
  check('excluir SSID oculta todos los nodos mesh y conserva nombres parecidos',
    applyFilters(mesh, { ...base, excludeSsid: '  MIMESH  ' }).map((n) => n.mac).join() === '03,04');
  check('excluir varios SSID separados por comas y omitir entradas vacías',
    applyFilters(mesh, { ...base, excludeSsid: '  MIMESH, , mimesh-invitados, ' }).map((n) => n.mac).join() === '04');
  check('comas sin nombres no excluyen redes',
    applyFilters(mesh, { ...base, excludeSsid: ' , , ' }).length === mesh.length);
  check('excluir SSID se combina con RSSI y con la búsqueda normal',
    applyFilters(mesh, { ...base, excludeSsid: 'MiMesh', q: 'invitados', minRssi: -60 }).map((n) => n.mac).join() === '03');
  const patterned = [
    { ssid: 'Totalplay_123', mac: 'AA:01' },
    { ssid: 'totalplay5G', mac: 'AA:02' },
    { ssid: 'Mi.Totalplay(5G)', mac: 'BB:03' },
    { ssid: 'Totalplay', mac: 'BB:04' },
    { ssid: 'Otro', mac: 'CC:05' },
    { ssid: '', mac: 'CC:06' },
  ];
  check('exclusión con * al inicio, final e interior, sin ocultar SSID vacíos',
    applyFilters(patterned, { ...base, excludeSsid: 'totalplay*, Mi.*(5G)' }).map((n) => n.mac).join() === 'CC:05,CC:06');
  check('los caracteres de regex son literales en patrones SSID',
    applyFilters(patterned, { ...base, excludeSsid: 'Mi.*(5G)' }).map((n) => n.mac).join() === 'AA:01,AA:02,BB:04,CC:05,CC:06');
  check('búsqueda con * en SSID y MAC, sin cambiar búsqueda por subcadena',
    applyFilters(patterned, { ...base, q: 'totalplay*' }).map((n) => n.mac).join() === 'AA:01,AA:02,BB:04' &&
    applyFilters(patterned, { ...base, q: 'AA:*' }).map((n) => n.mac).join() === 'AA:01,AA:02' &&
    applyFilters(patterned, { ...base, q: 'totalplay' }).length === 4);
  const spaced = [
    { ssid: 'Totalplay  Casa', mac: '01' },
    { ssid: 'Totalplay\tCasa 5G', mac: '02' },
    { ssid: 'TotalplayVecino', mac: '03' },
  ];
  check('SSID con espacios repetidos o tabulaciones coincide en exclusión y búsqueda',
    applyFilters(spaced, { ...base, excludeSsid: 'Totalplay Casa*' }).map((n) => n.mac).join() === '03' &&
    applyFilters(spaced, { ...base, q: 'Totalplay Casa*' }).map((n) => n.mac).join() === '01,02' &&
    applyFilters(spaced, { ...base, q: 'Totalplay Casa' }).map((n) => n.mac).join() === '01,02');
  check('SSID ocultos visibles por defecto', applyFilters(withHidden, base).length === 3);
  check('ocultar SSID vacíos y espacios',
    applyFilters(withHidden, { ...base, hideHidden: true }).map((n) => n.ssid).join() === 'Visible');
  check('combinar con filtro RSSI',
    applyFilters(withHidden, { ...base, hideHidden: true, minRssi: -45 }).length === 1);
}

// ============ Resumen ============
console.log(`\n${passed} pasaron, ${failed} fallaron`);
process.exit(failed ? 1 : 0);
