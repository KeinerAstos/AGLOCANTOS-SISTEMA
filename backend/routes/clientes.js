const express = require('express');
const router = express.Router();
const db = require('../config/db');


router.get('/search_cliente', (req, res) => {
  const search = (req.query.q || "").toLowerCase();

  const sql = `
    SELECT id_cliente, nombre, direccion
    FROM clientes
    WHERE LOWER(nombre) LIKE ?
    LIMIT 10
  `;

  const likeSearch = `%${search}%`;

  db.query(sql, [likeSearch], (err, result) => {
    if (err) {
      return res.status(500).json({
        error: "Error en la consulta"
      });
    }

    const data = result.map(row => ({
      id_cliente: Number(row.id_cliente),
      nombre: row.nombre,
      direccion: row.direccion
    }));

    res.json(data);
  });
});

router.post('/crear_cliente', (req, res) => {
  const { nombre_cliente, direccion, telefono } = req.body;

  const sql = `
    INSERT INTO clientes (nombre, direccion, telefono)
    VALUES (?, ?, ?)
  `;

  db.query(sql, [nombre_cliente, direccion, telefono], (err, result) => {
    if (err) return res.status(500).json(err);
    res.json({ success: true });
  });
});


router.get('/lista_clientes', (req, res) => {

  const sql = `SELECT * FROM clientes ORDER BY nombre ASC`; 

  db.query(sql, (err, result) => {
    if (err) {
      return res.status(500).json({ error: "Error en la consulta" });
    }

    res.json(result);
  });
});


router.get('/lista_deuda', (req, res) => {

  const sql = `SELECT cli.id_cliente as id_cliente, cli.nombre as nombre ,sum(precio_venta*cantidad) as precio_venta 
from clientes as cli, facturas_f as fac 
where cli.id_cliente = fac.id_cliente 
group by (cli.id_cliente)`; 

  db.query(sql, (err, result) => {
    if (err) {
      return res.status(500).json({ error: "Error en la consulta" });
    }

    res.json(result);
  });
});

router.get('/total_deuda', (req, res) => {

  const sql = `
  SELECT SUM(precio_venta * cantidad) AS total FROM facturas_f
  `; 

  db.query(sql, (err, result) => {
    if (err) {
      return res.status(500).json({ error: "Error en la consulta" });
    }

    res.json(result);
  });
});


router.get('/detalle_factura/:id', (req, res) => {
  const sql = `
    SELECT 
                id_factura, 
                SUM(precio_venta*cantidad) AS total, 
                fecha_venta 
            FROM facturas_f 
            WHERE id_cliente = ? 
            GROUP BY id_factura, fecha_venta
  `;

  db.query(sql, [req.params.id], (err, result) => {
    if (err) return res.status(500).json(err);
    res.json(result);
  });
});

router.post('/cancelar_factura', (req, res) => {
  const { id_factura, fecha_cancelacion } = req.body;

  // Validación
  if (!id_factura || !fecha_cancelacion) {
    return res.json({ success: false, message: 'Faltan datos requeridos' });
  }

  db.beginTransaction(err => {
    if (err) return res.status(500).json({ success: false, error: err });

    // 1. Insertar en facturas_c
    const sqlInsert = `
 INSERT INTO facturas_c 
(
  id_factura,
  id_producto,
  id_lote,
  cantidad,
  precio_venta,
  fecha_venta,
  id_cliente,
  fecha_cancelacion
)
SELECT 
  id_factura,
  id_producto,
  id_lote,
  cantidad,
  precio_venta,
  fecha_venta,
  id_cliente,
  ?
FROM facturas_f
WHERE id_factura = ?
    `;

    db.query(sqlInsert, [fecha_cancelacion, id_factura], (err, result) => {
      if (err) {
        return db.rollback(() =>
          res.status(500).json({ success: false, message: 'Error insertando', error: err })
        );
      }

      // 2. Eliminar de facturas_f
      const sqlDelete = `DELETE FROM facturas_f WHERE id_factura = ?`;

      db.query(sqlDelete, [id_factura], (err) => {
        if (err) {
          return db.rollback(() =>
            res.status(500).json({ success: false, message: 'Error eliminando', error: err })
          );
        }

        // 3. Commit final
        db.commit(err => {
          if (err) {
            return db.rollback(() =>
              res.status(500).json({ success: false, message: 'Error commit', error: err })
            );
          }

          res.json({ success: true, message: 'Factura cancelada exitosamente' });
        });
      });
    });
  });
});

module.exports = router;