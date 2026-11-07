// sql.js devuelve todas las filas de exec de una vez: limita la consulta antes de materializarlas.
export function readRows(db, name, limit) {
  const res = db.exec(`SELECT * FROM "${name.replace(/"/g, '""')}" LIMIT ${limit}`);
  return { columns: res.length ? res[0].columns : [], rows: res.length ? res[0].values : [] };
}
