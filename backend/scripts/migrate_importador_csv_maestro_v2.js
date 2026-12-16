const path = require("path");
require("dotenv").config({
  path: path.resolve(__dirname, "..", ".env"),
});

const db = require("../config/db");

(async () => {
  const pool = db.promise();
  try {
    const [dbRows] = await pool.query("SELECT DATABASE() AS db");
    const database = dbRows[0]?.db;
    if (!database) throw new Error("No se pudo determinar la base de datos activa.");

    const [tableRows] = await pool.query(
      `SELECT COUNT(*) AS total
         FROM information_schema.tables
        WHERE table_schema = ?
          AND table_name = 'produccion_despiece_piezas'`,
      [database]
    );

    if (!Number(tableRows[0]?.total || 0)) {
      throw new Error("No existe la tabla produccion_despiece_piezas.");
    }

    const [columnRows] = await pool.query(
      `SELECT COUNT(*) AS total
         FROM information_schema.columns
        WHERE table_schema = ?
          AND table_name = 'produccion_despiece_piezas'
          AND column_name = 'canto_detalle_json'`,
      [database]
    );

    if (!Number(columnRows[0]?.total || 0)) {
      await pool.query(
        `ALTER TABLE produccion_despiece_piezas
           ADD COLUMN canto_detalle_json TEXT NULL AFTER canto_ancho_2`
      );
      console.log("DB_COLUMN_ADDED=canto_detalle_json");
    } else {
      console.log("DB_COLUMN_EXISTS=canto_detalle_json");
    }

    await pool.end();
    process.exit(0);
  } catch (error) {
    console.error(error.stack || error.message);
    try { await pool.end(); } catch (_) {}
    process.exit(1);
  }
})();