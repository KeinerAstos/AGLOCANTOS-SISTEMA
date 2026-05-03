const express = require('express');
const router = express.Router();
const db = require('../config/db');


// 🔍 BUSCAR PRODUCTOS
router.get('/search', (req, res) => {
  const q = `%${req.query.q || ''}%`;

  const sql = `
    SELECT i.id_producto, i.nombre, 
          (SELECT l.precio_compra FROM lotes l WHERE l.id_producto = i.id_producto ORDER BY l.id_lote DESC LIMIT 1) as precio_compra
          FROM inventario i 
          WHERE i.nombre LIKE ? 
          LIMIT 10
  `;

  db.query(sql, [q], (err, result) => {
    if (err) return res.status(500).json(err);
    res.json(result);
  });
});


// 📦 OBTENER LOTES DE UN PRODUCTO
router.get('/lotes/:id', (req, res) => {
  const sql = `
    SELECT id_lote, precio_compra, cantidad_actual, fecha_ingreso 
        FROM lotes 
        WHERE id_producto = ? 
        ORDER BY fecha_ingreso DESC
  `;

  db.query(sql, [req.params.id], (err, result) => {
    if (err) return res.status(500).json(err);
    res.json(result);
  });
});


// ➕ CREAR PRODUCTO
router.post('/producto', (req, res) => {
  const { nombre_producto, stock_inicial, precio_compra_inicial } = req.body;

  const sql = `
    INSERT INTO inventario (nombre, precio_compra)
    VALUES (?, ?)
  `;

  db.query(sql, [nombre_producto, precio_compra_inicial], (err, result) => {
    if (err) return res.status(500).json(err);

    // crear lote inicial si hay stock
    if (stock_inicial > 0) {
      const sqlLote = `
        INSERT INTO lotes (id_producto, precio_compra, cantidad_actual, fecha_ingreso)
        VALUES (?, ?, ?, NOW())
      `;

      db.query(sqlLote, [result.insertId, precio_compra_inicial, stock_inicial]);
    }

    res.json({ success: true });
  });
});


// 📥 ENTRADA DE INVENTARIO
router.post('/entrada', (req, res) => {
  const {
    id_lote_seleccionado,
    id_producto,
    id_compra,
    cantidad_entrada,
    precio_compra_lote,
    fecha_compra
  } = req.body;

  const cantidad = Number(cantidad_entrada);
  const precio = Number(precio_compra_lote);

  // 🔥 Iniciar transacción
  db.beginTransaction(err => {
    if (err) return res.status(500).json(err);

    // 🧩 ESCENARIO 1: lote manual
    if (id_lote_seleccionado) {

      const sql = `
        UPDATE lotes 
        SET cantidad_actual = cantidad_actual + ?, 
            cantidad_inicial = cantidad_inicial + ?
        WHERE id_lote = ?
      `;

      db.query(sql, [cantidad, cantidad, id_lote_seleccionado], err => {
        if (err) return rollback(res, err);

        registrarEntrada();
      });

    } else {

      // 🧩 ESCENARIO 2: buscar lote por precio
      const check = `
        SELECT id_lote 
        FROM lotes 
        WHERE id_producto = ? 
        AND precio_compra = ? 
        AND cantidad_actual >= 0
        LIMIT 1
      `;

      db.query(check, [id_producto, precio], (err, result) => {
        if (err) return rollback(res, err);

        if (result.length > 0) {
          // ✅ EXISTE → actualizar
          const id_lote = result[0].id_lote;

          const update = `
            UPDATE lotes 
            SET cantidad_actual = cantidad_actual + ?, 
                cantidad_inicial = cantidad_inicial + ?
            WHERE id_lote = ?
          `;

          db.query(update, [cantidad, cantidad, id_lote], err => {
            if (err) return rollback(res, err);

            registrarEntrada();
          });

        } else {
          // 🆕 NO EXISTE → crear lote
          const insert = `
            INSERT INTO lotes 
            (id_producto, id_compra, cantidad_inicial, cantidad_actual, precio_compra, fecha_ingreso)
            VALUES (?, ?, ?, ?, ?, ?)
          `;

          db.query(insert, [id_producto, id_compra, cantidad, cantidad, precio, fecha_compra], err => {
            if (err) return rollback(res, err);

            registrarEntrada();
          });
        }
      });
    }

    // 📌 función interna para historial
    function registrarEntrada() {
      const sqlHist = `
        INSERT INTO entrada (id_compra, id_producto, cantidad, fecha_compra)
        VALUES (?, ?, ?, ?)
      `;

      db.query(sqlHist, [id_compra, id_producto, cantidad, fecha_compra], err => {
        if (err) return rollback(res, err);

        db.commit(err => {
          if (err) return rollback(res, err);

          res.json({ success: true });
        });
      });
    }

    function rollback(res, err) {
      return db.rollback(() => {
        res.status(500).json({ success: false, error: err });
      });
    }

  });
});

// 📊 RESUMEN INVENTARIO
router.get('/resumen', (req, res) => {
  const sql = `
    SELECT 
            i.id_producto,
            i.nombre,
            (SELECT COALESCE(SUM(l.cantidad_actual), 0) 
             FROM lotes l 
             WHERE l.id_producto = i.id_producto) AS stock_total,
            (SELECT l2.precio_compra 
             FROM lotes l2 
             WHERE l2.id_producto = i.id_producto 
             ORDER BY l2.id_lote DESC LIMIT 1) AS precio_compra
        FROM inventario i
        ORDER BY i.nombre ASC
  `;

  db.query(sql, (err, result) => {
    if (err) return res.status(500).json(err);
    res.json(result);
  });
});


module.exports = router;