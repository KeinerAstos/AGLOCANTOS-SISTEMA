const express = require('express');
const router = express.Router();
const db = require('../config/db');

router.get('/:id', (req, res) => {
  const id_producto = req.params.id;

  const sql = `
    SELECT 
      l.id_lote,
      l.precio_compra,
      l.cantidad_actual,
      l.fecha_ingreso,
      l.id_propietario_inventario,
      l.id_inversion,
      l.codigo_lote_inversion,
      COALESCE(pi.nombre, 'Inventario de la empresa') AS propietario_nombre,
      COALESCE(pi.tipo, 'EMPRESA') AS propietario_tipo,
      inv.codigo AS inversion_codigo
    FROM lotes l
    LEFT JOIN propietarios_inventario pi
      ON pi.id_propietario = l.id_propietario_inventario
    LEFT JOIN inversiones inv
      ON inv.id_inversion = l.id_inversion
    WHERE l.id_producto = ?
    ORDER BY fecha_ingreso DESC
  `;

  db.query(sql, [id_producto], (err, result) => {
    if (err) {
      return res.status(500).json({ error: "Error en la consulta" });
    }

    res.json(result);
  });
});

module.exports = router;