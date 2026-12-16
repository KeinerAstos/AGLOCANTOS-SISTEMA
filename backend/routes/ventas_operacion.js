const express = require('express');
const PDFDocument = require('pdfkit');
const db = require('../config/db');

const router = express.Router();
const pool = db.promise();

let schemaCache = null;

function intOrNull(value) {
  const parsed = Number(value);
  return Number.isInteger(parsed) && parsed > 0 ? parsed : null;
}

function numberOr(value, fallback = 0) {
  const parsed = Number(value);
  return Number.isFinite(parsed) ? parsed : fallback;
}

function safeDate(value, fallback) {
  const text = String(value || fallback || '').trim();
  if (!/^\d{4}-\d{2}-\d{2}$/.test(text)) {
    throw new Error('La fecha debe tener el formato YYYY-MM-DD.');
  }
  return text;
}

function localToday() {
  const now = new Date();
  const year = now.getFullYear();
  const month = String(now.getMonth() + 1).padStart(2, '0');
  const day = String(now.getDate()).padStart(2, '0');
  return `${year}-${month}-${day}`;
}

function dateDaysAgo(days) {
  const date = new Date();
  date.setDate(date.getDate() - days);
  const year = date.getFullYear();
  const month = String(date.getMonth() + 1).padStart(2, '0');
  const day = String(date.getDate()).padStart(2, '0');
  return `${year}-${month}-${day}`;
}

function normalizeType(value) {
  const type = String(value || 'TODAS').trim().toUpperCase();
  const allowed = new Set([
    'TODAS',
    'VENTA_RAPIDA',
    'VENTA_FACTURADA',
    'FIANZA',
  ]);
  return allowed.has(type) ? type : 'TODAS';
}

function typeLabel(type) {
  if (type === 'VENTA_RAPIDA') return 'Venta rápida';
  if (type === 'VENTA_FACTURADA') return 'Venta facturada';
  return 'Venta a crédito';
}

function documentTypeForDespiece(type) {
  if (type === 'VENTA_FACTURADA') return 'FACTURA_VENTA';
  if (type === 'FIANZA') return 'VENTA_CREDITO';
  return null;
}

function ensureDateRange(from, to) {
  if (from > to) {
    throw new Error('La fecha inicial no puede ser posterior a la fecha final.');
  }
}

async function getSchema() {
  if (schemaCache) return schemaCache;

  const [rows] = await pool.query(
    `SELECT table_name, column_name
     FROM information_schema.columns
     WHERE table_schema = DATABASE()
       AND table_name IN (
         'ventas',
         'facturas_c',
         'facturas_f',
         'despieces',
         'bodegas'
       )`
  );

  const tables = new Map();

  for (const row of rows) {
    const table = String(row.table_name);
    const column = String(row.column_name);

    if (!tables.has(table)) {
      tables.set(table, new Set());
    }

    tables.get(table).add(column);
  }

  schemaCache = {
    tables,
    hasTable(name) {
      return tables.has(name);
    },
    hasColumn(table, column) {
      return tables.get(table)?.has(column) || false;
    },
  };

  return schemaCache;
}

function warehouseExpressions(schema, table, alias) {
  if (!schema.hasColumn(table, 'id_bodega')) {
    return {
      select: `NULL AS id_bodega, 'Sin bodega' AS bodega`,
      group: '',
      filter: '',
    };
  }

  return {
    select: `${alias}.id_bodega AS id_bodega,
      COALESCE(
        (
          SELECT b.nombre
          FROM bodegas b
          WHERE b.id_bodega = ${alias}.id_bodega
          LIMIT 1
        ),
        CONCAT('Bodega ', ${alias}.id_bodega)
      ) AS bodega`,
    group: `, ${alias}.id_bodega`,
    filter: ` AND ${alias}.id_bodega = ?`,
  };
}

async function queryRapidSales(filters, schema) {
  const warehouse = warehouseExpressions(schema, 'ventas', 'v');
  const params = [filters.from, filters.to];

  let warehouseFilter = '';

  if (filters.idWarehouse && schema.hasColumn('ventas', 'id_bodega')) {
    warehouseFilter = warehouse.filter;
    params.push(filters.idWarehouse);
  }

  const [rows] = await pool.query(
    `SELECT
       'VENTA_RAPIDA' AS tipo,
       v.id_venta AS id_interno,
       CONCAT('VR-', v.id_venta) AS documento,
       NULL AS numero_documento,
       DATE_FORMAT(v.fecha_venta, '%Y-%m-%d') AS fecha,
       NULL AS id_cliente,
       'Consumidor final' AS cliente,
       COALESCE(i.nombre, CONCAT('Producto ', v.id_producto)) AS resumen_productos,
       1 AS lineas,
       COALESCE(v.cantidad_venta, 0) AS unidades,
       COALESCE(v.cantidad_venta * v.precio_venta, 0) AS total,
       ${warehouse.select}
     FROM ventas v
     LEFT JOIN inventario i
       ON i.id_producto = v.id_producto
     WHERE v.fecha_venta BETWEEN ? AND ?
       ${warehouseFilter}
     ORDER BY v.fecha_venta DESC, v.id_venta DESC
     LIMIT 4000`,
    params
  );

  return rows;
}

async function queryInvoices(filters, schema) {
  const warehouse = warehouseExpressions(schema, 'facturas_c', 'fc');
  const dateExpr = 'COALESCE(fc.fecha_cancelacion, fc.fecha_venta)';
  const params = [filters.from, filters.to];

  let warehouseFilter = '';

  if (
    filters.idWarehouse &&
    schema.hasColumn('facturas_c', 'id_bodega')
  ) {
    warehouseFilter = warehouse.filter;
    params.push(filters.idWarehouse);
  }

  const [rows] = await pool.query(
    `SELECT
       'VENTA_FACTURADA' AS tipo,
       MIN(fc.id_codigo) AS id_interno,
       CONCAT('FAC-', fc.id_factura) AS documento,
       fc.id_factura AS numero_documento,
       DATE_FORMAT(${dateExpr}, '%Y-%m-%d') AS fecha,
       fc.id_cliente,
       COALESCE(c.nombre, CONCAT('Cliente ', fc.id_cliente)) AS cliente,
       GROUP_CONCAT(
         DISTINCT COALESCE(i.nombre, CONCAT('Producto ', fc.id_producto))
         ORDER BY i.nombre
         SEPARATOR ', '
       ) AS resumen_productos,
       COUNT(*) AS lineas,
       COALESCE(SUM(fc.cantidad), 0) AS unidades,
       COALESCE(SUM(fc.cantidad * fc.precio_venta), 0) AS total,
       ${warehouse.select}
     FROM facturas_c fc
     LEFT JOIN clientes c
       ON c.id_cliente = fc.id_cliente
     LEFT JOIN inventario i
       ON i.id_producto = fc.id_producto
     WHERE ${dateExpr} BETWEEN ? AND ?
       ${warehouseFilter}
     GROUP BY
       fc.id_factura,
       DATE(${dateExpr}),
       fc.id_cliente
       ${warehouse.group}
     ORDER BY ${dateExpr} DESC, MIN(fc.id_codigo) DESC
     LIMIT 4000`,
    params
  );

  return rows;
}

async function queryCreditSales(filters, schema) {
  const warehouse = warehouseExpressions(schema, 'facturas_f', 'ff');
  const params = [filters.from, filters.to];

  let warehouseFilter = '';

  if (
    filters.idWarehouse &&
    schema.hasColumn('facturas_f', 'id_bodega')
  ) {
    warehouseFilter = warehouse.filter;
    params.push(filters.idWarehouse);
  }

  const paidWarehouseMatch =
    schema.hasColumn('facturas_f', 'id_bodega') &&
    schema.hasColumn('facturas_c', 'id_bodega')
      ? 'AND COALESCE(fc_pagada.id_bodega, 0) = COALESCE(ff.id_bodega, 0)'
      : '';

  const [rows] = await pool.query(
    `SELECT
       'FIANZA' AS tipo,
       MIN(ff.id_codigo) AS id_interno,
       CONCAT('FIA-', ff.id_factura) AS documento,
       ff.id_factura AS numero_documento,
       DATE_FORMAT(ff.fecha_venta, '%Y-%m-%d') AS fecha,
       ff.id_cliente,
       COALESCE(c.nombre, CONCAT('Cliente ', ff.id_cliente)) AS cliente,
       GROUP_CONCAT(
         DISTINCT COALESCE(i.nombre, CONCAT('Producto ', ff.id_producto))
         ORDER BY i.nombre
         SEPARATOR ', '
       ) AS resumen_productos,
       COUNT(*) AS lineas,
       COALESCE(SUM(ff.cantidad), 0) AS unidades,
       COALESCE(SUM(ff.cantidad * ff.precio_venta), 0) AS total,
       ${warehouse.select}
     FROM facturas_f ff
     LEFT JOIN clientes c
       ON c.id_cliente = ff.id_cliente
     LEFT JOIN inventario i
       ON i.id_producto = ff.id_producto
     WHERE ff.fecha_venta BETWEEN ? AND ?
       ${warehouseFilter}
       AND NOT EXISTS (
         SELECT 1
         FROM facturas_c fc_pagada
         WHERE fc_pagada.id_factura = ff.id_factura
           AND fc_pagada.id_cliente = ff.id_cliente
           AND DATE(
             COALESCE(
               fc_pagada.fecha_cancelacion,
               fc_pagada.fecha_venta
             )
           ) = DATE(ff.fecha_venta)
           ${paidWarehouseMatch}
       )
     GROUP BY
       ff.id_factura,
       DATE(ff.fecha_venta),
       ff.id_cliente
       ${warehouse.group}
     ORDER BY ff.fecha_venta DESC, MIN(ff.id_codigo) DESC
     LIMIT 4000`,
    params
  );

  return rows;
}

function normalizeRow(row) {
  return {
    tipo: row.tipo,
    tipo_label: typeLabel(row.tipo),
    id_interno: Number(row.id_interno || 0),
    documento: row.documento,
    numero_documento:
      row.numero_documento == null
        ? null
        : Number(row.numero_documento),
    fecha: String(row.fecha || ''),
    id_cliente:
      row.id_cliente == null ? null : Number(row.id_cliente),
    cliente: row.cliente || 'Consumidor final',
    resumen_productos: row.resumen_productos || '',
    lineas: Number(row.lineas || 0),
    unidades: Number(row.unidades || 0),
    total: Number(row.total || 0),
    id_bodega:
      row.id_bodega == null ? null : Number(row.id_bodega),
    bodega: row.bodega || 'Sin bodega',
    id_despiece: null,
    tiene_despiece: false,
    despiece_ambiguo: false,
  };
}

async function attachDespieces(items, schema) {
  if (!schema.hasTable('despieces')) return items;

  const invoiceIds = [
    ...new Set(
      items
        .filter((item) => item.tipo === 'VENTA_FACTURADA')
        .map((item) => item.numero_documento)
        .filter(Boolean)
    ),
  ];

  const creditIds = [
    ...new Set(
      items
        .filter((item) => item.tipo === 'FIANZA')
        .map((item) => item.numero_documento)
        .filter(Boolean)
    ),
  ];

  const conditions = [];
  const params = [];

  if (invoiceIds.length > 0) {
    conditions.push(
      `(documento_tipo = 'FACTURA_VENTA'
        AND documento_id IN (${invoiceIds.map(() => '?').join(',')}))`
    );
    params.push(...invoiceIds);
  }

  if (creditIds.length > 0) {
    conditions.push(
      `(documento_tipo = 'VENTA_CREDITO'
        AND documento_id IN (${creditIds.map(() => '?').join(',')}))`
    );
    params.push(...creditIds);
  }

  if (conditions.length === 0) return items;

  const [rows] = await pool.query(
    `SELECT
       id_despiece,
       documento_tipo,
       documento_id
     FROM despieces
     WHERE ${conditions.join(' OR ')}
     ORDER BY id_despiece DESC`,
    params
  );

  const map = new Map();

  for (const row of rows) {
    const key = `${row.documento_tipo}:${row.documento_id}`;

    if (!map.has(key)) {
      map.set(key, Number(row.id_despiece));
    }
  }

  const repeated = new Map();

  for (const item of items) {
    if (!item.numero_documento) continue;

    const key = `${item.tipo}:${item.numero_documento}`;
    repeated.set(key, Number(repeated.get(key) || 0) + 1);
  }

  return items.map((item) => {
    const documentType = documentTypeForDespiece(item.tipo);

    if (!documentType || !item.numero_documento) {
      return item;
    }

    const idDespiece = map.get(
      `${documentType}:${item.numero_documento}`
    );

    return {
      ...item,
      id_despiece: idDespiece || null,
      tiene_despiece: Boolean(idDespiece),
      despiece_ambiguo:
        Boolean(idDespiece) &&
        Number(
          repeated.get(`${item.tipo}:${item.numero_documento}`) || 0
        ) > 1,
    };
  });
}

function searchItems(items, query) {
  const q = String(query || '').trim().toLowerCase();

  if (!q) return items;

  return items.filter((item) =>
    [
      item.documento,
      item.numero_documento,
      item.cliente,
      item.resumen_productos,
      item.bodega,
      item.tipo_label,
      item.fecha,
    ]
      .filter((value) => value != null)
      .some((value) =>
        String(value).toLowerCase().includes(q)
      )
  );
}

function sortItems(items) {
  return [...items].sort((a, b) => {
    const dateCompare = String(b.fecha).localeCompare(String(a.fecha));

    if (dateCompare !== 0) return dateCompare;

    if (a.tipo !== b.tipo) {
      return a.tipo.localeCompare(b.tipo);
    }

    return Number(b.id_interno || 0) - Number(a.id_interno || 0);
  });
}

function operationFiltersFromQuery(query) {
  return {
    type: normalizeType(query.tipo),
    from: safeDate(query.fecha_desde, dateDaysAgo(30)),
    to: safeDate(query.fecha_hasta, localToday()),
    idWarehouse: intOrNull(query.id_bodega),
    search: String(query.q || '').trim(),
  };
}

async function loadOperation(query, schema) {
  const type = normalizeType(query.tipo);
  const internalId = intOrNull(query.id_interno);
  const documentNumber = intOrNull(query.numero_documento);
  const clientId = intOrNull(query.id_cliente);
  const warehouseId = intOrNull(query.id_bodega);
  const date = safeDate(query.fecha, '');

  if (type === 'VENTA_RAPIDA') {
    if (!internalId) {
      const error = new Error('Falta el ID de la venta rápida.');
      error.statusCode = 400;
      throw error;
    }

    const warehouse = warehouseExpressions(schema, 'ventas', 'v');

    const [rows] = await pool.query(
      `SELECT
         v.id_venta AS id_interno,
         v.id_producto,
         v.id_lote,
         DATE_FORMAT(v.fecha_venta, '%Y-%m-%d') AS fecha,
         COALESCE(i.nombre, CONCAT('Producto ', v.id_producto)) AS producto,
         COALESCE(v.cantidad_venta, 0) AS cantidad,
         COALESCE(v.precio_venta, 0) AS precio_venta,
         COALESCE(v.cantidad_venta * v.precio_venta, 0) AS total,
         ${warehouse.select}
       FROM ventas v
       LEFT JOIN inventario i
         ON i.id_producto = v.id_producto
       WHERE v.id_venta = ?
       LIMIT 1`,
      [internalId]
    );

    if (rows.length === 0) return null;

    const row = rows[0];

    return {
      tipo: 'VENTA_RAPIDA',
      tipo_label: typeLabel('VENTA_RAPIDA'),
      documento: `VR-${row.id_interno}`,
      numero_documento: null,
      fecha: row.fecha,
      id_cliente: null,
      cliente: 'Consumidor final',
      id_bodega:
        row.id_bodega == null ? null : Number(row.id_bodega),
      bodega: row.bodega || 'Sin bodega',
      productos: [
        {
          id_producto: Number(row.id_producto || 0),
          id_lote: Number(row.id_lote || 0),
          producto: row.producto,
          cantidad: Number(row.cantidad || 0),
          precio_venta: Number(row.precio_venta || 0),
          total: Number(row.total || 0),
        },
      ],
      total: Number(row.total || 0),
      unidades: Number(row.cantidad || 0),
      lineas: 1,
      id_despiece: null,
      tiene_despiece: false,
      despiece_ambiguo: false,
      repetido: false,
    };
  }

  if (!documentNumber || !date) {
    const error = new Error(
      'Faltan número y fecha del comprobante.'
    );
    error.statusCode = 400;
    throw error;
  }

  const isInvoice = type === 'VENTA_FACTURADA';
  const table = isInvoice ? 'facturas_c' : 'facturas_f';
  const alias = isInvoice ? 'fc' : 'ff';
  const dateExpr = isInvoice
    ? 'COALESCE(fc.fecha_cancelacion, fc.fecha_venta)'
    : 'ff.fecha_venta';
  const warehouse = warehouseExpressions(schema, table, alias);

  const where = [
    `${alias}.id_factura = ?`,
    `DATE(${dateExpr}) = ?`,
  ];
  const params = [documentNumber, date];

  if (clientId) {
    where.push(`${alias}.id_cliente = ?`);
    params.push(clientId);
  }

  if (warehouseId && schema.hasColumn(table, 'id_bodega')) {
    where.push(`${alias}.id_bodega = ?`);
    params.push(warehouseId);
  }

  const [rows] = await pool.query(
    `SELECT
       ${alias}.id_codigo,
       ${alias}.id_factura,
       ${alias}.id_producto,
       ${alias}.id_lote,
       ${alias}.id_cliente,
       DATE_FORMAT(${dateExpr}, '%Y-%m-%d') AS fecha,
       COALESCE(c.nombre, CONCAT('Cliente ', ${alias}.id_cliente)) AS cliente,
       c.telefono,
       c.direccion,
       COALESCE(i.nombre, CONCAT('Producto ', ${alias}.id_producto)) AS producto,
       COALESCE(${alias}.cantidad, 0) AS cantidad,
       COALESCE(${alias}.precio_venta, 0) AS precio_venta,
       COALESCE(${alias}.cantidad * ${alias}.precio_venta, 0) AS total,
       ${warehouse.select}
     FROM ${table} ${alias}
     LEFT JOIN clientes c
       ON c.id_cliente = ${alias}.id_cliente
     LEFT JOIN inventario i
       ON i.id_producto = ${alias}.id_producto
     WHERE ${where.join(' AND ')}
     ORDER BY ${alias}.id_codigo`,
    params
  );

  if (rows.length === 0) return null;

  const documentType = documentTypeForDespiece(type);
  let idDespiece = null;

  if (schema.hasTable('despieces')) {
    const [despieceRows] = await pool.query(
      `SELECT id_despiece
       FROM despieces
       WHERE documento_tipo = ?
         AND documento_id = ?
       ORDER BY id_despiece DESC
       LIMIT 1`,
      [documentType, documentNumber]
    );

    idDespiece = intOrNull(despieceRows[0]?.id_despiece);
  }

  const duplicateWarehouseGroup =
    schema.hasColumn(table, 'id_bodega')
      ? `, ${alias}.id_bodega`
      : '';

  const [duplicateRows] = await pool.query(
    `SELECT COUNT(*) AS total
     FROM (
       SELECT
         DATE(${dateExpr}) AS fecha,
         ${alias}.id_cliente
         ${duplicateWarehouseGroup}
       FROM ${table} ${alias}
       WHERE ${alias}.id_factura = ?
       GROUP BY
         DATE(${dateExpr}),
         ${alias}.id_cliente
         ${duplicateWarehouseGroup}
     ) grupos`,
    [documentNumber]
  );

  const total = rows.reduce(
    (sum, row) => sum + Number(row.total || 0),
    0
  );
  const units = rows.reduce(
    (sum, row) => sum + Number(row.cantidad || 0),
    0
  );

  return {
    tipo: type,
    tipo_label: typeLabel(type),
    documento: `${isInvoice ? 'FAC' : 'FIA'}-${documentNumber}`,
    numero_documento: documentNumber,
    fecha: rows[0].fecha,
    id_cliente: Number(rows[0].id_cliente || 0),
    cliente: rows[0].cliente,
    telefono: rows[0].telefono || '',
    direccion: rows[0].direccion || '',
    id_bodega:
      rows[0].id_bodega == null
        ? null
        : Number(rows[0].id_bodega),
    bodega: rows[0].bodega || 'Sin bodega',
    productos: rows.map((row) => ({
      id_producto: Number(row.id_producto || 0),
      id_lote: Number(row.id_lote || 0),
      producto: row.producto,
      cantidad: Number(row.cantidad || 0),
      precio_venta: Number(row.precio_venta || 0),
      total: Number(row.total || 0),
    })),
    total,
    unidades: units,
    lineas: rows.length,
    id_despiece: idDespiece,
    tiene_despiece: Boolean(idDespiece),
    despiece_ambiguo:
      Boolean(idDespiece) &&
      Number(duplicateRows[0]?.total || 0) > 1,
    repetido: Number(duplicateRows[0]?.total || 0) > 1,
  };
}

function operationQueryString(detail) {
  const params = new URLSearchParams({
    tipo: detail.tipo,
    fecha: detail.fecha,
  });

  if (detail.id_interno) {
    params.set('id_interno', String(detail.id_interno));
  }

  if (detail.numero_documento) {
    params.set(
      'numero_documento',
      String(detail.numero_documento)
    );
  }

  if (detail.id_cliente) {
    params.set('id_cliente', String(detail.id_cliente));
  }

  if (detail.id_bodega) {
    params.set('id_bodega', String(detail.id_bodega));
  }

  return params.toString();
}

router.get('/', async (req, res) => {
  try {
    const filters = operationFiltersFromQuery(req.query);
    ensureDateRange(filters.from, filters.to);

    const page = Math.max(intOrNull(req.query.page) || 1, 1);
    const limit = Math.min(
      Math.max(intOrNull(req.query.limit) || 25, 1),
      100
    );

    const schema = await getSchema();
    const resultSets = [];

    if (
      filters.type === 'TODAS' ||
      filters.type === 'VENTA_RAPIDA'
    ) {
      resultSets.push(await queryRapidSales(filters, schema));
    }

    if (
      filters.type === 'TODAS' ||
      filters.type === 'VENTA_FACTURADA'
    ) {
      resultSets.push(await queryInvoices(filters, schema));
    }

    if (
      filters.type === 'TODAS' ||
      filters.type === 'FIANZA'
    ) {
      resultSets.push(await queryCreditSales(filters, schema));
    }

    let items = resultSets
      .flat()
      .map(normalizeRow);

    items = await attachDespieces(items, schema);
    items = searchItems(items, filters.search);
    items = sortItems(items);

    const totals = items.reduce(
      (acc, item) => {
        acc.total += item.total;
        acc.unidades += item.unidades;
        acc.documentos += 1;

        if (item.tipo === 'VENTA_RAPIDA') acc.rapidas += 1;
        if (item.tipo === 'VENTA_FACTURADA') acc.facturadas += 1;
        if (item.tipo === 'FIANZA') acc.fianzas += 1;
        if (item.tiene_despiece) acc.con_despiece += 1;

        return acc;
      },
      {
        total: 0,
        unidades: 0,
        documentos: 0,
        rapidas: 0,
        facturadas: 0,
        fianzas: 0,
        con_despiece: 0,
      }
    );

    const totalItems = items.length;
    const totalPages = Math.max(
      Math.ceil(totalItems / limit),
      1
    );
    const safePage = Math.min(page, totalPages);
    const offset = (safePage - 1) * limit;
    const pageItems = items.slice(offset, offset + limit);

    return res.json({
      success: true,
      filters: {
        tipo: filters.type,
        fecha_desde: filters.from,
        fecha_hasta: filters.to,
        id_bodega: filters.idWarehouse,
        q: filters.search,
      },
      totals,
      items: pageItems.map((item) => ({
        ...item,
        detalle_query: operationQueryString(item),
      })),
      pagination: {
        page: safePage,
        limit,
        total: totalItems,
        total_pages: totalPages,
      },
    });
  } catch (error) {
    const status =
      error.message.includes('fecha') ? 400 : 500;

    console.error(
      'Error consultando ventas del día a día:',
      error
    );

    return res.status(status).json({
      success: false,
      message:
        error.sqlMessage ||
        error.message ||
        'No fue posible consultar las ventas.',
    });
  }
});

router.get('/detalle', async (req, res) => {
  try {
    const schema = await getSchema();
    const detail = await loadOperation(req.query, schema);

    if (!detail) {
      return res.status(404).json({
        success: false,
        message: 'La operación solicitada no fue encontrada.',
      });
    }

    return res.json({
      success: true,
      detalle: detail,
    });
  } catch (error) {
    console.error('Error consultando detalle de venta:', error);

    return res
      .status(error.statusCode || 500)
      .json({
        success: false,
        message:
          error.sqlMessage ||
          error.message ||
          'No fue posible consultar el detalle.',
      });
  }
});

router.get('/comprobante', async (req, res) => {
  try {
    const schema = await getSchema();
    const detail = await loadOperation(req.query, schema);

    if (!detail) {
      return res.status(404).send('Operación no encontrada.');
    }

    const doc = new PDFDocument({
      size: 'LETTER',
      margin: 42,
      bufferPages: true,
    });

    const fileName = `comprobante_${detail.documento}_${detail.fecha}.pdf`;

    res.setHeader('Content-Type', 'application/pdf');
    res.setHeader(
      'Content-Disposition',
      `inline; filename="${fileName}"`
    );

    doc.pipe(res);

    doc
      .font('Helvetica-Bold')
      .fontSize(20)
      .text('STR · COMPROBANTE DE VENTA');

    doc
      .moveDown(0.3)
      .font('Helvetica')
      .fontSize(10)
      .fillColor('#4b5563')
      .text(`${detail.tipo_label} · ${detail.documento}`);

    doc.moveDown(1);
    doc.fillColor('#111827');

    const info = [
      ['Fecha', detail.fecha],
      ['Cliente', detail.cliente],
      ['Bodega', detail.bodega],
      ['Documento', detail.documento],
    ];

    if (detail.direccion) {
      info.push(['Dirección', detail.direccion]);
    }

    if (detail.telefono) {
      info.push(['Teléfono', detail.telefono]);
    }

    for (const [label, value] of info) {
      doc
        .font('Helvetica-Bold')
        .text(`${label}: `, { continued: true })
        .font('Helvetica')
        .text(String(value || '—'));
    }

    doc.moveDown(1.1);

    const columns = {
      product: 42,
      lot: 320,
      qty: 382,
      price: 438,
      total: 522,
    };

    function drawTableHeader() {
      const y = doc.y;

      doc
        .font('Helvetica-Bold')
        .fontSize(9)
        .fillColor('#111827');

      doc.text('Producto', columns.product, y, { width: 270 });
      doc.text('Lote', columns.lot, y, {
        width: 54,
        align: 'right',
      });
      doc.text('Cant.', columns.qty, y, {
        width: 48,
        align: 'right',
      });
      doc.text('Precio', columns.price, y, {
        width: 76,
        align: 'right',
      });
      doc.text('Total', columns.total, y, {
        width: 50,
        align: 'right',
      });

      doc
        .moveTo(42, y + 14)
        .lineTo(570, y + 14)
        .strokeColor('#d1d5db')
        .stroke();

      doc.y = y + 22;
    }

    drawTableHeader();

    for (const product of detail.productos) {
      if (doc.y > 700) {
        doc.addPage();
        drawTableHeader();
      }

      const y = doc.y;

      doc
        .font('Helvetica')
        .fontSize(8.5)
        .fillColor('#111827');

      doc.text(product.producto, columns.product, y, {
        width: 270,
      });
      doc.text(String(product.id_lote || '—'), columns.lot, y, {
        width: 54,
        align: 'right',
      });
      doc.text(
        numberOr(product.cantidad).toLocaleString('es-CO', {
          maximumFractionDigits: 2,
        }),
        columns.qty,
        y,
        {
          width: 48,
          align: 'right',
        }
      );
      doc.text(
        numberOr(product.precio_venta).toLocaleString('es-CO', {
          style: 'currency',
          currency: 'COP',
          maximumFractionDigits: 0,
        }),
        columns.price,
        y,
        {
          width: 76,
          align: 'right',
        }
      );
      doc.text(
        numberOr(product.total).toLocaleString('es-CO', {
          style: 'currency',
          currency: 'COP',
          maximumFractionDigits: 0,
        }),
        columns.total,
        y,
        {
          width: 50,
          align: 'right',
        }
      );

      doc.y = Math.max(doc.y, y + 18);
    }

    doc.moveDown(0.7);
    doc
      .moveTo(42, doc.y)
      .lineTo(570, doc.y)
      .strokeColor('#9ca3af')
      .stroke();

    doc.moveDown(0.6);

    doc
      .font('Helvetica-Bold')
      .fontSize(12)
      .text(
        `TOTAL: ${numberOr(detail.total).toLocaleString('es-CO', {
          style: 'currency',
          currency: 'COP',
          maximumFractionDigits: 0,
        })}`,
        { align: 'right' }
      );

    if (detail.tiene_despiece) {
      doc
        .moveDown(0.7)
        .font('Helvetica')
        .fontSize(9)
        .fillColor('#374151')
        .text(
          'Esta operación tiene un despiece de corte asociado en STR.'
        );
    }

    if (detail.despiece_ambiguo) {
      doc
        .moveDown(0.4)
        .font('Helvetica-Bold')
        .fillColor('#9a3412')
        .text(
          'Advertencia: este número de factura aparece en más de una fecha. Verifique el despiece antes de imprimir.'
        );
    }

    const range = doc.bufferedPageRange();

    for (
      let pageIndex = range.start;
      pageIndex < range.start + range.count;
      pageIndex += 1
    ) {
      doc.switchToPage(pageIndex);
      doc
        .font('Helvetica')
        .fontSize(7)
        .fillColor('#6b7280')
        .text(
          `Página ${pageIndex + 1} de ${range.count}`,
          42,
          748,
          {
            width: 528,
            align: 'right',
          }
        );
    }

    doc.end();
  } catch (error) {
    console.error('Error generando comprobante:', error);

    if (!res.headersSent) {
      return res
        .status(error.statusCode || 500)
        .send(
          error.sqlMessage ||
          error.message ||
          'No fue posible generar el comprobante.'
        );
    }

    return res.end();
  }
});

module.exports = router;
