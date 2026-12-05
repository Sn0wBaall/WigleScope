import Papa from 'papaparse';
import { inferSchema, hasUsableSchema } from './schema.js';
import { buildNetwork } from './normalize.js';

const MAX_ROWS = 500000;

export function importCsv(file, onProgress = () => {}) {
  return new Promise((resolve, reject) => {
    const networks = [];
    let schema;
    let totalRows = 0;
    let skipped = 0;
    let withSsids = 0;
    Papa.parse(file, {
      header: true,
      comments: '#',
      beforeFirstChunk: (chunk) => chunk.replace(/^[ \t]+#.*(?:\r?\n|$)/gm, ''),
      skipEmptyLines: true,
      transformHeader: (h) => h.replace(/^\uFEFF/, '').trim(),
      chunkSize: 1024 * 1024,
      chunk({ data, meta }, parser) {
        if (!schema) {
          schema = inferSchema(meta.fields || []);
          if (!hasUsableSchema(schema)) {
            reject(new Error('El CSV no tiene las columnas esperadas de WiGLE (MAC, CurrentLatitude, CurrentLongitude...).'));
            parser.abort();
            return;
          }
        }
        for (const raw of data) {
          if (String(raw[meta.fields[0]] ?? '').trimStart().startsWith('#')) continue;
          totalRows++;
          if (totalRows > MAX_ROWS) continue;
          const n = buildNetwork(raw, schema);
          if (n) {
            networks.push(n);
            if (n.ssid) withSsids++;
          } else skipped++;
        }
        if (file.size) onProgress(Math.min(99, Math.round(meta.cursor / file.size * 100)));
      },
      complete() {
        if (!schema) {
          reject(new Error('El CSV no tiene las columnas esperadas de WiGLE (MAC, CurrentLatitude, CurrentLongitude...).'));
          return;
        }
        resolve({ kind: 'csv', table: null, metaTable: null, metaUsed: 0, totalRows, truncated: totalRows > MAX_ROWS, skipped, schema, networks, withSsids });
      },
      error(err) { reject(err); },
    });
  });
}
