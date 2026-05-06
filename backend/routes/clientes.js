const express = require('express');
const router = express.Router();
const db = require('../config/db');

// ===============================
// BUSCAR CLIENTE
// ===============================
router.get('/search_cliente', (req, res) => {
  const search = String(req.query.q || "").toLowerCase().trim();

  const sql = `
    SELECT 
      id_cliente, 
      nombre, 
      direccion,
      telefono
    FROM clientes
    WHERE LOWER(nombre) LIKE ?
    ORDER BY nombre ASC
    LIMIT 10
  `;

  const likeSearch = `%${search}%`;

  db.query(sql, [likeSearch], (err, result) => {
    if (err) {
      console.error("❌ Error buscando cliente:", err);
      return res.status(500).json({
        success: false,
        message: "Error buscando cliente",
        error: err.sqlMessage || err.message
      });
    }

    const data = result.map(row => ({
      id_cliente: Number(row.id_cliente),
      nombre: row.nombre,
      direccion: row.direccion,
      telefono: row.telefono
    }));

    return res.json(data);
  });
});


// ===============================
// CREAR CLIENTE
// ===============================
router.post('/crear_cliente', (req, res) => {
  console.log("📥 BODY CREAR CLIENTE:", req.body);

  const { nombre_cliente, direccion, telefono } = req.body;

  if (!nombre_cliente || !telefono) {
    return res.status(400).json({
      success: false,
      message: "Nombre y teléfono son obligatorios",
      recibido: req.body
    });
  }

  const sql = `
    INSERT INTO clientes 
    (nombre, direccion, telefono)
    VALUES (?, ?, ?)
  `;

  db.query(sql, [nombre_cliente, direccion || '', telefono], (err, result) => {
    if (err) {
      console.error("❌ Error creando cliente:", err);
      return res.status(500).json({
        success: false,
        message: "Error creando cliente",
        error: err.sqlMessage || err.message
      });
    }

    return res.json({
      success: true,
      message: "Cliente creado correctamente",
      id_cliente: result.insertId
    });
  });
});


// ===============================
// LISTA GENERAL DE CLIENTES
// ===============================
router.get('/lista_clientes', (req, res) => {
  const sql = `
    SELECT 
      id_cliente,
      nombre,
      direccion,
      telefono
    FROM clientes
    ORDER BY nombre ASC
  `;

  db.query(sql, (err, result) => {
    if (err) {
      console.error("❌ Error listando clientes:", err);
      return res.status(500).json({
        success: false,
        message: "Error listando clientes",
        error: err.sqlMessage || err.message
      });
    }

    return res.json(result);
  });
});


// ===============================
// LISTA DE CLIENTES CON DEUDA
// ===============================
router.get('/lista_deuda', (req, res) => {
  const sql = `
    SELECT 
      cli.id_cliente AS id_cliente,
      cli.nombre AS nombre,
      SUM(fac.precio_venta * fac.cantidad) AS precio_venta
    FROM clientes AS cli
    INNER JOIN facturas_f AS fac 
      ON cli.id_cliente = fac.id_cliente
    GROUP BY cli.id_cliente, cli.nombre
    HAVING SUM(fac.precio_venta * fac.cantidad) > 0
    ORDER BY precio_venta DESC
  `;

  db.query(sql, (err, result) => {
    if (err) {
      console.error("❌ Error listando deuda:", err);
      return res.status(500).json({
        success: false,
        message: "Error listando clientes con deuda",
        error: err.sqlMessage || err.message
      });
    }

    return res.json(result);
  });
});


// ===============================
// TOTAL DEUDA
// ===============================
router.get('/total_deuda', (req, res) => {
  const sql = `
    SELECT 
      COALESCE(SUM(precio_venta * cantidad), 0) AS total 
    FROM facturas_f
  `;

  db.query(sql, (err, result) => {
    if (err) {
      console.error("❌ Error calculando total deuda:", err);
      return res.status(500).json({
        success: false,
        message: "Error calculando total deuda",
        error: err.sqlMessage || err.message
      });
    }

    return res.json(result);
  });
});


// ===============================
// DETALLE FACTURAS DE CLIENTE
// ===============================
router.get('/detalle_factura/:id', (req, res) => {
  const idCliente = Number(req.params.id);

  if (!idCliente || Number.isNaN(idCliente)) {
    return res.status(400).json({
      success: false,
      message: "ID de cliente inválido"
    });
  }

  const sql = `
    SELECT 
      id_factura,
      SUM(precio_venta * cantidad) AS total,
      DATE_FORMAT(fecha_venta, '%Y-%m-%d') AS fecha_venta
    FROM facturas_f
    WHERE id_cliente = ?
    GROUP BY id_factura, fecha_venta
    ORDER BY fecha_venta DESC, id_factura DESC
  `;

  db.query(sql, [idCliente], (err, result) => {
    if (err) {
      console.error("❌ Error consultando detalle factura:", err);
      return res.status(500).json({
        success: false,
        message: "Error consultando facturas del cliente",
        error: err.sqlMessage || err.message
      });
    }

    return res.json(result);
  });
});


// ===============================
// CANCELAR / SALDAR FACTURA
// ===============================
router.post('/cancelar_factura', (req, res) => {
  console.log("📥 BODY CANCELAR FACTURA:", req.body);

  const { id_factura, fecha_cancelacion } = req.body;

  if (!id_factura || !fecha_cancelacion) {
    return res.status(400).json({
      success: false,
      message: "Faltan datos requeridos",
      recibido: req.body
    });
  }

  const idFactura = Number(id_factura);

  if (!idFactura || Number.isNaN(idFactura)) {
    return res.status(400).json({
      success: false,
      message: "ID de factura inválido"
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

      const sqlExiste = `
        SELECT id_factura
        FROM facturas_f
        WHERE id_factura = ?
        LIMIT 1
      `;

      connection.query(sqlExiste, [idFactura], (err, rows) => {
        if (err) {
          return connection.rollback(() => {
            connection.release();
            console.error("❌ Error verificando factura:", err);
            return res.status(500).json({
              success: false,
              message: "Error verificando factura",
              error: err.sqlMessage || err.message
            });
          });
        }

        if (!rows || rows.length === 0) {
          return connection.rollback(() => {
            connection.release();
            return res.status(404).json({
              success: false,
              message: "Factura no encontrada o ya fue cancelada"
            });
          });
        }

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

        connection.query(sqlInsert, [fecha_cancelacion, idFactura], (err, resultInsert) => {
          if (err) {
            return connection.rollback(() => {
              connection.release();
              console.error("❌ Error insertando factura cancelada:", err);
              return res.status(500).json({
                success: false,
                message: "Error insertando factura cancelada",
                error: err.sqlMessage || err.message
              });
            });
          }

          if (resultInsert.affectedRows === 0) {
            return connection.rollback(() => {
              connection.release();
              return res.status(404).json({
                success: false,
                message: "No se encontraron registros para cancelar"
              });
            });
          }

          const sqlDelete = `
            DELETE FROM facturas_f 
            WHERE id_factura = ?
          `;

          connection.query(sqlDelete, [idFactura], (err, resultDelete) => {
            if (err) {
              return connection.rollback(() => {
                connection.release();
                console.error("❌ Error eliminando factura pendiente:", err);
                return res.status(500).json({
                  success: false,
                  message: "Error eliminando factura pendiente",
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
                    message: "Error confirmando cancelación",
                    error: err.sqlMessage || err.message
                  });
                });
              }

              connection.release();

              return res.json({
                success: true,
                message: "Factura cancelada exitosamente",
                registros_movidos: resultInsert.affectedRows,
                registros_eliminados: resultDelete.affectedRows
              });
            });
          });
        });
      });
    });
  });
});

module.exports = router;