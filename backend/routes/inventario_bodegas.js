const express = require('express');
const router = express.Router();
const db = require('../config/db');

const pool = db.promise();

function toNumber(value, fallback = 0) {
  const number = Number(value);
  return Number.isFinite(number) ? number : fallback;
}

function positiveInt(value, fallback = null) {
  const number = Number(value);
  if (!Number.isInteger(number) || number <= 0) return fallback;
  return number;
}

function normalizeStockFilter(value) {
  return ['all', 'positive', 'zero', 'negative'].includes(value)
    ? value
    : 'all';
}

async function ensureSchema() {
  const [rows] = await pool.query(
    `SELECT COUNT(*) AS total
     FROM information_schema.tables
     WHERE table_schema = DATABASE()
       AND table_name IN ('bodegas', 'existencias_bodega')`
  );

  if (Number(rows[0]?.total || 0) < 2) {
    const error = new Error(
      'La estructura de bodegas no está instalada. Ejecuta la migración.'
    );
    error.statusCode = 409;
    throw error;
  }
}

async function validateWarehouse(idBodega, connection = pool) {
  const [rows] = await connection.query(
    `SELECT id_bodega, nombre, activa
     FROM bodegas
     WHERE id_bodega = ?
     LIMIT 1`,
    [idBodega]
  );

  if (rows.length === 0 || !Number(rows[0].activa)) {
    const error = new Error('La bodega seleccionada no existe o está inactiva.');
    error.statusCode = 400;
    throw error;
  }

  return rows[0];
}

router.get('/lotes/:id', async (req, res, next) => {
  const idProduct = positiveInt(req.params.id);
  if (!idProduct) return next();

  try {
    await ensureSchema();

    const idWarehouse = positiveInt(req.query.id_bodega, 1);
    await validateWarehouse(idWarehouse);

    const paginated =
      req.query.page !== undefined ||
      req.query.limit !== undefined ||
      req.query.paginated === 'true';

    const baseFrom = `
      FROM lotes l
      LEFT JOIN existencias_bodega eb
        ON eb.id_lote = l.id_lote
       AND eb.id_bodega = ?
      LEFT JOIN propietarios_inventario pi
        ON pi.id_propietario = l.id_propietario_inventario
      LEFT JOIN inversiones inv
        ON inv.id_inversion = l.id_inversion
      WHERE l.id_producto = ?
    `;

    if (!paginated) {
      const [rows] = await pool.query(
        `SELECT
           l.id_lote,
           l.id_compra,
           l.cantidad_inicial,
           COALESCE(eb.cantidad_actual, 0) AS cantidad_actual,
           l.cantidad_actual AS cantidad_consolidada,
           l.precio_compra,
           l.id_propietario_inventario,
           l.id_inversion,
           l.codigo_lote_inversion,
           COALESCE(pi.nombre, 'Inventario de la empresa') AS propietario_nombre,
           COALESCE(pi.tipo, 'EMPRESA') AS propietario_tipo,
           inv.codigo AS inversion_codigo,
           (COALESCE(eb.cantidad_actual, 0) * l.precio_compra) AS valor_lote,
           eb.ubicacion,
           eb.saldo_historico,
           DATE_FORMAT(l.fecha_ingreso, '%Y-%m-%d') AS fecha_ingreso
         ${baseFrom}
         ORDER BY l.fecha_ingreso DESC, l.id_lote DESC`,
        [idWarehouse, idProduct]
      );

      return res.json(
        rows.map((row) => ({
          ...row,
          id_lote: Number(row.id_lote),
          cantidad_inicial: Number(row.cantidad_inicial || 0),
          cantidad_actual: Number(row.cantidad_actual || 0),
          cantidad_consolidada: Number(row.cantidad_consolidada || 0),
          precio_compra: Number(row.precio_compra || 0),
          valor_lote: Number(row.valor_lote || 0),
          saldo_historico: Boolean(row.saldo_historico),
          id_bodega: idWarehouse,
        }))
      );
    }

    const page = Math.max(positiveInt(req.query.page, 1), 1);
    const limit = Math.min(Math.max(positiveInt(req.query.limit, 5), 1), 50);
    const offset = (page - 1) * limit;

    const [countRows] = await pool.query(
      `SELECT COUNT(*) AS total ${baseFrom}`,
      [idWarehouse, idProduct]
    );

    const [rows] = await pool.query(
      `SELECT
         l.id_lote,
         l.id_compra,
         l.cantidad_inicial,
         COALESCE(eb.cantidad_actual, 0) AS cantidad_actual,
         l.cantidad_actual AS cantidad_consolidada,
         l.precio_compra,
         l.id_propietario_inventario,
         l.id_inversion,
         l.codigo_lote_inversion,
         COALESCE(pi.nombre, 'Inventario de la empresa') AS propietario_nombre,
         COALESCE(pi.tipo, 'EMPRESA') AS propietario_tipo,
         inv.codigo AS inversion_codigo,
         (COALESCE(eb.cantidad_actual, 0) * l.precio_compra) AS valor_lote,
         eb.ubicacion,
         eb.saldo_historico,
         DATE_FORMAT(l.fecha_ingreso, '%Y-%m-%d') AS fecha_ingreso
       ${baseFrom}
       ORDER BY l.fecha_ingreso DESC, l.id_lote DESC
       LIMIT ? OFFSET ?`,
      [idWarehouse, idProduct, limit, offset]
    );

    const totalRows = Number(countRows[0]?.total || 0);

    return res.json({
      success: true,
      page,
      limit,
      totalRows,
      totalPages: Math.max(Math.ceil(totalRows / limit), 1),
      id_bodega: idWarehouse,
      items: rows.map((row) => ({
        ...row,
        id_lote: Number(row.id_lote),
        cantidad_inicial: Number(row.cantidad_inicial || 0),
        cantidad_actual: Number(row.cantidad_actual || 0),
        cantidad_consolidada: Number(row.cantidad_consolidada || 0),
        precio_compra: Number(row.precio_compra || 0),
        valor_lote: Number(row.valor_lote || 0),
        saldo_historico: Boolean(row.saldo_historico),
      })),
    });
  } catch (error) {
    console.error('Error cargando lotes por bodega:', error);
    return res.status(error.statusCode || 500).json({
      success: false,
      message: error.message || 'Error cargando lotes',
    });
  }
});

router.get('/resumen', async (req, res, next) => {
  if (req.path !== '/resumen') return next();

  try {
    await ensureSchema();

    const idWarehouse = positiveInt(req.query.id_bodega, 1);
    const warehouse = await validateWarehouse(idWarehouse);

    const page = Math.max(positiveInt(req.query.page, 1), 1);
    const limit = Math.min(Math.max(positiveInt(req.query.limit, 10), 1), 50);
    const offset = (page - 1) * limit;
    const q = String(req.query.q || '').trim();
    const stock = normalizeStockFilter(String(req.query.stock || 'all'));

    const conditions = [];
    const params = [idWarehouse];

    if (q) {
      conditions.push('i.nombre LIKE ?');
      params.push(`%${q}%`);
    }

    const stockExpression = `
      COALESCE((
        SELECT SUM(eb.cantidad_actual)
        FROM lotes l
        INNER JOIN existencias_bodega eb
          ON eb.id_lote = l.id_lote
         AND eb.id_bodega = ?
        WHERE l.id_producto = i.id_producto
      ), 0)
    `;

    if (stock === 'positive') conditions.push(`${stockExpression} > 0`);
    if (stock === 'zero') conditions.push(`${stockExpression} = 0`);
    if (stock === 'negative') conditions.push(`${stockExpression} < 0`);

    const stockParamRepeats =
      stock === 'all' ? 0 : 1;
    if (stockParamRepeats > 0) params.push(idWarehouse);

    const whereSql = conditions.length
      ? `WHERE ${conditions.join(' AND ')}`
      : '';

    const selectSql = `
      SELECT
        i.id_producto,
        i.nombre,
        ${stockExpression} AS stock_total,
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
          INNER JOIN existencias_bodega eb3
            ON eb3.id_lote = l3.id_lote
           AND eb3.id_bodega = ?
          WHERE l3.id_producto = i.id_producto
        ) AS total_lotes,
        (
          ${stockExpression} *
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

    /*
      The selected expression contains several warehouse placeholders.
      We build each query independently to keep parameter ordering explicit.
    */
    const buildSelectParams = () => {
      const values = [idWarehouse, idWarehouse, idWarehouse];
      if (q) values.push(`%${q}%`);
      if (stock !== 'all') values.push(idWarehouse);
      return values;
    };

    const countConditions = [];
    const countParams = [];

    if (q) {
      countConditions.push('i.nombre LIKE ?');
      countParams.push(`%${q}%`);
    }

    if (stock !== 'all') {
      const operator =
        stock === 'positive' ? '>' : stock === 'negative' ? '<' : '=';
      countConditions.push(`${stockExpression} ${operator} 0`);
      countParams.push(idWarehouse);
    }

    const countWhere = countConditions.length
      ? `WHERE ${countConditions.join(' AND ')}`
      : '';

    const [countRows] = await pool.query(
      `SELECT COUNT(*) AS totalRows
       FROM inventario i
       ${countWhere}`,
      countParams
    );

    const [items] = await pool.query(
      `${selectSql}
       ORDER BY i.nombre
       LIMIT ? OFFSET ?`,
      [...buildSelectParams(), limit, offset]
    );

    const [kpiRows] = await pool.query(
      `SELECT
         COUNT(*) AS totalProductos,
         COALESCE(SUM(stock_total), 0) AS stockTotal,
         SUM(CASE WHEN stock_total < 0 THEN 1 ELSE 0 END) AS productosNegativos,
         COALESCE(SUM(
           CASE
             WHEN stock_total > 0
             THEN stock_total * COALESCE(precio_compra, 0)
             ELSE 0
           END
         ), 0) AS valorEstimado
       FROM (
         SELECT
           i.id_producto,
           ${stockExpression} AS stock_total,
           (
             SELECT l2.precio_compra
             FROM lotes l2
             WHERE l2.id_producto = i.id_producto
             ORDER BY l2.id_lote DESC
             LIMIT 1
           ) AS precio_compra
         FROM inventario i
       ) x`,
      [idWarehouse]
    );

    const totalRows = Number(countRows[0]?.totalRows || 0);
    const kpi = kpiRows[0] || {};

    return res.json({
      success: true,
      page,
      limit,
      totalRows,
      totalPages: Math.max(Math.ceil(totalRows / limit), 1),
      id_bodega: idWarehouse,
      bodega: warehouse.nombre,
      filters: { q, stock },
      kpis: {
        totalProductos: Number(kpi.totalProductos || 0),
        stockTotal: Number(kpi.stockTotal || 0),
        productosNegativos: Number(kpi.productosNegativos || 0),
        valorEstimado: Number(kpi.valorEstimado || 0),
      },
      items: items.map((item) => ({
        ...item,
        id_producto: Number(item.id_producto),
        stock_total: Number(item.stock_total || 0),
        precio_compra: Number(item.precio_compra || 0),
        total_lotes: Number(item.total_lotes || 0),
        valor_estimado: Number(item.valor_estimado || 0),
      })),
    });
  } catch (error) {
    console.error('Error cargando resumen por bodega:', error);
    return res.status(error.statusCode || 500).json({
      success: false,
      message: error.message || 'Error cargando inventario',
    });
  }
});

router.post('/producto', async (req, res, next) => {
  if (req.path !== '/producto') return next();

  const name = String(req.body.nombre_producto || '').trim();
  const initialStock = toNumber(req.body.stock_inicial, 0);
  const initialPrice = toNumber(req.body.precio_compra_inicial, 0);
  const idWarehouse = positiveInt(req.body.id_bodega, 1);

  if (!name) {
    return res.status(400).json({
      success: false,
      message: 'El nombre del producto es obligatorio.',
    });
  }

  if (initialStock < 0 || initialPrice < 0) {
    return res.status(400).json({
      success: false,
      message: 'Stock o precio inválido.',
    });
  }

  if (initialStock > 0 && initialPrice <= 0) {
    return res.status(400).json({
      success: false,
      message: 'Si agregas stock inicial debes indicar el precio de compra.',
    });
  }

  let connection;

  try {
    await ensureSchema();
    connection = await pool.getConnection();
    await connection.beginTransaction();

    await validateWarehouse(idWarehouse, connection);

    const [productResult] = await connection.query(
      `INSERT INTO inventario (nombre, precio_compra)
       VALUES (?, ?)`,
      [name, initialPrice]
    );

    const idProduct = Number(productResult.insertId);
    let idLot = null;

    if (initialStock > 0) {
      const [lotResult] = await connection.query(
        `INSERT INTO lotes
          (
            id_producto,
            id_compra,
            cantidad_inicial,
            cantidad_actual,
            precio_compra,
            fecha_ingreso
          )
         VALUES (?, NULL, ?, ?, ?, CURDATE())`,
        [idProduct, initialStock, initialStock, initialPrice]
      );

      idLot = Number(lotResult.insertId);

      await connection.query(
        `INSERT INTO existencias_bodega
          (id_bodega, id_lote, cantidad_actual, saldo_historico)
         VALUES (?, ?, ?, 0)`,
        [idWarehouse, idLot, initialStock]
      );

      await connection.query(
        `INSERT INTO movimientos_inventario
          (
            tipo,
            id_bodega_destino,
            id_producto,
            id_lote,
            cantidad,
            referencia_tipo,
            referencia_id,
            id_usuario,
            observacion,
            saldo_resultante
          )
         VALUES
          ('STOCK_INICIAL', ?, ?, ?, ?, 'PRODUCTO', ?, ?, ?, ?)`,
        [
          idWarehouse,
          idProduct,
          idLot,
          initialStock,
          String(idProduct),
          req.user?.id_usuario || null,
          'Stock inicial al crear el producto',
          initialStock,
        ]
      );
    }

    await connection.commit();

    return res.status(201).json({
      success: true,
      message: 'Producto creado correctamente.',
      id_producto: idProduct,
      id_lote: idLot,
      id_bodega: idWarehouse,
    });
  } catch (error) {
    if (connection) await connection.rollback().catch(() => {});

    console.error('Error creando producto por bodega:', error);
    return res.status(error.statusCode || 500).json({
      success: false,
      message: error.message || 'Error creando producto',
    });
  } finally {
    connection?.release();
  }
});

function normalizeItems(items) {
  if (!Array.isArray(items) || items.length === 0) {
    const error = new Error('Agrega al menos un producto.');
    error.statusCode = 400;
    throw error;
  }

  if (items.length > 300) {
    const error = new Error('El ingreso admite máximo 300 filas.');
    error.statusCode = 400;
    throw error;
  }

  const grouped = new Map();

  items.forEach((raw, index) => {
    const idProduct = positiveInt(raw.id_producto);
    const quantity = toNumber(raw.cantidad_entrada, 0);
    const price = toNumber(raw.precio_compra_lote, 0);
    const createNew = Boolean(raw.crear_nuevo_lote);
    const idLot = createNew
      ? null
      : positiveInt(raw.id_lote_seleccionado);

    if (!idProduct || quantity <= 0 || price <= 0 || (!createNew && !idLot)) {
      const error = new Error(`La fila ${index + 1} tiene datos inválidos.`);
      error.statusCode = 400;
      throw error;
    }

    const key = createNew
      ? `new|${idProduct}|${price}`
      : `existing|${idProduct}|${idLot}`;

    if (!grouped.has(key)) {
      grouped.set(key, {
        id_producto: idProduct,
        cantidad: quantity,
        precio: price,
        crear_nuevo: createNew,
        id_lote: idLot,
      });
    } else {
      grouped.get(key).cantidad += quantity;
    }
  });

  return [...grouped.values()];
}

async function processEntry({
  connection,
  idPurchase,
  date,
  idWarehouse,
  items,
}) {
  const results = [];
  let units = 0;
  let total = 0;

  for (const item of items) {
    const [products] = await connection.query(
      `SELECT id_producto, nombre
       FROM inventario
       WHERE id_producto = ?
       LIMIT 1
       FOR UPDATE`,
      [item.id_producto]
    );

    if (products.length === 0) {
      const error = new Error(`El producto ${item.id_producto} no existe.`);
      error.statusCode = 400;
      throw error;
    }

    let idLot;
    let finalPrice = item.precio;
    let destination;

    if (item.crear_nuevo) {
      const [lotResult] = await connection.query(
        `INSERT INTO lotes
          (
            id_producto,
            id_compra,
            cantidad_inicial,
            cantidad_actual,
            precio_compra,
            fecha_ingreso
          )
         VALUES (?, ?, ?, ?, ?, ?)`,
        [
          item.id_producto,
          idPurchase,
          item.cantidad,
          item.cantidad,
          item.precio,
          date,
        ]
      );

      idLot = Number(lotResult.insertId);
      destination = 'nuevo';
    } else {
      const [lots] = await connection.query(
        `SELECT id_lote, precio_compra, id_inversion, id_propietario_inventario
         FROM lotes
         WHERE id_lote = ?
           AND id_producto = ?
         LIMIT 1
         FOR UPDATE`,
        [item.id_lote, item.id_producto]
      );

      if (lots.length === 0) {
        const error = new Error(
          `El lote ${item.id_lote} no pertenece a ${products[0].nombre}.`
        );
        error.statusCode = 400;
        throw error;
      }

      if (lots[0].id_inversion) {
        const error = new Error(
          'Este lote pertenece a una inversion. Registra sus ingresos desde el modulo Inversiones.'
        );
        error.statusCode = 409;
        throw error;
      }

      idLot = Number(lots[0].id_lote);
      finalPrice = Number(lots[0].precio_compra || item.precio);
      destination = 'existente';

      await connection.query(
        `UPDATE lotes
         SET cantidad_actual = COALESCE(cantidad_actual, 0) + ?,
             cantidad_inicial = COALESCE(cantidad_inicial, 0) + ?
         WHERE id_lote = ?`,
        [item.cantidad, item.cantidad, idLot]
      );
    }

    /*
      The AFTER INSERT trigger on entrada updates existencias_bodega
      and writes the movement log.
    */
    await connection.query(
      `INSERT INTO entrada
        (
          id_compra,
          id_producto,
          id_lote,
          id_bodega,
          cantidad,
          fecha_compra
        )
       VALUES (?, ?, ?, ?, ?, ?)`,
      [
        idPurchase,
        item.id_producto,
        idLot,
        idWarehouse,
        item.cantidad,
        date,
      ]
    );

    units += item.cantidad;
    total += item.cantidad * finalPrice;

    results.push({
      id_producto: item.id_producto,
      producto: products[0].nombre,
      id_lote: idLot,
      id_bodega: idWarehouse,
      destino: destination,
      cantidad: item.cantidad,
      precio_compra: finalPrice,
      subtotal: item.cantidad * finalPrice,
    });
  }

  return { results, units, total };
}

router.post('/entrada-masiva', async (req, res, next) => {
  if (req.path !== '/entrada-masiva') return next();

  const idPurchase = positiveInt(req.body.id_compra);
  const date = String(req.body.fecha_compra || '').trim();
  const idWarehouse = positiveInt(req.body.id_bodega, 1);
  const mode = req.body.modo_factura === 'agregar' ? 'agregar' : 'nueva';

  if (!idPurchase || !/^\d{4}-\d{2}-\d{2}$/.test(date)) {
    return res.status(400).json({
      success: false,
      message: 'Factura o fecha de compra inválida.',
    });
  }

  let items;
  try {
    items = normalizeItems(req.body.items);
  } catch (error) {
    return res.status(error.statusCode || 400).json({
      success: false,
      message: error.message,
    });
  }

  let connection;

  try {
    await ensureSchema();
    connection = await pool.getConnection();
    await connection.beginTransaction();

    const warehouse = await validateWarehouse(idWarehouse, connection);

    const [existing] = await connection.query(
      `SELECT COUNT(*) AS total
       FROM entrada
       WHERE id_compra = ?`,
      [idPurchase]
    );

    const existingLines = Number(existing[0]?.total || 0);

    if (existingLines > 0 && mode !== 'agregar') {
      const error = new Error(
        `La factura ${idPurchase} ya tiene ${existingLines} item(s). Confirma si deseas agregar más.`
      );
      error.statusCode = 409;
      error.code = 'FACTURA_COMPRA_EXISTENTE';
      error.existingLines = existingLines;
      throw error;
    }

    const operation = await processEntry({
      connection,
      idPurchase,
      date,
      idWarehouse,
      items,
    });

    await connection.commit();

    return res.json({
      success: true,
      message: `Factura ${idPurchase} registrada en ${warehouse.nombre} con ${operation.results.length} item(s).`,
      id_compra: idPurchase,
      id_bodega: idWarehouse,
      bodega: warehouse.nombre,
      items_registrados: operation.results.length,
      unidades_totales: operation.units,
      costo_total: operation.total,
      agregada_a_factura_existente: existingLines > 0,
      items: operation.results,
    });
  } catch (error) {
    if (connection) await connection.rollback().catch(() => {});

    console.error('Error registrando entrada masiva por bodega:', error);
    return res.status(error.statusCode || 500).json({
      success: false,
      code: error.code,
      lineas_existentes: error.existingLines,
      message: error.message || 'Error registrando entrada masiva',
    });
  } finally {
    connection?.release();
  }
});

router.post('/entrada', async (req, res, next) => {
  if (req.path !== '/entrada') return next();

  const idProduct = positiveInt(req.body.id_producto);
  const idPurchase = positiveInt(req.body.id_compra);
  const idWarehouse = positiveInt(req.body.id_bodega, 1);
  const quantity = toNumber(req.body.cantidad_entrada, 0);
  const price = toNumber(req.body.precio_compra_lote, 0);
  const date = String(req.body.fecha_compra || '').trim();
  const selectedLot = positiveInt(req.body.id_lote_seleccionado);

  if (
    !idProduct ||
    !idPurchase ||
    quantity <= 0 ||
    price <= 0 ||
    !/^\d{4}-\d{2}-\d{2}$/.test(date)
  ) {
    return res.status(400).json({
      success: false,
      message: 'Faltan datos válidos para registrar la entrada.',
    });
  }

  let connection;

  try {
    await ensureSchema();
    connection = await pool.getConnection();
    await connection.beginTransaction();

    const warehouse = await validateWarehouse(idWarehouse, connection);

    let item;

    if (selectedLot) {
      item = {
        id_producto: idProduct,
        cantidad: quantity,
        precio: price,
        crear_nuevo: false,
        id_lote: selectedLot,
      };
    } else {
      const [samePriceLots] = await connection.query(
        `SELECT id_lote
         FROM lotes
         WHERE id_producto = ?
           AND precio_compra = ?
         ORDER BY id_lote DESC
         LIMIT 1`,
        [idProduct, price]
      );

      item = samePriceLots.length
        ? {
            id_producto: idProduct,
            cantidad: quantity,
            precio: price,
            crear_nuevo: false,
            id_lote: Number(samePriceLots[0].id_lote),
          }
        : {
            id_producto: idProduct,
            cantidad: quantity,
            precio: price,
            crear_nuevo: true,
            id_lote: null,
          };
    }

    const operation = await processEntry({
      connection,
      idPurchase,
      date,
      idWarehouse,
      items: [item],
    });

    await connection.commit();

    return res.json({
      success: true,
      message: `Entrada registrada en ${warehouse.nombre}.`,
      id_bodega: idWarehouse,
      item: operation.results[0],
    });
  } catch (error) {
    if (connection) await connection.rollback().catch(() => {});

    console.error('Error registrando entrada por bodega:', error);
    return res.status(error.statusCode || 500).json({
      success: false,
      message: error.message || 'Error registrando entrada',
    });
  } finally {
    connection?.release();
  }
});

module.exports = router;
