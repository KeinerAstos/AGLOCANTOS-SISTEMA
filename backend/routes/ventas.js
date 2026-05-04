const express = require('express');
const router = express.Router();
const db = require('../config/db');

// INSERTAR VENTA
router.post('/', (req, res) => {
  console.log("BODY RECIBIDO EN VENTA:", req.body);

  const { id_producto, id_lote, cantidad_venta, precio_venta, fecha_venta } = req.body;
  if (!id_producto || !id_lote || !cantidad_venta || !precio_venta || !fecha_venta) {
    return res.status(400).json({
      success: false,
      message: "Faltan datos para registrar la venta"
    });
  }

  db.beginTransaction(err => {
    if (err) {
      console.error("Error iniciando transacción:", err);
      return res.status(500).json({ success: false, message: err.sqlMessage || err.message });
    }

    const sqlStock = `
      SELECT cantidad_actual 
      FROM lotes 
      WHERE id_lote = ? AND id_producto = ?
      FOR UPDATE
    `;

    db.query(sqlStock, [id_lote, id_producto], (err, rows) => {
      if (err) {
        return db.rollback(() => {
          console.error("Error consultando lote:", err);
          res.status(500).json({ success: false, message: err.sqlMessage || err.message });
        });
      }

      if (rows.length === 0) {
        return db.rollback(() => {
          res.status(400).json({ success: false, message: "El lote no existe para ese producto" });
        });
      }

      const stockActual = Number(rows[0].cantidad_actual);
      const cantidad = Number(cantidad_venta);

      if (cantidad <= 0) {
        return db.rollback(() => {
          res.status(400).json({ success: false, message: "La cantidad debe ser mayor a cero" });
        });
      }


      const sqlInsert = `
        INSERT INTO ventas 
        (id_producto, id_lote, cantidad_venta, precio_venta, fecha_venta) 
        VALUES (?, ?, ?, ?, ?)
      `;

      db.query(
        sqlInsert,
        [id_producto, id_lote, cantidad, Number(precio_venta), fecha_venta],
        (err) => {
          if (err) {
            return db.rollback(() => {
              console.error("Error insertando venta:", err);
              res.status(500).json({ success: false, message: err.sqlMessage || err.message });
            });
          }

          const sqlUpdate = `
            UPDATE lotes 
            SET cantidad_actual = cantidad_actual - ? 
            WHERE id_lote = ?
          `;

          db.query(sqlUpdate, [cantidad, id_lote], (err) => {
            if (err) {
              return db.rollback(() => {
                console.error("Error actualizando lote:", err);
                res.status(500).json({ success: false, message: err.sqlMessage || err.message });
              });
            }

            db.commit(err => {
              if (err) {
                return db.rollback(() => {
                  console.error("Error haciendo commit:", err);
                  res.status(500).json({ success: false, message: err.sqlMessage || err.message });
                });
              }

              res.json({
                success: true,
                message: "Venta registrada correctamente"
              });
            });
          });
        }
      );
    });
  });
});
// LISTAR

router.get('/', (req, res) => {
  const sql = `
      SELECT 
              V.id_venta AS id_venta,
              V.id_producto AS id_producto, 
              I.nombre AS nombre, 
              V.cantidad_venta AS cantidad_venta, 
              L.precio_compra AS precio_compra, -- Ahora viene de la tabla lotes
              V.precio_venta AS precio_venta,
              (V.cantidad_venta * L.precio_compra) AS total_compra, -- Cálculo real basado en el lote
              (V.cantidad_venta * V.precio_venta) AS total_venta, 
              V.fecha_venta AS fecha_venta
          FROM ventas V
          JOIN lotes L ON V.id_lote = L.id_lote -- Vinculamos por el ID de Lote
          JOIN inventario I ON I.id_producto = V.id_producto -- Solo para traer el nombre
          ORDER BY V.fecha_venta DESC, V.id_venta DESC
    `;

  db.query(sql, (err, result) => {
    if (err) return res.status(500).json(err);
    res.json(result);
  });
});


router.delete('/:id', (req, res) => {
  const id_venta = req.params.id;

  // 1. Obtener info de la venta
  const sqlInfo = `
      SELECT id_lote, cantidad_venta 
      FROM ventas 
      WHERE id_venta = ?
    `;

  db.query(sqlInfo, [id_venta], (err, result) => {
    if (err) return res.status(500).json({ success: false, message: "Error DB" });

    if (result.length === 0) {
      return res.json({ success: false, message: "Venta no encontrada" });
    }

    const { id_lote, cantidad_venta } = result[0];

    // 2. Iniciar transacción
    db.beginTransaction(err => {
      if (err) return res.status(500).json({ success: false });

      // 3. Devolver stock
      const sqlUpdate = `
          UPDATE lotes 
          SET cantidad_actual = cantidad_actual + ? 
          WHERE id_lote = ?
        `;

      db.query(sqlUpdate, [cantidad_venta, id_lote], (err) => {
        if (err) {
          return db.rollback(() =>
            res.status(500).json({ success: false, message: "Error actualizando stock" })
          );
        }

        // 4. Eliminar venta
        const sqlDelete = `
            DELETE FROM ventas 
            WHERE id_venta = ?
          `;

        db.query(sqlDelete, [id_venta], (err) => {
          if (err) {
            return db.rollback(() =>
              res.status(500).json({ success: false, message: "Error eliminando venta" })
            );
          }

          // 5. Commit final
          db.commit(err => {
            if (err) {
              return db.rollback(() =>
                res.status(500).json({ success: false, message: "Error commit" })
              );
            }

            res.json({ success: true });
          });
        });
      });
    });
  });
});

module.exports = router;