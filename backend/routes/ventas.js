const express = require('express');
const router = express.Router();
const db = require('../config/db');

// ===============================
// REGISTRAR VENTA
// ===============================
router.post('/', (req, res) => {
  console.log("📥 BODY RECIBIDO EN /ventas:", req.body);

  const {
    id_producto,
    id_lote,
    cantidad_venta,
    precio_venta,
    fecha_venta
  } = req.body;

  if (!id_producto || !id_lote || !cantidad_venta || !precio_venta || !fecha_venta) {
    return res.status(400).json({
      success: false,
      message: "Faltan datos para registrar la venta",
      recibido: req.body
    });
  }

  const idProducto = Number(id_producto);
  const idLote = Number(id_lote);
  const cantidad = Number(cantidad_venta);
  const precioVenta = Number(precio_venta);

  if (
    Number.isNaN(idProducto) ||
    Number.isNaN(idLote) ||
    Number.isNaN(cantidad) ||
    Number.isNaN(precioVenta)
  ) {
    return res.status(400).json({
      success: false,
      message: "Datos numéricos inválidos"
    });
  }

  if (cantidad <= 0) {
    return res.status(400).json({
      success: false,
      message: "La cantidad debe ser mayor a cero"
    });
  }

  if (precioVenta <= 0) {
    return res.status(400).json({
      success: false,
      message: "El precio de venta debe ser mayor a cero"
    });
  }

  db.getConnection((err, connection) => {
    if (err) {
      console.error("❌ Error obteniendo conexión:", err);
      return res.status(500).json({
        success: false,
        message: "Error conectando con la base de datos",
        error: err.sqlMessage || err.message
      });
    }

    connection.beginTransaction((err) => {
      if (err) {
        connection.release();
        console.error("❌ Error iniciando transacción:", err);
        return res.status(500).json({
          success: false,
          message: "Error iniciando transacción",
          error: err.sqlMessage || err.message
        });
      }

      const sqlStock = `
        SELECT cantidad_actual
        FROM lotes
        WHERE id_lote = ? AND id_producto = ?
        FOR UPDATE
      `;

      connection.query(sqlStock, [idLote, idProducto], (err, rows) => {
        if (err) {
          return connection.rollback(() => {
            connection.release();
            console.error("❌ Error consultando lote:", err);
            return res.status(500).json({
              success: false,
              message: "Error consultando lote",
              error: err.sqlMessage || err.message
            });
          });
        }

        if (!rows || rows.length === 0) {
          return connection.rollback(() => {
            connection.release();
            return res.status(400).json({
              success: false,
              message: "El lote no existe para ese producto"
            });
          });
        }

        const stockActual = Number(rows[0].cantidad_actual);

        console.log("📦 STOCK ACTUAL:", stockActual);
        console.log("📦 CANTIDAD A VENDER:", cantidad);

        /*
          Si quieres impedir vender más del stock disponible,
          descomenta este bloque.

        if (cantidad > stockActual) {
          return connection.rollback(() => {
            connection.release();
            return res.status(400).json({
              success: false,
              message: `Stock insuficiente. Disponible: ${stockActual}`
            });
          });
        }
        */

        const sqlInsert = `
          INSERT INTO ventas
          (id_producto, id_lote, cantidad_venta, precio_venta, fecha_venta)
          VALUES (?, ?, ?, ?, ?)
        `;

        connection.query(
          sqlInsert,
          [idProducto, idLote, cantidad, precioVenta, fecha_venta],
          (err, resultInsert) => {
            if (err) {
              return connection.rollback(() => {
                connection.release();
                console.error("❌ Error insertando venta:", err);
                return res.status(500).json({
                  success: false,
                  message: "Error insertando venta",
                  error: err.sqlMessage || err.message
                });
              });
            }

            const sqlUpdate = `
              UPDATE lotes
              SET cantidad_actual = cantidad_actual - ?
              WHERE id_lote = ?
            `;

            connection.query(sqlUpdate, [cantidad, idLote], (err) => {
              if (err) {
                return connection.rollback(() => {
                  connection.release();
                  console.error("❌ Error actualizando lote:", err);
                  return res.status(500).json({
                    success: false,
                    message: "Error actualizando stock del lote",
                    error: err.sqlMessage || err.message
                  });
                });
              }

              connection.commit((err) => {
                if (err) {
                  return connection.rollback(() => {
                    connection.release();
                    console.error("❌ Error haciendo commit:", err);
                    return res.status(500).json({
                      success: false,
                      message: "Error confirmando la venta",
                      error: err.sqlMessage || err.message
                    });
                  });
                }

                connection.release();

                return res.json({
                  success: true,
                  message: "Venta registrada correctamente",
                  id_venta: resultInsert.insertId,
                  total_venta: cantidad * precioVenta
                });
              });
            });
          }
        );
      });
    });
  });
});


// ===============================
// LISTAR VENTAS
// ===============================

// ===============================
// LISTAR VENTAS / HISTORIAL PAGINADO
// ===============================
// Mantiene la misma ruta:
// GET /ventas
// GET /ventas?limitDias=10&page=1
// GET /ventas?fecha=2026-05-24

router.get('/', (req, res) => {
  const fecha = req.query.fecha ? String(req.query.fecha).trim() : "";

  const limitDias = Math.min(
    Math.max(Number(req.query.limitDias) || 10, 1),
    30
  );

  const page = Math.max(Number(req.query.page) || 1, 1);
  const offset = (page - 1) * limitDias;

  const baseSelect = `
    SELECT
      V.id_venta AS id_venta,
      V.id_producto AS id_producto,
      V.id_lote AS id_lote,
      I.nombre AS nombre,
      V.cantidad_venta AS cantidad_venta,
      L.precio_compra AS precio_compra,
      V.precio_venta AS precio_venta,
      (V.cantidad_venta * L.precio_compra) AS total_compra,
      (V.cantidad_venta * V.precio_venta) AS total_venta,
      DATE_FORMAT(V.fecha_venta, '%Y-%m-%d') AS fecha_venta,
      DATE_FORMAT(V.fecha_venta, '%Y-%m-%d') AS fecha_dia
    FROM ventas V
    JOIN lotes L ON V.id_lote = L.id_lote
    JOIN inventario I ON I.id_producto = V.id_producto
  `;

  // ===============================
  // CASO 1: BUSCAR UNA FECHA EXACTA
  // ===============================
  if (fecha) {
    const sqlFecha = `
      ${baseSelect}
      WHERE DATE(V.fecha_venta) = ?
      ORDER BY V.fecha_venta DESC, V.id_venta DESC
    `;

    db.query(sqlFecha, [fecha], (err, ventas) => {
      if (err) {
        console.error("❌ Error listando ventas por fecha:", err);
        return res.status(500).json({
          success: false,
          message: "Error listando ventas por fecha",
          error: err.sqlMessage || err.message
        });
      }

      const totalDia = ventas.reduce((total, venta) => {
        return total + Number(venta.total_venta || 0);
      }, 0);

      return res.json({
        success: true,
        modo: "fecha",
        fecha,
        page: 1,
        limitDias: 1,
        hasMore: false,
        dias: [
          {
            fecha,
            cantidad_ventas: ventas.length,
            total_dia: totalDia,
            ventas
          }
        ]
      });
    });

    return;
  }

  // ===============================
  // CASO 2: ÚLTIMOS N DÍAS CON VENTAS
  // ===============================
  const sqlDias = `
    SELECT DATE_FORMAT(fecha_venta, '%Y-%m-%d') AS fecha
    FROM ventas
    GROUP BY DATE_FORMAT(fecha_venta, '%Y-%m-%d')
    ORDER BY fecha DESC
    LIMIT ? OFFSET ?
  `;

  db.query(sqlDias, [limitDias + 1, offset], (err, diasRows) => {
    if (err) {
      console.error("❌ Error consultando días de ventas:", err);
      return res.status(500).json({
        success: false,
        message: "Error consultando días de ventas",
        error: err.sqlMessage || err.message
      });
    }

    const hasMore = diasRows.length > limitDias;
    const diasPagina = diasRows.slice(0, limitDias);
    const fechas = diasPagina.map((row) => row.fecha);

    if (fechas.length === 0) {
      return res.json({
        success: true,
        modo: "ultimos",
        page,
        limitDias,
        hasMore: false,
        dias: []
      });
    }

    const placeholders = fechas.map(() => "?").join(",");

    const sqlVentas = `
      ${baseSelect}
      WHERE DATE_FORMAT(V.fecha_venta, '%Y-%m-%d') IN (${placeholders})
      ORDER BY V.fecha_venta DESC, V.id_venta DESC
    `;

    db.query(sqlVentas, fechas, (err, ventasRows) => {
      if (err) {
        console.error("❌ Error consultando historial de ventas:", err);
        return res.status(500).json({
          success: false,
          message: "Error consultando historial de ventas",
          error: err.sqlMessage || err.message
        });
      }

      const dias = fechas.map((fechaDia) => {
        const ventasDia = ventasRows.filter((venta) => {
          return String(venta.fecha_dia) === String(fechaDia);
        });

        const totalDia = ventasDia.reduce((total, venta) => {
          return total + Number(venta.total_venta || 0);
        }, 0);

        return {
          fecha: fechaDia,
          cantidad_ventas: ventasDia.length,
          total_dia: totalDia,
          ventas: ventasDia
        };
      });

      return res.json({
        success: true,
        modo: "ultimos",
        page,
        limitDias,
        hasMore,
        dias
      });
    });
  });
});

// ===============================
// ELIMINAR VENTA
// ===============================
router.delete('/:id', (req, res) => {
  const idVenta = Number(req.params.id);

  if (!idVenta || Number.isNaN(idVenta)) {
    return res.status(400).json({
      success: false,
      message: "ID de venta inválido"
    });
  }

  db.getConnection((err, connection) => {
    if (err) {
      console.error("❌ Error obteniendo conexión:", err);
      return res.status(500).json({
        success: false,
        message: "Error conectando con la base de datos",
        error: err.sqlMessage || err.message
      });
    }

    connection.beginTransaction((err) => {
      if (err) {
        connection.release();
        console.error("❌ Error iniciando transacción:", err);
        return res.status(500).json({
          success: false,
          message: "Error iniciando transacción",
          error: err.sqlMessage || err.message
        });
      }

      const sqlInfo = `
        SELECT id_lote, cantidad_venta
        FROM ventas
        WHERE id_venta = ?
        LIMIT 1
      `;

      connection.query(sqlInfo, [idVenta], (err, result) => {
        if (err) {
          return connection.rollback(() => {
            connection.release();
            console.error("❌ Error consultando venta:", err);
            return res.status(500).json({
              success: false,
              message: "Error consultando venta",
              error: err.sqlMessage || err.message
            });
          });
        }

        if (!result || result.length === 0) {
          return connection.rollback(() => {
            connection.release();
            return res.status(404).json({
              success: false,
              message: "Venta no encontrada"
            });
          });
        }

        const idLote = result[0].id_lote;
        const cantidadVenta = Number(result[0].cantidad_venta);

        const sqlUpdate = `
          UPDATE lotes
          SET cantidad_actual = cantidad_actual + ?
          WHERE id_lote = ?
        `;

        connection.query(sqlUpdate, [cantidadVenta, idLote], (err) => {
          if (err) {
            return connection.rollback(() => {
              connection.release();
              console.error("❌ Error devolviendo stock:", err);
              return res.status(500).json({
                success: false,
                message: "Error devolviendo stock al lote",
                error: err.sqlMessage || err.message
              });
            });
          }

          const sqlDelete = `
            DELETE FROM ventas
            WHERE id_venta = ?
          `;

          connection.query(sqlDelete, [idVenta], (err) => {
            if (err) {
              return connection.rollback(() => {
                connection.release();
                console.error("❌ Error eliminando venta:", err);
                return res.status(500).json({
                  success: false,
                  message: "Error eliminando venta",
                  error: err.sqlMessage || err.message
                });
              });
            }

            connection.commit((err) => {
              if (err) {
                return connection.rollback(() => {
                  connection.release();
                  console.error("❌ Error haciendo commit:", err);
                  return res.status(500).json({
                    success: false,
                    message: "Error confirmando eliminación",
                    error: err.sqlMessage || err.message
                  });
                });
              }

              connection.release();

              return res.json({
                success: true,
                message: "Venta eliminada correctamente"
              });
            });
          });
        });
      });
    });
  });
});

module.exports = router;