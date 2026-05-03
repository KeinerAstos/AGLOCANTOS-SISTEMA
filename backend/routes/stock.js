const express = require('express');
const router = express.Router();
const db = require('../config/db');

router.get('/stock', (req, res) => {

  const sql = `
    SELECT 
        i.id_producto, 
        MAX(i.nombre) AS nombre, 
        
        /* Precio del lote más reciente */
        COALESCE(
          (SELECT precio_compra 
           FROM lotes 
           WHERE id_producto = i.id_producto 
           ORDER BY id_lote DESC 
           LIMIT 1), 0
        ) AS precio_compra, 

        COALESCE(v.total_ventas, 0) AS total_venta, 
        COALESCE(e.total_entrada, 0) AS total_entrada,
        COALESCE(f.total_fianza, 0) AS total_fianza,
        COALESCE(c.total_cancelado, 0) AS total_cancelado,

        /* Lógica de stock */
        (
          COALESCE(e.total_entrada, 0) 
          - COALESCE(v.total_ventas, 0) 
          - COALESCE(f.total_fianza, 0) 
          - COALESCE(c.total_cancelado, 0)
        ) AS stock

    FROM inventario AS i

    LEFT JOIN 
      (SELECT id_producto, SUM(cantidad_venta) AS total_ventas 
       FROM ventas 
       GROUP BY id_producto) AS v 
    ON v.id_producto = i.id_producto

    LEFT JOIN 
      (SELECT id_producto, SUM(cantidad) AS total_entrada 
       FROM entrada 
       GROUP BY id_producto) AS e 
    ON e.id_producto = i.id_producto

    LEFT JOIN 
      (SELECT id_producto, SUM(cantidad) AS total_fianza 
       FROM facturas_f 
       GROUP BY id_producto) AS f 
    ON f.id_producto = i.id_producto

    LEFT JOIN 
      (SELECT id_producto, SUM(cantidad) AS total_cancelado 
       FROM facturas_c 
       GROUP BY id_producto) AS c 
    ON c.id_producto = i.id_producto

    GROUP BY i.id_producto
  `;

  db.query(sql, (err, result) => {
    if (err) {
      console.error(err);
      return res.status(500).json({ error: "Error en la consulta" });
    }

    res.json(result);
  });

});
module.exports = router;