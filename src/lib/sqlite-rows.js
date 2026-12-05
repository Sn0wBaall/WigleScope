// sql.js devuelve todas las filas de exec de una vez: limita la consulta antes de materializarlas.
export function readRows(db, name, limit) {
  const res = db.exec(`SELECT * FROM "${name.replace(/"/g, '""')}" LIMIT ${limit}`);
  return { columns: res.length ? res[0].columns : [], rows: res.length ? res[0].values : [] };
}

export function forEachRow(db, name, limit, visit, onProgress) {
  const stmt = db.prepare(`SELECT * FROM "${name.replace(/"/g, '""')}" LIMIT ${limit}`);
  try {
    let count = 0;
    while (stmt.step()) {
      visit(stmt.getAsObject());
      if (++count % 5000 === 0) onProgress?.(count);
    }
  } finally {
    stmt.free();
  }
}
