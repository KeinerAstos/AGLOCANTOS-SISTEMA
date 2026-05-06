const express = require('express');
const router = express.Router();
const db = require('../config/db');


// ===============================
// BUSCAR PRODUCTO PARA FACTURA
// ===============================
router.get('/search_producto', (req, res) => {
  const query = String(req.query.q || '').trim().toLowerCase();

  const sql = `
    SELECT 
      l.id_lote,
      l.id_producto,
      i.nombre,
      l.precio_compra,
      l.cantidad_actual AS stock
    FROM lotes AS l
    JOIN inventario AS i 
      ON l.id_producto = i.id_producto
    WHERE 
      LOWER(i.nombre) LIKE ?
      OR CAST(l.id_producto AS CHAR) LIKE ?
    ORDER BY 
      l.cantidad_actual DESC,
      l.id_lote ASC
    LIMIT 10
  `;

  const like = `%${query}%`;

  db.query(sql, [like, like], (err, result) => {
    if (err) {
      console.error("❌ Error buscando producto:", err);
      return res.status(500).json({
        success: false,
        message: "Error en la búsqueda de productos",
        error: err.sqlMessage || err.message
      });
    }

    return res.json(result);
  });
});


// ===============================
// OBTENER LOTES POR PRODUCTO
// ===============================
router.get('/lotes/:id', (req, res) => {
  const idProducto = Number(req.params.id);

  if (!idProducto || Number.isNaN(idProducto)) {
    return res.status(400).json({
      success: false,
      message: "ID de producto inválido"
    });
  }

  const sql = `
    SELECT 
      id_lote,
      precio_compra,
      cantidad_actual,
      DATE_FORMAT(fecha_ingreso, '%Y-%m-%d') AS fecha_ingreso
    FROM lotes
    WHERE id_producto = ?
    ORDER BY fecha_ingreso DESC, id_lote DESC
  `;

  db.query(sql, [idProducto], (err, result) => {
    if (err) {
      console.error("❌ Error obteniendo lotes:", err);
      return res.status(500).json({
        success: false,
        message: "Error al obtener lotes",
        error: err.sqlMessage || err.message
      });
    }

    return res.json(result);
  });
});


// ===============================
// INSERTAR FACTURA FIANZA
// ===============================
router.post('/fianza', (req, res) => {
  console.log("📥 BODY FACTURA FIANZA:", req.body);

  const {
    id_factura,
    fecha_venta,
    id_cliente,
    productos
  } = req.body;

  if (!id_factura || !fecha_venta || !id_cliente) {
    return res.status(400).json({
      success: false,
      message: "Faltan datos principales de la factura",
      recibido: req.body
    });
  }

  if (!Array.isArray(productos) || productos.length === 0) {
    return res.status(400).json({
      success: false,
      message: "No hay productos en la factura"
    });
  }

  const idFactura = Number(id_factura);
  const idCliente = Number(id_cliente);

  if (!idFactura || Number.isNaN(idFactura)) {
    return res.status(400).json({
      success: false,
      message: "Número de factura inválido"
    });
  }

  if (!idCliente || Number.isNaN(idCliente)) {
    return res.status(400).json({
      success: false,
      message: "Cliente inválido"
    });
  }

  for (let i = 0; i < productos.length; i++) {
    const p = productos[i];

    const idProducto = Number(p.id_producto);
    const idLote = Number(p.id_lote);
    const cantidad = Number(p.cantidad);
    const precioVenta = Number(p.precio_venta);

    if (!idProducto || !idLote || !cantidad || !precioVenta) {
      return res.status(400).json({
        success: false,
        message: `Datos incompletos en el producto ${i + 1}`,
        producto: p
      });
    }

    if (
      Number.isNaN(idProducto) ||
      Number.isNaN(idLote) ||
      Number.isNaN(cantidad) ||
      Number.isNaN(precioVenta)
    ) {
      return res.status(400).json({
        success: false,
        message: `Datos numéricos inválidos en el producto ${i + 1}`,
        producto: p
      });
    }

    if (cantidad <= 0 || precioVenta <= 0) {
      return res.status(400).json({
        success: false,
        message: `Cantidad o precio inválido en el producto ${i + 1}`,
        producto: p
      });
    }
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

      const sqlValidarFactura = `
        SELECT id_factura
        FROM facturas_f
        WHERE id_factura = ?
        LIMIT 1
      `;

      connection.query(sqlValidarFactura, [idFactura], (err, facturaExistente) => {
        if (err) {
          return rollback("Error validando factura existente", err);
        }

        if (facturaExistente.length > 0) {
          return rollback(`La factura #${idFactura} ya existe`, null, 409);
        }

        validarLotes(0);
      });

      function validarLotes(index) {
        if (index >= productos.length) {
          return insertarFactura();
        }

        const p = productos[index];

        const sqlLote = `
          SELECT 
            id_lote,
            id_producto,
            cantidad_actual
          FROM lotes
          WHERE id_lote = ? AND id_producto = ?
          FOR UPDATE
        `;

        connection.query(
          sqlLote,
          [Number(p.id_lote), Number(p.id_producto)],
          (err, rows) => {
            if (err) {
              return rollback(`Error validando lote del producto ${index + 1}`, err);
            }

            if (!rows || rows.length === 0) {
              return rollback(`El lote del producto ${index + 1} no existe`, null, 400);
            }

            /*
              Si quieres impedir vender más del stock disponible,
              descomenta este bloque.

            const stockActual = Number(rows[0].cantidad_actual);
            const cantidad = Number(p.cantidad);

            if (cantidad > stockActual) {
              return rollback(
                `Stock insuficiente en el producto ${index + 1}. Disponible: ${stockActual}`,
                null,
                400
              );
            }
            */

            validarLotes(index + 1);
          }
        );
      }

      function insertarFactura() {
        const sqlInsert = `
          INSERT INTO facturas_f
          (
            id_factura,
            id_producto,
            cantidad,
            precio_venta,
            fecha_venta,
            id_cliente,
            id_lote
          )
          VALUES ?
        `;

        const values = productos.map(p => [
          idFactura,
          Number(p.id_producto),
          Number(p.cantidad),
          Number(p.precio_venta),
          fecha_venta,
          idCliente,
          Number(p.id_lote)
        ]);

        connection.query(sqlInsert, [values], (err, resultInsert) => {
          if (err) {
            return rollback("Error al insertar la factura", err);
          }

          actualizarStock(0, resultInsert.affectedRows);
        });
      }

      function actualizarStock(index, registrosInsertados) {
        if (index >= productos.length) {
          return finalizar(registrosInsertados);
        }

        const p = productos[index];

        const sqlUpdateStock = `
          UPDATE lotes
          SET cantidad_actual = cantidad_actual - ?
          WHERE id_lote = ?
        `;

        connection.query(
          sqlUpdateStock,
          [Number(p.cantidad), Number(p.id_lote)],
          (err) => {
            if (err) {
              return rollback(`Error actualizando stock del producto ${index + 1}`, err);
            }

            actualizarStock(index + 1, registrosInsertados);
          }
        );
      }

      function finalizar(registrosInsertados) {
        connection.commit((err) => {
          if (err) {
            return rollback("Error al confirmar la transacción", err);
          }

          connection.release();

          return res.json({
            success: true,
            message: `Factura #${idFactura} guardada correctamente`,
            registros_insertados: registrosInsertados
          });
        });
      }

      function rollback(message, err, statusCode = 500) {
        return connection.rollback(() => {
          connection.release();

          if (err) {
            console.error(`❌ ${message}:`, err);
          }

          return res.status(statusCode).json({
            success: false,
            message,
            error: err ? (err.sqlMessage || err.message) : null
          });
        });
      }
    });
  });
});


module.exports = router;