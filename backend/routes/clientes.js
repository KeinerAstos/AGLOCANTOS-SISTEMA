const express = require('express');
const router = express.Router();
const db = require('../config/db');

// ===============================
// HELPERS
// ===============================
function getPagination(req, defaultLimit = 10, maxLimit = 50) {
  const limitRaw = Number(req.query.limit || defaultLimit);
  const pageRaw = Number(req.query.page || 1);

  const limit = Math.min(
    Math.max(Number.isNaN(limitRaw) ? defaultLimit : limitRaw, 1),
    maxLimit
  );

  const page = Math.max(Number.isNaN(pageRaw) ? 1 : pageRaw, 1);
  const offset = (page - 1) * limit;

  return { limit, page, offset };
}

function getSearch(req) {
  return String(req.query.q || '').trim();
}

// ===============================
// BUSCAR CLIENTE
// GET /clientes/search_cliente?q=texto
// ===============================
router.get('/search_cliente', (req, res) => {
  const search = getSearch(req).toLowerCase();

  const sql = `
    SELECT 
      id_cliente, 
      nombre, 
      direccion,
      telefono
    FROM clientes
    WHERE LOWER(nombre) LIKE ?
       OR CAST(id_cliente AS CHAR) LIKE ?
       OR telefono LIKE ?
    ORDER BY nombre ASC
    LIMIT 10
  `;

  const likeSearch = `%${search}%`;

  db.query(sql, [likeSearch, likeSearch, likeSearch], (err, result) => {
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
// POST /clientes/crear_cliente
// ===============================
router.post('/crear_cliente', (req, res) => {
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

  db.query(sql, [nombre_cliente.trim(), direccion || '', telefono.trim()], (err, result) => {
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
// RESUMEN CARTERA
// GET /clientes/resumen_cartera
// ===============================
router.get('/resumen_cartera', (req, res) => {
  const sql = `
    SELECT
      COALESCE(SUM(fac.precio_venta * fac.cantidad), 0) AS total_cartera,
      COUNT(DISTINCT fac.id_cliente) AS clientes_con_deuda,
      COUNT(DISTINCT fac.id_factura) AS facturas_pendientes,
      COALESCE(AVG(cliente_deuda.total_cliente), 0) AS promedio_por_cliente
    FROM facturas_f fac
    LEFT JOIN (
      SELECT 
        id_cliente,
        SUM(precio_venta * cantidad) AS total_cliente
      FROM facturas_f
      GROUP BY id_cliente
    ) AS cliente_deuda
      ON cliente_deuda.id_cliente = fac.id_cliente
  `;

  db.query(sql, (err, result) => {
    if (err) {
      console.error("❌ Error calculando resumen cartera:", err);
      return res.status(500).json({
        success: false,
        message: "Error calculando resumen cartera",
        error: err.sqlMessage || err.message
      });
    }

    return res.json(result[0] || {
      total_cartera: 0,
      clientes_con_deuda: 0,
      facturas_pendientes: 0,
      promedio_por_cliente: 0
    });
  });
});

// ===============================
// LISTA GENERAL DE CLIENTES PAGINADA
// GET /clientes/lista_clientes?page=1&limit=10&q=texto
// ===============================
router.get('/lista_clientes', (req, res) => {
  const { limit, page, offset } = getPagination(req, 10, 50);
  const search = getSearch(req);

  const where = search
    ? `WHERE nombre LIKE ? OR telefono LIKE ? OR CAST(id_cliente AS CHAR) LIKE ?`
    : '';

  const params = search ? [`%${search}%`, `%${search}%`, `%${search}%`] : [];

  const sqlData = `
    SELECT 
      id_cliente,
      nombre,
      direccion,
      telefono
    FROM clientes
    ${where}
    ORDER BY id_cliente DESC
    LIMIT ? OFFSET ?
  `;

  const sqlCount = `
    SELECT COUNT(*) AS total
    FROM clientes
    ${where}
  `;

  db.query(sqlCount, params, (err, countRows) => {
    if (err) {
      console.error("❌ Error contando clientes:", err);
      return res.status(500).json({
        success: false,
        message: "Error contando clientes",
        error: err.sqlMessage || err.message
      });
    }

    db.query(sqlData, [...params, limit, offset], (err, result) => {
      if (err) {
        console.error("❌ Error listando clientes:", err);
        return res.status(500).json({
          success: false,
          message: "Error listando clientes",
          error: err.sqlMessage || err.message
        });
      }

      const total = Number(countRows[0]?.total || 0);

      return res.json({
        data: result,
        pagination: {
          page,
          limit,
          total,
          totalPages: Math.ceil(total / limit)
        }
      });
    });
  });
});

// ===============================
// LISTA DE CLIENTES CON DEUDA PAGINADA
// GET /clientes/lista_deuda?page=1&limit=8&q=texto&nivel=todos|alta|media|baja
// ===============================
router.get('/lista_deuda', (req, res) => {
  const { limit, page, offset } = getPagination(req, 8, 50);
  const search = getSearch(req);
  const nivel = String(req.query.nivel || 'todos').toLowerCase();

  const havingParts = [`SUM(fac.precio_venta * fac.cantidad) > 0`];
  const params = [];

  let where = '';

  if (search) {
    where = `
      WHERE cli.nombre LIKE ?
         OR CAST(cli.id_cliente AS CHAR) LIKE ?
         OR cli.telefono LIKE ?
    `;
    params.push(`%${search}%`, `%${search}%`, `%${search}%`);
  }

  if (nivel === 'alta') {
    havingParts.push(`SUM(fac.precio_venta * fac.cantidad) >= 500000`);
  }

  if (nivel === 'media') {
    havingParts.push(`SUM(fac.precio_venta * fac.cantidad) >= 100000`);
    havingParts.push(`SUM(fac.precio_venta * fac.cantidad) < 500000`);
  }

  if (nivel === 'baja') {
    havingParts.push(`SUM(fac.precio_venta * fac.cantidad) < 100000`);
  }

  const baseQuery = `
    FROM clientes AS cli
    INNER JOIN facturas_f AS fac 
      ON cli.id_cliente = fac.id_cliente
    ${where}
    GROUP BY cli.id_cliente, cli.nombre, cli.telefono
    HAVING ${havingParts.join(' AND ')}
  `;

  const sqlData = `
    SELECT 
      cli.id_cliente AS id_cliente,
      cli.nombre AS nombre,
      cli.telefono AS telefono,
      SUM(fac.precio_venta * fac.cantidad) AS deuda,
      COUNT(DISTINCT fac.id_factura) AS facturas_pendientes,
      MAX(fac.fecha_venta) AS ultima_factura
    ${baseQuery}
    ORDER BY deuda DESC
    LIMIT ? OFFSET ?
  `;

  const sqlCount = `
    SELECT COUNT(*) AS total
    FROM (
      SELECT cli.id_cliente
      ${baseQuery}
    ) AS deuda_clientes
  `;

  db.query(sqlCount, params, (err, countRows) => {
    if (err) {
      console.error("❌ Error contando deuda:", err);
      return res.status(500).json({
        success: false,
        message: "Error contando clientes con deuda",
        error: err.sqlMessage || err.message
      });
    }

    db.query(sqlData, [...params, limit, offset], (err, result) => {
      if (err) {
        console.error("❌ Error listando deuda:", err);
        return res.status(500).json({
          success: false,
          message: "Error listando clientes con deuda",
          error: err.sqlMessage || err.message
        });
      }

      const total = Number(countRows[0]?.total || 0);

      return res.json({
        data: result.map(row => ({
          id_cliente: Number(row.id_cliente),
          nombre: row.nombre,
          telefono: row.telefono,
          deuda: Number(row.deuda || 0),
          facturas_pendientes: Number(row.facturas_pendientes || 0),
          ultima_factura: row.ultima_factura
        })),
        pagination: {
          page,
          limit,
          total,
          totalPages: Math.ceil(total / limit)
        }
      });
    });
  });
});

// ===============================
// TOTAL DEUDA
// Se deja por compatibilidad
// GET /clientes/total_deuda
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
// DETALLE FACTURAS DE CLIENTE LIMITADO
// GET /clientes/detalle_factura/:id?page=1&limit=5
// ===============================
router.get('/detalle_factura/:id', (req, res) => {
  const idCliente = Number(req.params.id);
  const { limit, page, offset } = getPagination(req, 5, 30);

  if (!idCliente || Number.isNaN(idCliente)) {
    return res.status(400).json({
      success: false,
      message: "ID de cliente inválido"
    });
  }

  const sqlCount = `
    SELECT COUNT(*) AS total
    FROM (
      SELECT id_factura
      FROM facturas_f
      WHERE id_cliente = ?
      GROUP BY id_factura, fecha_venta
    ) AS facturas_cliente
  `;

  const sqlData = `
    SELECT 
      id_factura,
      SUM(precio_venta * cantidad) AS total,
      DATE_FORMAT(fecha_venta, '%Y-%m-%d') AS fecha_venta,
      COUNT(*) AS items
    FROM facturas_f
    WHERE id_cliente = ?
    GROUP BY id_factura, fecha_venta
    ORDER BY fecha_venta DESC, id_factura DESC
    LIMIT ? OFFSET ?
  `;

  db.query(sqlCount, [idCliente], (err, countRows) => {
    if (err) {
      console.error("❌ Error contando facturas:", err);
      return res.status(500).json({
        success: false,
        message: "Error contando facturas del cliente",
        error: err.sqlMessage || err.message
      });
    }

    db.query(sqlData, [idCliente, limit, offset], (err, result) => {
      if (err) {
        console.error("❌ Error consultando detalle factura:", err);
        return res.status(500).json({
          success: false,
          message: "Error consultando facturas del cliente",
          error: err.sqlMessage || err.message
        });
      }

      const total = Number(countRows[0]?.total || 0);

      return res.json({
        data: result,
        pagination: {
          page,
          limit,
          total,
          totalPages: Math.ceil(total / limit)
        }
      });
    });
  });
});

// ===============================
// CANCELAR / SALDAR FACTURA
// POST /clientes/cancelar_factura
// ===============================
router.post('/cancelar_factura', (req, res) => {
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