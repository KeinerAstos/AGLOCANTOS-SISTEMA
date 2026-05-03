const express = require('express');
const router = express.Router();
const db = require('../config/db');

router.get('/search', (req, res) => {
  const search = req.query.q || "";
  const likeSearch = `%${search}%`;

  const sql = `
    SELECT l.id_lote, l.id_producto, i.nombre, l.precio_compra, l.cantidad_actual 
        FROM lotes l 
        INNER JOIN inventario i ON l.id_producto = i.id_producto 
        WHERE i.nombre LIKE ? 
        LIMIT 10
  `;

  db.query(sql, [likeSearch], (err, result) => {
    if (err) {
      return res.status(500).json({ error: "Error en la consulta" });
    }

    const data = result.map(row => ({
      id_lote: Number(row.id_lote),
      id_producto: Number(row.id_producto),
      nombre: row.nombre,
      precio_compra: Number(row.precio_compra),
      stock: Number(row.cantidad_actual)
    }));

    res.json(data);
  });
});

module.exports = router;