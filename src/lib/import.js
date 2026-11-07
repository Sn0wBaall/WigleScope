// Importador de datos de WiGLE: SQLite (.db/.sqlite) y CSV (export de la app o wigle.net).
// Todo corre en el navegador usando sql.js (SQLite en WebAssembly).
//
// Los backups SQLite de la app WiGLE tienen un esquema de 2 tablas:
//   location  -> una fila por ESCANEO: bssid, level, lat, lon, altitude, accuracy, time
//   network   -> una fila por RED ÚNICA: bssid, ssid, frequency, capabilities, type, ...
// Por eso unimos ambas: los puntos del mapa salen de `location` y se enriquecen
// (ssid, seguridad, canal, tipo) con la información de `network`.

import Papa from 'papaparse';
// importamos el build UMD clásico: el "exports.browser" de sql.js (sql-wasm-browser.js)
// no exporta nada en un navegador real (ninguna rama CJS/AMD se cumple)
import initSqlJs from 'sql.js/dist/sql-wasm.js';
import sqlWasmUrl from 'sql.js/dist/sql-wasm.wasm?url';
import { inferSchema, schemaScore, hasUsableSchema } from './schema.js';
import { normalizeType } from './wigle.js';
import { readRows } from './sqlite-rows.js';
import {
  buildNetwork,
  rowToObject,
  str,
  normKey,
  channelFromValue,
  choosePointAndMetaTables,
  joinNetworkInfo,
} from './normalize.js';

const MAX_ROWS = 500000; // tope de seguridad para DBs gigantes

let _SQL = null;
async function getSQL() {
  if (!_SQL) _SQL = await initSqlJs({ locateFile: () => sqlWasmUrl });
  return _SQL;
}

const SQLITE_MAGIC = [0x53, 0x51, 0x4c, 0x69, 0x74, 0x65]; // "SQLite"

async function detectFormat(bytes) {
  if (bytes.length >= 16) {
    const head = new Uint8Array(bytes.slice(0, 16));
    let ok = true;
    for (let i = 0; i < SQLITE_MAGIC.length; i++) {
      if (head[i] !== SQLITE_MAGIC[i]) {
        ok = false;
        break;
      }
    }
    if (ok) return 'sqlite';
  }
  return 'csv';
}

// (helpers de normalización importados desde ./normalize.js)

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
    const countRes = db.exec(`SELECT COUNT(*) FROM "${name.replace(/"/g, '""')}"`);
    const count = countRes.length ? countRes[0].values[0][0] : 0;
    const schema = inferSchema(columns);
    tables.push({ name, columns, count, schema, score: schemaScore(schema), usable: hasUsableSchema(schema) });
  }
  return tables;
}

async function importSqlite(bytes) {
  const SQL = await getSQL();
  const db = new SQL.Database(bytes);
  const tables = getTableInfo(db);

  if (!tables.length) {
    db.close();
    throw new Error('El archivo SQLite no tiene tablas.');
  }

  // Tabla de puntos (coordenadas): la candidata usable con MÁS filas (normalmente `location`)
  // Tabla de metadatos de red (con SSID): otra tabla distinta con mac + ssid (normalmente `network`)
  const { points, meta } = choosePointAndMetaTables(tables);

  if (!points) {
    db.close();
    throw new Error(
      'No se encontró una tabla con columnas de WiGLE (MAC, latitud, longitud). Revisa que el archivo sea un export de WiGLE.'
    );
  }

  // Leemos la tabla de metadatos completa (bssid -> {ssid, auth, channel, type})
  const netInfo = new Map();
  if (meta) {
    const { columns, rows } = readRows(db, meta.name, MAX_ROWS);
    for (let i = 0; i < rows.length; i++) {
      const o = rowToObject(columns, rows[i]);
      const key = normKey(o[meta.schema.mac]);
      if (!key) continue;
      netInfo.set(key, {
        ssid: str(o[meta.schema.ssid]),
        auth: str(o[meta.schema.auth]),
        channel: channelFromValue(o[meta.schema.channel]),
        type: o[meta.schema.type] == null ? null : normalizeType(o[meta.schema.type]),
      });
    }
  }

  // Leemos los puntos y los enriquecemos con la info de `network`
  const { columns, rows } = readRows(db, points.name, MAX_ROWS);
  db.close();

  const networks = [];
  let skipped = 0;
  const truncated = points.count > MAX_ROWS || (meta && meta.count > MAX_ROWS);
  const metaUsed = meta ? netInfo.size : 0;

  for (let i = 0; i < rows.length; i++) {
    const raw = rowToObject(columns, rows[i]);
    const n = buildNetwork(raw, points.schema);
    if (!n) {
      skipped++;
      continue;
    }
    networks.push(n);
  }

  joinNetworkInfo(networks, netInfo);

  const withSsids = networks.filter((n) => n.ssid).length;

  return {
    kind: 'sqlite',
    table: points.name,
    metaTable: meta ? meta.name : null,
    metaUsed,
    totalRows: points.count,
    truncated,
    skipped,
    schema: points.schema,
    networks,
    withSsids,
  };
}

function importCsv(text) {
  // Quita BOM y líneas de comentario/encabezado tipo "# ..."
  let clean = text.replace(/^\uFEFF/, '');
  clean = clean
    .split(/\r?\n/)
    .filter((line) => !line.trim().startsWith('#'))
    .join('\n');

  const parsed = Papa.parse(clean, {
    header: true,
    skipEmptyLines: true,
    transformHeader: (h) => h.trim(),
  });

  const fields = parsed.meta && parsed.meta.fields ? parsed.meta.fields : [];
  const schema = inferSchema(fields);
  if (!hasUsableSchema(schema)) {
    throw new Error(
      'El CSV no tiene las columnas esperadas de WiGLE (MAC, CurrentLatitude, CurrentLongitude...).'
    );
  }

  const rawRows = parsed.data || [];
  const networks = [];
  let skipped = 0;
  const truncated = rawRows.length > MAX_ROWS;
  const stopAt = Math.min(rawRows.length, MAX_ROWS);

  for (let i = 0; i < stopAt; i++) {
    const n = buildNetwork(rawRows[i], schema);
    if (n) networks.push(n);
    else skipped++;
  }

  return {
    kind: 'csv',
    table: null,
    metaTable: null,
    metaUsed: 0,
    totalRows: rawRows.length,
    truncated,
    skipped,
    schema,
    networks,
    withSsids: networks.filter((n) => n.ssid).length,
  };
}

export async function importFile(file) {
  const buf = await file.arrayBuffer();
  const bytes = new Uint8Array(buf);
  const format = await detectFormat(bytes);
  if (format === 'sqlite') return importSqlite(bytes);
  const text = new TextDecoder('utf-8').decode(bytes);
  return importCsv(text);
}
