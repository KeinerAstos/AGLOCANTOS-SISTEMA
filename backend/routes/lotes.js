const express = require('express');
const router = express.Router();
const db = require('../config/db');

router.get('/:id', (req, res) => {
  const id_producto = req.params.id;

  const sql = `
    SELECT 
      id_lote, 
      precio_compra, 
      cantidad_actual, 
      fecha_ingreso
    FROM lotes
    WHERE id_producto = ?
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