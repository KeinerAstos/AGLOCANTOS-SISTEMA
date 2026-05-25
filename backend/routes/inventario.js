const express = require('express');
const router = express.Router();
const db = require('../config/db');

// ===============================
// HELPERS
// ===============================
function toNumber(value, fallback = 0) {
  const num = Number(value);
  return Number.isNaN(num) ? fallback : num;
}

function normalizeStockFilter(stock) {
  const allowed = ['all', 'positive', 'zero', 'negative'];
  return allowed.includes(stock) ? stock : 'all';
}

// ===============================
// BUSCAR PRODUCTOS
// ===============================
router.get('/search', (req, res) => {
  const q = `%${req.query.q || ''}%`;

  const sql = `
    SELECT 
      i.id_producto, 
      i.nombre,
      (
        SELECT l.precio_compra 
        FROM lotes l 
        WHERE l.id_producto = i.id_producto 
        ORDER BY l.id_lote DESC 
        LIMIT 1
      ) AS precio_compra
    FROM inventario i
    WHERE i.nombre LIKE ?
    ORDER BY i.nombre ASC
    LIMIT 10
  `;

  db.query(sql, [q], (err, result) => {
    if (err) {
      console.error("❌ Error buscando productos:", err);
      return res.status(500).json({
        success: false,
        message: "Error buscando productos",
        error: err.sqlMessage || err.message
      });
    }

    return res.json(result);
  });
});

// ===============================
// OBTENER LOTES DE UN PRODUCTO
// Compatible:
// GET /inventario/lotes/1              -> devuelve array, para no romper Ventas
// GET /inventario/lotes/1?page=1&limit=5 -> devuelve objeto paginado
// ===============================
router.get('/lotes/:id', (req, res) => {
  const idProducto = Number(req.params.id);

  if (!idProducto || Number.isNaN(idProducto)) {
    return res.status(400).json({
      success: false,
      message: "ID de producto inválido"
    });
  }

  const usePagination =
    req.query.page !== undefined ||
    req.query.limit !== undefined ||
    req.query.paginated === 'true';

  if (!usePagination) {
    const sql = `
      SELECT 
        id_lote, 
        id_compra,
        cantidad_inicial,
        cantidad_actual,
        precio_compra,
        (cantidad_actual * precio_compra) AS valor_lote,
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
          message: "Error obteniendo lotes",
          error: err.sqlMessage || err.message
        });
      }

      return res.json(result);
    });

    return;
  }

  const page = Math.max(toNumber(req.query.page, 1), 1);
  const limit = Math.min(Math.max(toNumber(req.query.limit, 5), 1), 50);
  const offset = (page - 1) * limit;

  const sqlCount = `
    SELECT COUNT(*) AS totalRows
    FROM lotes
    WHERE id_producto = ?
  `;

  db.query(sqlCount, [idProducto], (err, countRows) => {
    if (err) {
      console.error("❌ Error contando lotes:", err);
      return res.status(500).json({
        success: false,
        message: "Error contando lotes",
        error: err.sqlMessage || err.message
      });
    }

    const totalRows = Number(countRows[0]?.totalRows || 0);
    const totalPages = Math.max(Math.ceil(totalRows / limit), 1);

    const sql = `
      SELECT 
        id_lote, 
        id_compra,
        cantidad_inicial,
        cantidad_actual,
        precio_compra,
        (cantidad_actual * precio_compra) AS valor_lote,
        DATE_FORMAT(fecha_ingreso, '%Y-%m-%d') AS fecha_ingreso
      FROM lotes
      WHERE id_producto = ?
      ORDER BY fecha_ingreso DESC, id_lote DESC
      LIMIT ? OFFSET ?
    `;

    db.query(sql, [idProducto, limit, offset], (err, result) => {
      if (err) {
        console.error("❌ Error obteniendo lotes paginados:", err);
        return res.status(500).json({
          success: false,
          message: "Error obteniendo lotes",
          error: err.sqlMessage || err.message
        });
      }

      return res.json({
        success: true,
        page,
        limit,
        totalRows,
        totalPages,
        items: result
      });
    });
  });
});

// ===============================
// CREAR PRODUCTO
// ===============================
router.post('/producto', (req, res) => {
  console.log("📥 BODY CREAR PRODUCTO:", req.body);

  const {
    nombre_producto,
    stock_inicial,
    precio_compra_inicial
  } = req.body;

  if (!nombre_producto || !String(nombre_producto).trim()) {
    return res.status(400).json({
      success: false,
      message: "El nombre del producto es obligatorio",
      recibido: req.body
    });
  }

  const nombreProducto = String(nombre_producto).trim();
  const stockInicial = Number(stock_inicial || 0);
  const precioInicial = Number(precio_compra_inicial || 0);

  if (Number.isNaN(stockInicial) || Number.isNaN(precioInicial)) {
    return res.status(400).json({
      success: false,
      message: "Stock inicial o precio inválido"
    });
  }

  if (stockInicial < 0) {
    return res.status(400).json({
      success: false,
      message: "El stock inicial no puede ser negativo"
    });
  }

  if (stockInicial > 0 && precioInicial <= 0) {
    return res.status(400).json({
      success: false,
      message: "Si agregas stock inicial, debes indicar precio de compra"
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

      const sqlProducto = `
        INSERT INTO inventario 
        (nombre, precio_compra)
        VALUES (?, ?)
      `;

      connection.query(sqlProducto, [nombreProducto, precioInicial], (err, resultProducto) => {
        if (err) {
          return connection.rollback(() => {
            connection.release();
            console.error("❌ Error creando producto:", err);
            return res.status(500).json({
              success: false,
              message: "Error creando producto",
              error: err.sqlMessage || err.message
            });
          });
        }

        const idProducto = resultProducto.insertId;

        if (stockInicial > 0) {
          const sqlLote = `
            INSERT INTO lotes 
            (id_producto, id_compra, cantidad_inicial, cantidad_actual, precio_compra, fecha_ingreso)
            VALUES (?, ?, ?, ?, ?, NOW())
          `;

          connection.query(
            sqlLote,
            [idProducto, null, stockInicial, stockInicial, precioInicial],
            (err) => {
              if (err) {
                return connection.rollback(() => {
                  connection.release();
                  console.error("❌ Error creando lote inicial:", err);
                  return res.status(500).json({
                    success: false,
                    message: "Error creando lote inicial",
                    error: err.sqlMessage || err.message
                  });
                });
              }

              finalizarCreacion();
            }
          );
        } else {
          finalizarCreacion();
        }

        function finalizarCreacion() {
          connection.commit((err) => {
            if (err) {
              return connection.rollback(() => {
                connection.release();
                console.error("❌ Error haciendo commit:", err);
                return res.status(500).json({
                  success: false,
                  message: "Error confirmando producto",
                  error: err.sqlMessage || err.message
                });
              });
            }

            connection.release();

            return res.json({
              success: true,
              message: "Producto creado correctamente",
              id_producto: idProducto
            });
          });
        }
      });
    });
  });
});

// ===============================
// ENTRADA DE INVENTARIO
// ===============================
router.post('/entrada', (req, res) => {
  console.log("📥 BODY ENTRADA INVENTARIO:", req.body);

  const {
    id_lote_seleccionado,
    id_producto,
    id_compra,
    cantidad_entrada,
    precio_compra_lote,
    fecha_compra
  } = req.body;

  if (!id_producto || !id_compra || !cantidad_entrada || !precio_compra_lote || !fecha_compra) {
    return res.status(400).json({
      success: false,
      message: "Faltan datos obligatorios para registrar la entrada",
      recibido: req.body
    });
  }

  const idProducto = Number(id_producto);
  const idCompra = Number(id_compra);
  const cantidad = Number(cantidad_entrada);
  const precio = Number(precio_compra_lote);
  const idLoteSeleccionado = id_lote_seleccionado ? Number(id_lote_seleccionado) : null;

  if (
    Number.isNaN(idProducto) ||
    Number.isNaN(idCompra) ||
    Number.isNaN(cantidad) ||
    Number.isNaN(precio)
  ) {
    return res.status(400).json({
      success: false,
      message: "Datos numéricos inválidos"
    });
  }

  if (cantidad <= 0) {
    return res.status(400).json({
      success: false,
      message: "La cantidad de entrada debe ser mayor a cero"
    });
  }

  if (precio <= 0) {
    return res.status(400).json({
      success: false,
      message: "El precio de compra debe ser mayor a cero"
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

      if (idLoteSeleccionado) {
        actualizarLoteExistente(idLoteSeleccionado);
      } else {
        buscarLotePorPrecio();
      }

      function actualizarLoteExistente(idLote) {
        const sql = `
          UPDATE lotes
          SET 
            cantidad_actual = cantidad_actual + ?,
            cantidad_inicial = COALESCE(cantidad_inicial, 0) + ?
          WHERE id_lote = ? AND id_producto = ?
        `;

        connection.query(sql, [cantidad, cantidad, idLote, idProducto], (err, result) => {
          if (err) {
            return rollback("Error actualizando lote seleccionado", err);
          }

          if (result.affectedRows === 0) {
            return rollback("El lote seleccionado no existe para ese producto", null, 400);
          }

          registrarEntrada();
        });
      }

      function buscarLotePorPrecio() {
        const check = `
          SELECT id_lote
          FROM lotes
          WHERE id_producto = ?
            AND precio_compra = ?
            AND cantidad_actual >= 0
          LIMIT 1
        `;

        connection.query(check, [idProducto, precio], (err, result) => {
          if (err) {
            return rollback("Error buscando lote por precio", err);
          }

          if (result.length > 0) {
            actualizarLoteExistente(result[0].id_lote);
          } else {
            crearNuevoLote();
          }
        });
      }

      function crearNuevoLote() {
        const insert = `
          INSERT INTO lotes
          (id_producto, id_compra, cantidad_inicial, cantidad_actual, precio_compra, fecha_ingreso)
          VALUES (?, ?, ?, ?, ?, ?)
        `;

        connection.query(
          insert,
          [idProducto, idCompra, cantidad, cantidad, precio, fecha_compra],
          (err) => {
            if (err) {
              return rollback("Error creando nuevo lote", err);
            }

            registrarEntrada();
          }
        );
      }

      function registrarEntrada() {
        const sqlHist = `
          INSERT INTO entrada
          (id_compra, id_producto, cantidad, fecha_compra)
          VALUES (?, ?, ?, ?)
        `;

        connection.query(sqlHist, [idCompra, idProducto, cantidad, fecha_compra], (err) => {
          if (err) {
            return rollback("Error registrando historial de entrada", err);
          }

          connection.commit((err) => {
            if (err) {
              return rollback("Error confirmando entrada", err);
            }

            connection.release();

            return res.json({
              success: true,
              message: "Entrada registrada correctamente"
            });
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

// ===============================
// RESUMEN INVENTARIO PROFESIONAL
// Compatible:
// GET /inventario/resumen -> array antiguo
// GET /inventario/resumen?page=1&limit=10&q=mdf&stock=all -> objeto paginado
// stock: all | positive | zero | negative
// ===============================
router.get('/resumen', (req, res) => {
  const usePagination =
    req.query.page !== undefined ||
    req.query.limit !== undefined ||
    req.query.q !== undefined ||
    req.query.stock !== undefined;

  const page = Math.max(toNumber(req.query.page, 1), 1);
  const limit = Math.min(Math.max(toNumber(req.query.limit, 10), 1), 50);
  const offset = (page - 1) * limit;
  const q = String(req.query.q || '').trim();
  const stock = normalizeStockFilter(String(req.query.stock || 'all'));

  const where = [];
  const params = [];

  if (q) {
    where.push('i.nombre LIKE ?');
    params.push(`%${q}%`);
  }

  const stockExpr = `
    COALESCE((
      SELECT SUM(l.cantidad_actual)
      FROM lotes l
      WHERE l.id_producto = i.id_producto
    ), 0)
  `;

  if (stock === 'positive') {
    where.push(`${stockExpr} > 0`);
  }

  if (stock === 'zero') {
    where.push(`${stockExpr} = 0`);
  }

  if (stock === 'negative') {
    where.push(`${stockExpr} < 0`);
  }

  const whereSql = where.length ? `WHERE ${where.join(' AND ')}` : '';

  const selectBase = `
    SELECT 
      i.id_producto,
      i.nombre,
      ${stockExpr} AS stock_total,
      (
        SELECT l2.precio_compra
        FROM lotes l2
        WHERE l2.id_producto = i.id_producto
        ORDER BY l2.id_lote DESC
        LIMIT 1
      ) AS precio_compra,
      (
        SELECT COUNT(*)
        FROM lotes l3
        WHERE l3.id_producto = i.id_producto
      ) AS total_lotes,
      (
        ${stockExpr} *
        COALESCE((
          SELECT l4.precio_compra
          FROM lotes l4
          WHERE l4.id_producto = i.id_producto
          ORDER BY l4.id_lote DESC
          LIMIT 1
        ), 0)
      ) AS valor_estimado
    FROM inventario i
    ${whereSql}
  `;

  if (!usePagination) {
    const sqlLegacy = `
      ${selectBase}
      ORDER BY i.nombre ASC
    `;

    db.query(sqlLegacy, params, (err, result) => {
      if (err) {
        console.error("❌ Error cargando resumen inventario:", err);
        return res.status(500).json({
          success: false,
          message: "Error cargando resumen de inventario",
          error: err.sqlMessage || err.message
        });
      }

      return res.json(result);
    });

    return;
  }

  const sqlCount = `
    SELECT COUNT(*) AS totalRows
    FROM inventario i
    ${whereSql}
  `;

  db.query(sqlCount, params, (err, countRows) => {
    if (err) {
      console.error("❌ Error contando inventario:", err);
      return res.status(500).json({
        success: false,
        message: "Error contando inventario",
        error: err.sqlMessage || err.message
      });
    }

    const totalRows = Number(countRows[0]?.totalRows || 0);
    const totalPages = Math.max(Math.ceil(totalRows / limit), 1);

    const sqlItems = `
      ${selectBase}
      ORDER BY i.nombre ASC
      LIMIT ? OFFSET ?
    `;

    db.query(sqlItems, [...params, limit, offset], (err, items) => {
      if (err) {
        console.error("❌ Error cargando inventario paginado:", err);
        return res.status(500).json({
          success: false,
          message: "Error cargando resumen de inventario",
          error: err.sqlMessage || err.message
        });
      }

      const sqlKpis = `
        SELECT
          COUNT(*) AS totalProductos,
          COALESCE(SUM(stock_total), 0) AS stockTotal,
          SUM(CASE WHEN stock_total < 0 THEN 1 ELSE 0 END) AS productosNegativos,
          COALESCE(SUM(
            CASE 
              WHEN stock_total > 0 THEN stock_total * COALESCE(precio_compra, 0)
              ELSE 0
            END
          ), 0) AS valorEstimado
        FROM (
          SELECT
            i.id_producto,
            ${stockExpr} AS stock_total,
            (
              SELECT l2.precio_compra
              FROM lotes l2
              WHERE l2.id_producto = i.id_producto
              ORDER BY l2.id_lote DESC
              LIMIT 1
            ) AS precio_compra
          FROM inventario i
        ) inv
      `;

      db.query(sqlKpis, (err, kpiRows) => {
        if (err) {
          console.error("❌ Error calculando KPIs inventario:", err);
          return res.status(500).json({
            success: false,
            message: "Error calculando KPIs de inventario",
            error: err.sqlMessage || err.message
          });
        }

        const kpi = kpiRows[0] || {};

        return res.json({
          success: true,
          page,
          limit,
          totalRows,
          totalPages,
          filters: {
            q,
            stock
          },
          kpis: {
            totalProductos: Number(kpi.totalProductos || 0),
            stockTotal: Number(kpi.stockTotal || 0),
            productosNegativos: Number(kpi.productosNegativos || 0),
            valorEstimado: Number(kpi.valorEstimado || 0)
          },
          items
        });
      });
    });
  });
});

module.exports = router;