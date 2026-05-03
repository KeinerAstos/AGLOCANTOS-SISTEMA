const express = require('express');
const router = express.Router();
const db = require('../config/db');



router.get('/search_producto', (req, res) => {
  const query = req.query.q || '';

  const sql = `
    SELECT 
        l.id_lote, 
        l.id_producto, 
        i.nombre, 
        l.precio_compra, 
        l.cantidad_actual AS stock
    FROM 
        lotes AS l
    JOIN 
        inventario AS i ON l.id_producto = i.id_producto
    WHERE 
        LOWER(i.nombre) LIKE ? 
        OR CAST(l.id_producto AS CHAR) LIKE ?
    ORDER BY 
        l.cantidad_actual DESC, l.id_lote ASC 
    LIMIT 10
  `;

  const like = `%${query.toLowerCase()}%`;

  db.query(sql, [like, like], (err, result) => {
    if (err) {
      console.error(err);
      return res.status(500).json({ error: "Error en la búsqueda" });
    }

    res.json(result);
  });
});

router.get('/lotes/:id', (req, res) => {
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
      console.error(err);
      return res.status(500).json({ error: "Error al obtener lotes" });
    }

    res.json(result); // 👈 esto devuelve el array igual que PHP
  });
});

// 🧾 INSERTAR FACTURA FIANZA
router.post('/fianza', (req, res) => {
  const { id_factura, fecha_venta, id_cliente, productos } = req.body;

  // 🔒 VALIDACIONES
  if (!id_factura || !fecha_venta || !id_cliente) {
    return res.status(400).json({
      success: false,
      message: "Faltan datos principales de la factura"
    });
  }

  if (!Array.isArray(productos) || productos.length === 0) {
    return res.status(400).json({
      success: false,
      message: "No hay productos en la factura"
    });
  }

  // Validar cada producto
  for (let i = 0; i < productos.length; i++) {
    const p = productos[i];

    if (!p.id_producto || !p.id_lote || !p.cantidad || !p.precio_venta) {
      return res.status(400).json({
        success: false,
        message: `Datos incompletos en el producto ${i + 1}`
      });
    }

    if (p.cantidad <= 0 || p.precio_venta <= 0) {
      return res.status(400).json({
        success: false,
        message: `Valores inválidos en el producto ${i + 1}`
      });
    }
  }

  // 🚀 TRANSACCIÓN
  db.beginTransaction(err => {
    if (err) {
      return res.status(500).json({
        success: false,
        message: "Error iniciando transacción"
      });
    }

    const sql = `
      INSERT INTO facturas_f 
      (id_factura, id_producto, cantidad, precio_venta, fecha_venta, id_cliente, id_lote)
      VALUES ?
    `;

    const values = productos.map(p => [
      Number(id_factura),
      Number(p.id_producto),
      Number(p.cantidad),
      Number(p.precio_venta),
      fecha_venta,
      Number(id_cliente),
      Number(p.id_lote)
    ]);

    db.query(sql, [values], (err) => {
      if (err) {
        return db.rollback(() => {
          console.error("❌ Error SQL:", err);
          res.status(500).json({
            success: false,
            message: "Error al insertar la factura",
            error: err.sqlMessage
          });
        });
      }

      // ✅ COMMIT
      db.commit(err => {
        if (err) {
          return db.rollback(() => {
            res.status(500).json({
              success: false,
              message: "Error al confirmar la transacción"
            });
          });
        }

        res.json({
          success: true,
          message: `Factura #${id_factura} guardada correctamente`
        });
      });
    });
  });
});
module.exports = router;