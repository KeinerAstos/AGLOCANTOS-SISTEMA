const express = require('express');
const router = express.Router();
const db = require('../config/db');

const dbPromise = db.promise();

function numberOr(value, fallback) {
  const parsed = Number(value);
  return Number.isFinite(parsed) ? parsed : fallback;
}

function getPagination(req, defaultLimit = 15, maxLimit = 100) {
  const limit = Math.min(
    Math.max(Math.trunc(numberOr(req.query.limit, defaultLimit)), 1),
    maxLimit
  );
  const page = Math.max(Math.trunc(numberOr(req.query.page, 1)), 1);
  return { limit, page, offset: (page - 1) * limit };
}

function normalizeYear(value) {
  const raw = String(value || 'todos').trim().toLowerCase();
  if (raw === 'todos' || raw === 'all') return null;
  const year = Number(raw);
  if (!Number.isInteger(year) || year < 2024 || year > 2200) {
    throw new Error('El año indicado no es válido.');
  }
  return year;
}

function normalizeMonth(value) {
  const raw = String(value || 'todos').trim().toLowerCase();
  if (raw === 'todos' || raw === 'all') return null;
  const month = Number(raw);
  if (!Number.isInteger(month) || month < 1 || month > 12) {
    throw new Error('El mes indicado no es válido.');
  }
  return month;
}

function normalizeDateField(value) {
  return String(value || 'cancelacion').toLowerCase() === 'venta'
    ? 'venta'
    : 'cancelacion';
}

function dateColumn(dateField) {
  return dateField === 'venta' ? 'fc.fecha_venta' : 'fc.fecha_cancelacion';
}

function buildInvoiceFilters(query, includeSearch = true) {
  const year = normalizeYear(query.year);
  const month = normalizeMonth(query.month);
  const dateField = normalizeDateField(query.date_field);
  const column = dateColumn(dateField);
  const q = String(query.q || '').trim();

  const where = [
    `${column} IS NOT NULL`,
    `${column} >= '2024-01-01'`,
  ];
  const params = [];

  if (year) {
    where.push(`YEAR(${column}) = ?`);
    params.push(year);
  }

  if (month) {
    where.push(`MONTH(${column}) = ?`);
    params.push(month);
  }

  if (includeSearch && q) {
    where.push(`(
      CAST(fc.id_factura AS CHAR) LIKE ?
      OR CAST(fc.id_cliente AS CHAR) LIKE ?
      OR LOWER(COALESCE(c.nombre, '')) LIKE ?
      OR LOWER(COALESCE(c.telefono, '')) LIKE ?
    )`);
    const like = `%${q.toLowerCase()}%`;
    params.push(like, like, like, like);
  }

  return { year, month, dateField, column, where, params, q };
}

function invoiceSort(value, dateField) {
  const field = dateField === 'venta' ? 'fecha_venta' : 'fecha_cancelacion';
  switch (String(value || 'fecha_desc').toLowerCase()) {
    case 'fecha_asc':
      return `${field} ASC, id_factura ASC`;
    case 'total_desc':
      return `total_factura DESC, ${field} DESC`;
    case 'total_asc':
      return `total_factura ASC, ${field} DESC`;
    case 'cliente_asc':
      return `cliente ASC, ${field} DESC`;
    default:
      return `${field} DESC, id_factura DESC`;
  }
}

function serializeInvoice(row) {
  return {
    id_factura: Number(row.id_factura),
    id_cliente: Number(row.id_cliente),
    cliente: row.cliente,
    telefono: row.telefono || '',
    fecha_venta: row.fecha_venta,
    fecha_cancelacion: row.fecha_cancelacion,
    lineas: Number(row.lineas || 0),
    unidades: Number(row.unidades || 0),
    total_factura: Number(row.total_factura || 0),
    costo_factura: Number(row.costo_factura || 0),
    ganancia: Number(row.ganancia || 0),
    margen: Number(row.total_factura || 0) > 0
      ? (Number(row.ganancia || 0) / Number(row.total_factura || 0)) * 100
      : 0,
  };
}

router.get('/anios', async (req, res) => {
  try {
    const [rows] = await dbPromise.query(`
      SELECT DISTINCT anio
      FROM (
        SELECT YEAR(fecha_venta) AS anio
        FROM facturas_c
        WHERE fecha_venta >= '2024-01-01'

        UNION

        SELECT YEAR(fecha_cancelacion) AS anio
        FROM facturas_c
        WHERE fecha_cancelacion >= '2024-01-01'
      ) AS years_data
      WHERE anio IS NOT NULL
      ORDER BY anio DESC
    `);

    return res.json({
      success: true,
      data: rows.map((row) => Number(row.anio)),
    });
  } catch (error) {
    console.error('Error consultando años de facturas:', error);
    return res.status(500).json({
      success: false,
      message: 'No fue posible consultar los años disponibles.',
      error: error.sqlMessage || error.message,
    });
  }
});

router.get('/resumen', async (req, res) => {
  try {
    const filters = buildInvoiceFilters(req.query, true);

    const [rows] = await dbPromise.query(`
      SELECT
        COUNT(*) AS lineas,
        COUNT(DISTINCT CONCAT_WS('-', fc.id_cliente, fc.id_factura)) AS facturas,
        COUNT(DISTINCT fc.id_cliente) AS clientes,
        COALESCE(SUM(fc.cantidad), 0) AS unidades,
        COALESCE(SUM(fc.precio_venta * fc.cantidad), 0) AS total_facturado,
        COALESCE(SUM(COALESCE(l.precio_compra, 0) * fc.cantidad), 0) AS costo,
        COALESCE(SUM(
          (fc.precio_venta - COALESCE(l.precio_compra, 0)) * fc.cantidad
        ), 0) AS ganancia
      FROM facturas_c AS fc
      LEFT JOIN clientes AS c
        ON c.id_cliente = fc.id_cliente
      LEFT JOIN lotes AS l
        ON l.id_lote = fc.id_lote
      WHERE ${filters.where.join(' AND ')}
    `, filters.params);

    const row = rows[0] || {};
    const total = Number(row.total_facturado || 0);
    const facturas = Number(row.facturas || 0);

    return res.json({
      success: true,
      data: {
        facturas,
        clientes: Number(row.clientes || 0),
        lineas: Number(row.lineas || 0),
        unidades: Number(row.unidades || 0),
        total_facturado: total,
        costo: Number(row.costo || 0),
        ganancia: Number(row.ganancia || 0),
        ticket_promedio: facturas > 0 ? total / facturas : 0,
      },
    });
  } catch (error) {
    const status = error.message.includes('no es válido') ? 400 : 500;
    console.error('Error consultando resumen de facturas:', error);
    return res.status(status).json({
      success: false,
      message: error.message || 'No fue posible consultar el resumen.',
    });
  }
});

// Totales por mes para la gráfica de tendencia. Con año: los 12 meses de ese año; sin año: los últimos 12 meses.
// Respeta el campo de fecha (pago / venta) y la búsqueda, pero no el filtro de mes (la gráfica muestra el año).
router.get('/mensual', async (req, res) => {
  try {
    const filters = buildInvoiceFilters({ ...req.query, month: 'todos' }, true);
    const where = [...filters.where];
    if (!filters.year) {
      where.push(`${filters.column} >= DATE_SUB(DATE_FORMAT(CURDATE(), '%Y-%m-01'), INTERVAL 11 MONTH)`);
    }

    const [rows] = await dbPromise.query(`
      SELECT
        DATE_FORMAT(${filters.column}, '%Y-%m') AS mes,
        COUNT(DISTINCT CONCAT_WS('-', fc.id_cliente, fc.id_factura)) AS facturas,
        COALESCE(SUM(fc.precio_venta * fc.cantidad), 0) AS total,
        COALESCE(SUM((fc.precio_venta - COALESCE(l.precio_compra, 0)) * fc.cantidad), 0) AS ganancia
      FROM facturas_c AS fc
      LEFT JOIN clientes AS c ON c.id_cliente = fc.id_cliente
      LEFT JOIN lotes AS l ON l.id_lote = fc.id_lote
      WHERE ${where.join(' AND ')}
      GROUP BY mes
      ORDER BY mes
    `, filters.params);

    return res.json({
      success: true,
      year: filters.year,
      data: rows.map((row) => ({
        mes: row.mes,
        facturas: Number(row.facturas || 0),
        total: Number(row.total || 0),
        ganancia: Number(row.ganancia || 0),
      })),
    });
  } catch (error) {
    const status = error.message.includes('no es válido') ? 400 : 500;
    console.error('Error consultando ventas mensuales:', error);
    return res.status(status).json({ success: false, message: error.message || 'No fue posible consultar la tendencia.' });
  }
});

router.get('/facturas', async (req, res) => {
  try {
    const { limit, page, offset } = getPagination(req, 15, 100);
    const filters = buildInvoiceFilters(req.query, true);
    const orderBy = invoiceSort(req.query.sort, filters.dateField);

    const baseFrom = `
      FROM facturas_c AS fc
      LEFT JOIN clientes AS c
        ON c.id_cliente = fc.id_cliente
      LEFT JOIN lotes AS l
        ON l.id_lote = fc.id_lote
      WHERE ${filters.where.join(' AND ')}
      GROUP BY
        fc.id_factura,
        fc.id_cliente,
        c.nombre,
        c.telefono
    `;

    const [countRows] = await dbPromise.query(`
      SELECT COUNT(*) AS total
      FROM (
        SELECT fc.id_factura, fc.id_cliente
        ${baseFrom}
      ) AS grouped_invoices
    `, filters.params);

    const [rows] = await dbPromise.query(`
      SELECT
        fc.id_factura,
        fc.id_cliente,
        COALESCE(c.nombre, CONCAT('Cliente ', fc.id_cliente)) AS cliente,
        c.telefono,
        DATE_FORMAT(MIN(fc.fecha_venta), '%Y-%m-%d') AS fecha_venta,
        DATE_FORMAT(MAX(fc.fecha_cancelacion), '%Y-%m-%d') AS fecha_cancelacion,
        COUNT(*) AS lineas,
        COALESCE(SUM(fc.cantidad), 0) AS unidades,
        COALESCE(SUM(fc.precio_venta * fc.cantidad), 0) AS total_factura,
        COALESCE(SUM(COALESCE(l.precio_compra, 0) * fc.cantidad), 0) AS costo_factura,
        COALESCE(SUM(
          (fc.precio_venta - COALESCE(l.precio_compra, 0)) * fc.cantidad
        ), 0) AS ganancia
      ${baseFrom}
      ORDER BY ${orderBy}
      LIMIT ? OFFSET ?
    `, [...filters.params, limit, offset]);

    const total = Number(countRows[0]?.total || 0);

    return res.json({
      success: true,
      data: rows.map(serializeInvoice),
      pagination: {
        page,
        limit,
        total,
        total_pages: Math.max(Math.ceil(total / limit), 1),
      },
    });
  } catch (error) {
    const status = error.message.includes('no es válido') ? 400 : 500;
    console.error('Error listando facturas canceladas:', error);
    return res.status(status).json({
      success: false,
      message: error.message || 'No fue posible consultar las facturas.',
      error: error.sqlMessage || undefined,
    });
  }
});

router.get('/facturas/:id_factura', async (req, res) => {
  try {
    const idFactura = Number(req.params.id_factura);
    const idCliente = Number(req.query.id_cliente);

    if (!Number.isInteger(idFactura) || idFactura <= 0) {
      return res.status(400).json({
        success: false,
        message: 'Número de factura inválido.',
      });
    }

    if (!Number.isInteger(idCliente) || idCliente <= 0) {
      return res.status(400).json({
        success: false,
        message: 'Debe indicar el cliente de la factura.',
      });
    }

    const [headerRows] = await dbPromise.query(`
      SELECT
        fc.id_factura,
        fc.id_cliente,
        COALESCE(c.nombre, CONCAT('Cliente ', fc.id_cliente)) AS cliente,
        c.telefono,
        c.direccion,
        DATE_FORMAT(MIN(fc.fecha_venta), '%Y-%m-%d') AS fecha_venta,
        DATE_FORMAT(MAX(fc.fecha_cancelacion), '%Y-%m-%d') AS fecha_cancelacion,
        COUNT(*) AS lineas,
        COALESCE(SUM(fc.cantidad), 0) AS unidades,
        COALESCE(SUM(fc.precio_venta * fc.cantidad), 0) AS total_factura,
        COALESCE(SUM(COALESCE(l.precio_compra, 0) * fc.cantidad), 0) AS costo_factura,
        COALESCE(SUM(
          (fc.precio_venta - COALESCE(l.precio_compra, 0)) * fc.cantidad
        ), 0) AS ganancia
      FROM facturas_c AS fc
      LEFT JOIN clientes AS c
        ON c.id_cliente = fc.id_cliente
      LEFT JOIN lotes AS l
        ON l.id_lote = fc.id_lote
      WHERE fc.id_factura = ? AND fc.id_cliente = ?
      GROUP BY
        fc.id_factura,
        fc.id_cliente,
        c.nombre,
        c.telefono,
        c.direccion
    `, [idFactura, idCliente]);

    if (!headerRows.length) {
      return res.status(404).json({
        success: false,
        message: 'Factura no encontrada.',
      });
    }

    const [detailRows] = await dbPromise.query(`
      SELECT
        fc.id_codigo,
        fc.id_producto,
        COALESCE(i.nombre, CONCAT('Producto ', fc.id_producto)) AS producto,
        fc.id_lote,
        fc.cantidad,
        fc.precio_venta,
        COALESCE(l.precio_compra, 0) AS precio_compra,
        (fc.precio_venta * fc.cantidad) AS total_linea,
        (COALESCE(l.precio_compra, 0) * fc.cantidad) AS costo_linea,
        ((fc.precio_venta - COALESCE(l.precio_compra, 0)) * fc.cantidad) AS ganancia_linea
      FROM facturas_c AS fc
      LEFT JOIN inventario AS i
        ON i.id_producto = fc.id_producto
      LEFT JOIN lotes AS l
        ON l.id_lote = fc.id_lote
      WHERE fc.id_factura = ? AND fc.id_cliente = ?
      ORDER BY fc.id_codigo ASC
    `, [idFactura, idCliente]);

    const header = serializeInvoice(headerRows[0]);
    header.direccion = headerRows[0].direccion || '';

    return res.json({
      success: true,
      data: {
        ...header,
        productos: detailRows.map((row) => ({
          id_codigo: Number(row.id_codigo),
          id_producto: Number(row.id_producto),
          producto: row.producto,
          id_lote: row.id_lote == null ? null : Number(row.id_lote),
          cantidad: Number(row.cantidad || 0),
          precio_venta: Number(row.precio_venta || 0),
          precio_compra: Number(row.precio_compra || 0),
          total_linea: Number(row.total_linea || 0),
          costo_linea: Number(row.costo_linea || 0),
          ganancia_linea: Number(row.ganancia_linea || 0),
        })),
      },
    });
  } catch (error) {
    console.error('Error consultando detalle de factura:', error);
    return res.status(500).json({
      success: false,
      message: 'No fue posible consultar el detalle de la factura.',
      error: error.sqlMessage || error.message,
    });
  }
});

router.get('/clientes-top', async (req, res) => {
  try {
    const year = normalizeYear(req.query.year);
    const q = String(req.query.q || '').trim().toLowerCase();
    const limit = Math.min(
      Math.max(Math.trunc(numberOr(req.query.limit, 20)), 1),
      100
    );

    const where = [
      `fc.fecha_venta IS NOT NULL`,
      `fc.fecha_venta >= '2024-01-01'`,
    ];
    const params = [];

    if (year) {
      where.push('YEAR(fc.fecha_venta) = ?');
      params.push(year);
    }

    if (q) {
      where.push(`(
        LOWER(COALESCE(c.nombre, '')) LIKE ?
        OR CAST(fc.id_cliente AS CHAR) LIKE ?
        OR LOWER(COALESCE(c.telefono, '')) LIKE ?
      )`);
      const like = `%${q}%`;
      params.push(like, like, like);
    }

    const [rows] = await dbPromise.query(`
      SELECT
        fc.id_cliente,
        COALESCE(c.nombre, CONCAT('Cliente ', fc.id_cliente)) AS cliente,
        c.telefono,
        COUNT(DISTINCT fc.id_factura) AS facturas,
        COALESCE(SUM(fc.cantidad), 0) AS unidades,
        COALESCE(SUM(fc.precio_venta * fc.cantidad), 0) AS total_comprado,
        MIN(fc.fecha_venta) AS primera_compra_raw,
        MAX(fc.fecha_venta) AS ultima_compra_raw,
        DATE_FORMAT(MIN(fc.fecha_venta), '%Y-%m-%d') AS primera_compra,
        DATE_FORMAT(MAX(fc.fecha_venta), '%Y-%m-%d') AS ultima_compra
      FROM facturas_c AS fc
      LEFT JOIN clientes AS c
        ON c.id_cliente = fc.id_cliente
      WHERE ${where.join(' AND ')}
      GROUP BY
        fc.id_cliente,
        c.nombre,
        c.telefono
      ORDER BY total_comprado DESC, facturas DESC, cliente ASC
      LIMIT ?
    `, [...params, limit]);

    const clientIds = rows.map((row) => Number(row.id_cliente));
    const byYear = new Map();

    if (clientIds.length > 0) {
      const placeholders = clientIds.map(() => '?').join(',');
      const yearWhere = [
        `fc.id_cliente IN (${placeholders})`,
        `fc.fecha_venta >= '2024-01-01'`,
      ];
      const yearParams = [...clientIds];

      if (year) {
        yearWhere.push('YEAR(fc.fecha_venta) = ?');
        yearParams.push(year);
      }

      const [yearRows] = await dbPromise.query(`
        SELECT
          fc.id_cliente,
          YEAR(fc.fecha_venta) AS anio,
          COUNT(DISTINCT fc.id_factura) AS facturas,
          COALESCE(SUM(fc.precio_venta * fc.cantidad), 0) AS total
        FROM facturas_c AS fc
        WHERE ${yearWhere.join(' AND ')}
        GROUP BY fc.id_cliente, YEAR(fc.fecha_venta)
        ORDER BY anio ASC
      `, yearParams);

      yearRows.forEach((row) => {
        const id = Number(row.id_cliente);
        if (!byYear.has(id)) byYear.set(id, {});
        byYear.get(id)[Number(row.anio)] = {
          total: Number(row.total || 0),
          facturas: Number(row.facturas || 0),
        };
      });
    }

    const data = rows.map((row, index) => {
      const total = Number(row.total_comprado || 0);
      const facturas = Number(row.facturas || 0);
      return {
        posicion: index + 1,
        id_cliente: Number(row.id_cliente),
        cliente: row.cliente,
        telefono: row.telefono || '',
        facturas,
        unidades: Number(row.unidades || 0),
        total_comprado: total,
        ticket_promedio: facturas > 0 ? total / facturas : 0,
        primera_compra: row.primera_compra,
        ultima_compra: row.ultima_compra,
        por_anio: byYear.get(Number(row.id_cliente)) || {},
      };
    });

    return res.json({
      success: true,
      data,
      meta: {
        year: year || 'todos',
        total_clientes: data.length,
        total_comprado: data.reduce((sum, item) => sum + item.total_comprado, 0),
      },
    });
  } catch (error) {
    const status = error.message.includes('no es válido') ? 400 : 500;
    console.error('Error consultando clientes destacados:', error);
    return res.status(status).json({
      success: false,
      message: error.message || 'No fue posible consultar los clientes.',
      error: error.sqlMessage || undefined,
    });
  }
});

router.get('/clientes/:id_cliente', async (req, res) => {
  try {
    const idCliente = Number(req.params.id_cliente);
    const year = normalizeYear(req.query.year);

    if (!Number.isInteger(idCliente) || idCliente <= 0) {
      return res.status(400).json({
        success: false,
        message: 'Cliente inválido.',
      });
    }

    const where = [
      'fc.id_cliente = ?',
      `fc.fecha_venta >= '2024-01-01'`,
    ];
    const params = [idCliente];

    if (year) {
      where.push('YEAR(fc.fecha_venta) = ?');
      params.push(year);
    }

    const [clientRows] = await dbPromise.query(`
      SELECT
        fc.id_cliente,
        COALESCE(c.nombre, CONCAT('Cliente ', fc.id_cliente)) AS cliente,
        c.telefono,
        c.direccion,
        COUNT(DISTINCT fc.id_factura) AS facturas,
        COALESCE(SUM(fc.cantidad), 0) AS unidades,
        COALESCE(SUM(fc.precio_venta * fc.cantidad), 0) AS total_comprado,
        DATE_FORMAT(MIN(fc.fecha_venta), '%Y-%m-%d') AS primera_compra,
        DATE_FORMAT(MAX(fc.fecha_venta), '%Y-%m-%d') AS ultima_compra
      FROM facturas_c AS fc
      LEFT JOIN clientes AS c
        ON c.id_cliente = fc.id_cliente
      WHERE ${where.join(' AND ')}
      GROUP BY
        fc.id_cliente,
        c.nombre,
        c.telefono,
        c.direccion
    `, params);

    if (!clientRows.length) {
      return res.status(404).json({
        success: false,
        message: 'El cliente no tiene compras en el periodo indicado.',
      });
    }

    const [yearRows] = await dbPromise.query(`
      SELECT
        YEAR(fc.fecha_venta) AS anio,
        COUNT(DISTINCT fc.id_factura) AS facturas,
        COALESCE(SUM(fc.cantidad), 0) AS unidades,
        COALESCE(SUM(fc.precio_venta * fc.cantidad), 0) AS total
      FROM facturas_c AS fc
      WHERE fc.id_cliente = ?
        AND fc.fecha_venta >= '2024-01-01'
      GROUP BY YEAR(fc.fecha_venta)
      ORDER BY anio ASC
    `, [idCliente]);

    const [invoiceRows] = await dbPromise.query(`
      SELECT
        fc.id_factura,
        fc.id_cliente,
        DATE_FORMAT(MIN(fc.fecha_venta), '%Y-%m-%d') AS fecha_venta,
        DATE_FORMAT(MAX(fc.fecha_cancelacion), '%Y-%m-%d') AS fecha_cancelacion,
        COUNT(*) AS lineas,
        COALESCE(SUM(fc.cantidad), 0) AS unidades,
        COALESCE(SUM(fc.precio_venta * fc.cantidad), 0) AS total_factura
      FROM facturas_c AS fc
      WHERE ${where.join(' AND ')}
      GROUP BY fc.id_factura, fc.id_cliente
      ORDER BY MIN(fc.fecha_venta) DESC, fc.id_factura DESC
      LIMIT 20
    `, params);

    const client = clientRows[0];
    const total = Number(client.total_comprado || 0);
    const facturas = Number(client.facturas || 0);

    return res.json({
      success: true,
      data: {
        id_cliente: Number(client.id_cliente),
        cliente: client.cliente,
        telefono: client.telefono || '',
        direccion: client.direccion || '',
        facturas,
        unidades: Number(client.unidades || 0),
        total_comprado: total,
        ticket_promedio: facturas > 0 ? total / facturas : 0,
        primera_compra: client.primera_compra,
        ultima_compra: client.ultima_compra,
        por_anio: yearRows.map((row) => ({
          anio: Number(row.anio),
          facturas: Number(row.facturas || 0),
          unidades: Number(row.unidades || 0),
          total: Number(row.total || 0),
        })),
        facturas_recientes: invoiceRows.map((row) => ({
          id_factura: Number(row.id_factura),
          id_cliente: Number(row.id_cliente),
          fecha_venta: row.fecha_venta,
          fecha_cancelacion: row.fecha_cancelacion,
          lineas: Number(row.lineas || 0),
          unidades: Number(row.unidades || 0),
          total_factura: Number(row.total_factura || 0),
        })),
      },
    });
  } catch (error) {
    const status = error.message.includes('no es válido') ? 400 : 500;
    console.error('Error consultando detalle de cliente:', error);
    return res.status(status).json({
      success: false,
      message: error.message || 'No fue posible consultar el cliente.',
      error: error.sqlMessage || undefined,
    });
  }
});

module.exports = router;
