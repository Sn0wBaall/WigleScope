// Importador de datos de WiGLE: SQLite (.db/.sqlite) y CSV (export de la app o wigle.net).
// Todo corre en el navegador usando sql.js (SQLite en WebAssembly).
//
// Los backups SQLite de la app WiGLE tienen un esquema de 2 tablas:
//   location  -> una fila por ESCANEO: bssid, level, lat, lon, altitude, accuracy, time
//   network   -> una fila por RED ÚNICA: bssid, ssid, frequency, capabilities, type, ...
// Por eso unimos ambas: los puntos del mapa salen de `location` y se enriquecen
// (ssid, seguridad, canal, tipo) con la información de `network`.

// importamos el build UMD clásico: el "exports.browser" de sql.js (sql-wasm-browser.js)
// no exporta nada en un navegador real (ninguna rama CJS/AMD se cumple)
import initSqlJs from 'sql.js/dist/sql-wasm.js';
import sqlWasmUrl from 'sql.js/dist/sql-wasm.wasm?url';
import { inferSchema, schemaScore, hasUsableSchema } from './schema.js';
import { normalizeType } from './wigle.js';
import { forEachRow } from './sqlite-rows.js';
import { importCsv } from './csv.js';
import {
  buildNetwork,
  str,
  normKey,
  channelFromValue,
  choosePointAndMetaTables,
} from './normalize.js';

const MAX_ROWS = 500000; // tope de seguridad para DBs gigantes

let _SQL = null;
async function getSQL() {
  if (!_SQL) _SQL = await initSqlJs({ locateFile: () => sqlWasmUrl });
  return _SQL;
}

const SQLITE_MAGIC = [0x53, 0x51, 0x4c, 0x69, 0x74, 0x65]; // "SQLite"

function detectFormat(bytes) {
  if (bytes.length >= 16) {
    let ok = true;
    for (let i = 0; i < SQLITE_MAGIC.length; i++) {
      if (bytes[i] !== SQLITE_MAGIC[i]) {
        ok = false;
        break;
      }
    }
    if (ok) return 'sqlite';
  }
  return 'csv';
}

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

async function importSqlite(bytes, onProgress) {
  const SQL = await getSQL();
  const db = new SQL.Database(bytes);
  try {
    const tables = getTableInfo(db);

    if (!tables.length) {
      throw new Error('El archivo SQLite no tiene tablas.');
    }

    // Tabla de puntos (coordenadas): la candidata usable con MÁS filas (normalmente `location`)
    // Tabla de metadatos de red (con SSID): otra tabla distinta con mac + ssid (normalmente `network`)
    const { points, meta } = choosePointAndMetaTables(tables);

    if (!points) {
      throw new Error(
        'No se encontró una tabla con columnas de WiGLE (MAC, latitud, longitud). Revisa que el archivo sea un export de WiGLE.'
      );
    }

    // Leemos la tabla de metadatos completa (bssid -> {ssid, auth, channel, type})
    const netInfo = new Map();
    if (meta) {
      forEachRow(db, meta.name, MAX_ROWS, (o) => {
        const key = normKey(o[meta.schema.mac]);
        if (!key) return;
        netInfo.set(key, {
          ssid: str(o[meta.schema.ssid]),
          auth: str(o[meta.schema.auth]),
          channel: channelFromValue(o[meta.schema.channel]),
          type: o[meta.schema.type] == null ? null : normalizeType(o[meta.schema.type]),
        });
      });
    }

    // Leemos los puntos y los enriquecemos con la info de `network`
    const networks = [];
    let skipped = 0;
    const truncated = points.count > MAX_ROWS || (meta && meta.count > MAX_ROWS);
    const metaUsed = meta ? netInfo.size : 0;
    let withSsids = 0;
    forEachRow(db, points.name, MAX_ROWS, (raw) => {
      const n = buildNetwork(raw, points.schema);
      if (!n) {
        skipped++;
        return;
      }
      const info = netInfo.get(normKey(n.mac));
      if (info) {
        if (!n.ssid) n.ssid = info.ssid;
        if (!n.auth) n.auth = info.auth;
        if (n.channel == null) n.channel = info.channel;
        if (info.type) n.type = info.type;
      }
      if (n.ssid) withSsids++;
      networks.push(n);
    }, (count) => onProgress(Math.min(99, Math.round(count / Math.min(points.count, MAX_ROWS) * 100))));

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
  } finally {
    db.close();
  }
}

export async function importFile(file, onProgress = () => {}) {
  const header = new Uint8Array(await file.slice(0, 16).arrayBuffer());
  if (detectFormat(header) === 'sqlite') return importSqlite(new Uint8Array(await file.arrayBuffer()), onProgress);
  return importCsv(file, onProgress);
}
