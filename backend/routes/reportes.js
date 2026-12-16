const express = require('express');
const router = express.Router();
const db = require('../config/db');

const dbPromise = db.promise();

// ===============================
// Helpers generales
// ===============================
function getLimit(req, defaultLimit = 10, maxLimit = 100) {
  const raw = Number(req.query.limit || defaultLimit);
  if (!Number.isFinite(raw)) return defaultLimit;
  return Math.min(Math.max(Math.trunc(raw), 1), maxLimit);
}

function getPage(req) {
  const raw = Number(req.query.page || 1);
  if (!Number.isFinite(raw)) return 1;
  return Math.max(Math.trunc(raw), 1);
}

function normalizarAlcance(value) {
  const alcance = String(value || 'vendido').trim().toLowerCase();
  return ['vendido', 'cobrado', 'pendiente'].includes(alcance)
    ? alcance
    : 'vendido';
}

function normalizarPeriodo(value) {
  return String(value || 'calendario').trim().toLowerCase() === 'ciclo'
    ? 'ciclo'
    : 'calendario';
}

function fechaSql(date) {
  const year = date.getUTCFullYear();
  const month = String(date.getUTCMonth() + 1).padStart(2, '0');
  const day = String(date.getUTCDate()).padStart(2, '0');
  return `${year}-${month}-${day}`;
}

function mesActual() {
  const now = new Date();
  return `${now.getFullYear()}-${String(now.getMonth() + 1).padStart(2, '0')}`;
}

function validarMes(value) {
  const mes = String(value || mesActual()).trim();
  if (!/^\d{4}-\d{2}$/.test(mes)) {
    throw new Error('El mes debe tener el formato YYYY-MM.');
  }

  const [year, month] = mes.split('-').map(Number);
  if (month < 1 || month > 12 || year < 1900 || year > 2200) {
    throw new Error('El mes indicado no es válido.');
  }

  return { mes, year, month };
}

function validarFecha(value) {
  const fecha = String(value || '').trim();
  if (!/^\d{4}-\d{2}-\d{2}$/.test(fecha)) {
    throw new Error('La fecha debe tener el formato YYYY-MM-DD.');
  }
  return fecha;
}

function obtenerRangoMes(mesValue, periodoValue) {
  const { mes, year, month } = validarMes(mesValue);
  const periodo = normalizarPeriodo(periodoValue);

  let inicio;
  let finExclusivo;

  if (periodo === 'ciclo') {
    inicio = new Date(Date.UTC(year, month - 2, 21));
    finExclusivo = new Date(Date.UTC(year, month - 1, 21));
  } else {
    inicio = new Date(Date.UTC(year, month - 1, 1));
    finExclusivo = new Date(Date.UTC(year, month, 1));
  }

  return {
    mes,
    periodo,
    inicio: fechaSql(inicio),
    finExclusivo: fechaSql(finExclusivo),
    fin: fechaSql(new Date(finExclusivo.getTime() - 86400000)),
  };
}

function buildPeriodoExpr(fechaCampo) {
  return `
    DATE_FORMAT(
      CASE
        WHEN DAY(${fechaCampo}) >= 21
          THEN DATE_FORMAT(${fechaCampo}, '%Y-%m-01')
        ELSE DATE_FORMAT(DATE_SUB(${fechaCampo}, INTERVAL 1 MONTH), '%Y-%m-01')
      END,
      '%Y-%m-01'
    )
  `;
}

function labelAlcance(alcance) {
  if (alcance === 'cobrado') return 'Cobrado';
  if (alcance === 'pendiente') return 'Crédito pendiente';
  return 'Total vendido';
}

// ===============================
// Base analítica unificada
//
// vendido:
//   fecha de la venta; incluye venta rápida, factura pagada y crédito vigente.
// cobrado:
//   fecha del recaudo; venta rápida usa fecha_venta y factura pagada usa
//   fecha_cancelacion.
// pendiente:
//   fecha de la venta; solo créditos que siguen pendientes.
//
// Se excluyen de facturas_f las facturas que ya existen en facturas_c para
// evitar doble contabilización de registros históricos inconsistentes.
// ===============================
function buildMovimientosSQL(alcanceValue = 'vendido') {
  const alcance = normalizarAlcance(alcanceValue);
  const partes = [];

  if (alcance !== 'pendiente') {
    partes.push(`
      SELECT
        'VENTA_RAPIDA' AS tipo_venta,
        'Venta rápida' AS tipo_label,
        vt.id_venta AS id_movimiento,
        vt.id_venta AS id_linea,
        CONCAT('VR-', vt.id_venta) AS documento,
        vt.id_producto,
        vt.id_lote,
        NULL AS id_cliente,
        'Consumidor final' AS cliente,
        COALESCE(inv.nombre, CONCAT('Producto ', vt.id_producto)) AS producto,
        vt.cantidad_venta AS cantidad,
        vt.precio_venta,
        L.precio_compra,
        vt.fecha_venta,
        vt.fecha_venta AS fecha_pago,
        vt.fecha_venta AS fecha_analisis,
        'COBRADA' AS estado_pago,
        (vt.precio_venta * vt.cantidad_venta) AS precio_total,
        (L.precio_compra * vt.cantidad_venta) AS compra_total,
        ((vt.precio_venta - L.precio_compra) * vt.cantidad_venta) AS ganancia
      FROM ventas vt
      INNER JOIN lotes L ON L.id_lote = vt.id_lote
      LEFT JOIN inventario inv ON inv.id_producto = vt.id_producto
      WHERE vt.fecha_venta IS NOT NULL
    `);

    const fechaFactura = alcance === 'cobrado'
      ? 'fc.fecha_cancelacion'
      : 'fc.fecha_venta';

    partes.push(`
      SELECT
        'VENTA_FACTURADA' AS tipo_venta,
        'Venta facturada' AS tipo_label,
        fc.id_factura AS id_movimiento,
        fc.id_codigo AS id_linea,
        CONCAT('FAC-', fc.id_factura) AS documento,
        fc.id_producto,
        fc.id_lote,
        fc.id_cliente,
        COALESCE(cli.nombre, CONCAT('Cliente ', fc.id_cliente)) AS cliente,
        COALESCE(inv.nombre, CONCAT('Producto ', fc.id_producto)) AS producto,
        fc.cantidad,
        fc.precio_venta,
        L.precio_compra,
        fc.fecha_venta,
        fc.fecha_cancelacion AS fecha_pago,
        ${fechaFactura} AS fecha_analisis,
        'COBRADA' AS estado_pago,
        (fc.precio_venta * fc.cantidad) AS precio_total,
        (L.precio_compra * fc.cantidad) AS compra_total,
        ((fc.precio_venta - L.precio_compra) * fc.cantidad) AS ganancia
      FROM facturas_c fc
      INNER JOIN lotes L ON L.id_lote = fc.id_lote
      LEFT JOIN inventario inv ON inv.id_producto = fc.id_producto
      LEFT JOIN clientes cli ON cli.id_cliente = fc.id_cliente
      WHERE ${fechaFactura} IS NOT NULL
    `);
  }

  if (alcance !== 'cobrado') {
    partes.push(`
      SELECT
        'FIANZA' AS tipo_venta,
        'Crédito pendiente' AS tipo_label,
        ff.id_factura AS id_movimiento,
        ff.id_codigo AS id_linea,
        CONCAT('FIA-', ff.id_factura) AS documento,
        ff.id_producto,
        ff.id_lote,
        ff.id_cliente,
        COALESCE(cli.nombre, CONCAT('Cliente ', ff.id_cliente)) AS cliente,
        COALESCE(inv.nombre, CONCAT('Producto ', ff.id_producto)) AS producto,
        ff.cantidad,
        ff.precio_venta,
        L.precio_compra,
        ff.fecha_venta,
        NULL AS fecha_pago,
        ff.fecha_venta AS fecha_analisis,
        'PENDIENTE' AS estado_pago,
        (ff.precio_venta * ff.cantidad) AS precio_total,
        (L.precio_compra * ff.cantidad) AS compra_total,
        ((ff.precio_venta - L.precio_compra) * ff.cantidad) AS ganancia
      FROM facturas_f ff
      INNER JOIN lotes L ON L.id_lote = ff.id_lote
      LEFT JOIN inventario inv ON inv.id_producto = ff.id_producto
      LEFT JOIN clientes cli ON cli.id_cliente = ff.id_cliente
      WHERE ff.fecha_venta IS NOT NULL
        AND NOT EXISTS (
          SELECT 1
          FROM facturas_c fc_pagada
          WHERE fc_pagada.id_factura = ff.id_factura
            AND fc_pagada.id_cliente = ff.id_cliente
        )
    `);
  }

  return partes.join('\nUNION ALL\n');
}

function resumenSelectSQL() {
  return `
    SELECT
      COALESCE(SUM(precio_total), 0) AS ventas_total,
      COALESCE(SUM(compra_total), 0) AS costo_total,
      COALESCE(SUM(ganancia), 0) AS ganancia_total,
      COALESCE(SUM(cantidad), 0) AS unidades_total,
      COUNT(DISTINCT CONCAT(tipo_venta, '-', id_movimiento)) AS documentos_total,
      COUNT(DISTINCT id_producto) AS productos_vendidos,
      COALESCE(SUM(ganancia) / NULLIF(SUM(precio_total), 0) * 100, 0) AS margen_total,
      COALESCE(
        SUM(precio_total) /
        NULLIF(COUNT(DISTINCT CONCAT(tipo_venta, '-', id_movimiento)), 0),
        0
      ) AS ticket_promedio
  `;
}

async function consultarResumenRango(alcance, inicio, finExclusivo) {
  const sql = `
    ${resumenSelectSQL()}
    FROM (
      ${buildMovimientosSQL(alcance)}
    ) mov
    WHERE mov.fecha_analisis >= ?
      AND mov.fecha_analisis < ?
  `;

  const [rows] = await dbPromise.query(sql, [inicio, finExclusivo]);
  return rows[0] || {};
}

function completarDias(inicio, finExclusivo, rows) {
  const porFecha = new Map(
    rows.map((row) => [String(row.fecha), row])
  );

  const dias = [];
  const cursor = new Date(`${inicio}T00:00:00Z`);
  const fin = new Date(`${finExclusivo}T00:00:00Z`);

  while (cursor < fin) {
    const fecha = fechaSql(cursor);
    const row = porFecha.get(fecha) || {};

    dias.push({
      fecha,
      dia: cursor.getUTCDate(),
      ventas: Number(row.ventas || 0),
      costo: Number(row.costo || 0),
      ganancia: Number(row.ganancia || 0),
      margen: Number(row.margen || 0),
      unidades: Number(row.unidades || 0),
      documentos: Number(row.documentos || 0),
    });

    cursor.setUTCDate(cursor.getUTCDate() + 1);
  }

  return dias;
}

// ===============================
// PROMEDIO MENSUAL 21-20
// GET /reportes/promedio-mensual?alcance=vendido
// ===============================
router.get('/promedio-mensual', async (req, res) => {
  try {
    const alcance = String(req.query.incluir_fianzas || '1') === '0'
      ? 'cobrado'
      : normalizarAlcance(req.query.alcance);

    const movimientosSQL = buildMovimientosSQL(alcance);
    const mesBase = buildPeriodoExpr('fecha_analisis');

    const sql = `
      SELECT
        ${mesBase} AS mes_base,
        CONCAT(
          '21 ', DATE_FORMAT(${mesBase}, '%b %Y'),
          ' - 20 ', DATE_FORMAT(DATE_ADD(${mesBase}, INTERVAL 1 MONTH), '%b %Y')
        ) AS rango,
        SUM(precio_total) AS precio_total,
        SUM(compra_total) AS compra_total,
        SUM(ganancia) AS ganancia
      FROM (
        ${movimientosSQL}
      ) total
      WHERE fecha_analisis >= '2000-01-01'
      GROUP BY ${mesBase}
      ORDER BY mes_base ASC
    `;

    const [rows] = await dbPromise.query(sql);
    return res.json(rows);
  } catch (error) {
    console.error('❌ Error promedio mensual:', error);
    return res.status(500).json({
      success: false,
      message: 'Error en la consulta de promedio mensual',
      error: error.sqlMessage || error.message,
    });
  }
});

// ===============================
// RESUMEN EJECUTIVO
// GET /reportes/resumen-avanzado?alcance=vendido
// ===============================
router.get('/resumen-avanzado', async (req, res) => {
  try {
    const alcance = normalizarAlcance(req.query.alcance);

    const sql = `
      ${resumenSelectSQL()}
      FROM (
        ${buildMovimientosSQL(alcance)}
      ) mov
    `;

    const [rows] = await dbPromise.query(sql);
    return res.json({
      ...(rows[0] || {}),
      alcance,
      alcance_label: labelAlcance(alcance),
    });
  } catch (error) {
    console.error('❌ Error resumen avanzado:', error);
    return res.status(500).json({
      success: false,
      message: 'Error calculando resumen avanzado',
      error: error.sqlMessage || error.message,
    });
  }
});

// ===============================
// EVOLUCIÓN POR PERIODO 21-20
// GET /reportes/evolucion?alcance=vendido
// ===============================
router.get('/evolucion', async (req, res) => {
  try {
    const alcance = normalizarAlcance(req.query.alcance);
    const mesBase = buildPeriodoExpr('fecha_analisis');

    const sql = `
      SELECT
        ${mesBase} AS mes_base,
        CONCAT(
          '21 ', DATE_FORMAT(${mesBase}, '%b %Y'),
          ' - 20 ', DATE_FORMAT(DATE_ADD(${mesBase}, INTERVAL 1 MONTH), '%b %Y')
        ) AS periodo,
        SUM(precio_total) AS ventas,
        SUM(compra_total) AS costo,
        SUM(ganancia) AS ganancia,
        SUM(cantidad) AS unidades,
        COUNT(DISTINCT CONCAT(tipo_venta, '-', id_movimiento)) AS documentos,
        COALESCE(SUM(ganancia) / NULLIF(SUM(precio_total), 0) * 100, 0) AS margen,
        COALESCE(
          SUM(precio_total) /
          NULLIF(COUNT(DISTINCT CONCAT(tipo_venta, '-', id_movimiento)), 0),
          0
        ) AS ticket_promedio
      FROM (
        ${buildMovimientosSQL(alcance)}
      ) mov
      WHERE fecha_analisis >= '2000-01-01'
      GROUP BY ${mesBase}
      ORDER BY mes_base ASC
    `;

    const [rows] = await dbPromise.query(sql);
    return res.json(rows);
  } catch (error) {
    console.error('❌ Error evolución reportes:', error);
    return res.status(500).json({
      success: false,
      message: 'Error calculando evolución',
      error: error.sqlMessage || error.message,
    });
  }
});

// ===============================
// VENTAS POR TIPO
// GET /reportes/ventas-tipo?alcance=vendido
// ===============================
router.get('/ventas-tipo', async (req, res) => {
  try {
    const alcance = normalizarAlcance(req.query.alcance);

    const sql = `
      SELECT
        tipo_venta,
        MAX(tipo_label) AS tipo_label,
        SUM(precio_total) AS ventas,
        SUM(compra_total) AS costo,
        SUM(ganancia) AS ganancia,
        SUM(cantidad) AS unidades,
        COUNT(DISTINCT CONCAT(tipo_venta, '-', id_movimiento)) AS documentos,
        COALESCE(SUM(ganancia) / NULLIF(SUM(precio_total), 0) * 100, 0) AS margen
      FROM (
        ${buildMovimientosSQL(alcance)}
      ) mov
      GROUP BY tipo_venta
      ORDER BY ventas DESC
    `;

    const [rows] = await dbPromise.query(sql);
    return res.json(rows);
  } catch (error) {
    console.error('❌ Error ventas por tipo:', error);
    return res.status(500).json({
      success: false,
      message: 'Error calculando ventas por tipo',
      error: error.sqlMessage || error.message,
    });
  }
});

// ===============================
// PRODUCTOS MÁS RENTABLES
// GET /reportes/productos-rentables?limit=10&alcance=vendido
// ===============================
router.get('/productos-rentables', async (req, res) => {
  try {
    const limit = getLimit(req, 10, 30);
    const alcance = normalizarAlcance(req.query.alcance);

    const sql = `
      SELECT
        mov.id_producto,
        MAX(mov.producto) AS producto,
        SUM(mov.cantidad) AS unidades,
        SUM(mov.precio_total) AS ventas,
        SUM(mov.compra_total) AS costo,
        SUM(mov.ganancia) AS ganancia,
        COALESCE(SUM(mov.ganancia) / NULLIF(SUM(mov.precio_total), 0) * 100, 0) AS margen,
        COUNT(DISTINCT CONCAT(mov.tipo_venta, '-', mov.id_movimiento)) AS documentos
      FROM (
        ${buildMovimientosSQL(alcance)}
      ) mov
      GROUP BY mov.id_producto
      ORDER BY ganancia DESC
      LIMIT ${limit}
    `;

    const [rows] = await dbPromise.query(sql);
    return res.json(rows);
  } catch (error) {
    console.error('❌ Error productos rentables:', error);
    return res.status(500).json({
      success: false,
      message: 'Error calculando productos rentables',
      error: error.sqlMessage || error.message,
    });
  }
});

// ===============================
// PRODUCTOS MÁS VENDIDOS POR UNIDADES
// GET /reportes/productos-mas-vendidos?limit=10&alcance=vendido
// ===============================
router.get('/productos-mas-vendidos', async (req, res) => {
  try {
    const limit = getLimit(req, 10, 30);
    const alcance = normalizarAlcance(req.query.alcance);

    const sql = `
      SELECT
        mov.id_producto,
        MAX(mov.producto) AS producto,
        SUM(mov.cantidad) AS unidades,
        SUM(mov.precio_total) AS ventas,
        SUM(mov.ganancia) AS ganancia,
        COALESCE(SUM(mov.ganancia) / NULLIF(SUM(mov.precio_total), 0) * 100, 0) AS margen
      FROM (
        ${buildMovimientosSQL(alcance)}
      ) mov
      GROUP BY mov.id_producto
      ORDER BY unidades DESC
      LIMIT ${limit}
    `;

    const [rows] = await dbPromise.query(sql);
    return res.json(rows);
  } catch (error) {
    console.error('❌ Error productos más vendidos:', error);
    return res.status(500).json({
      success: false,
      message: 'Error calculando productos más vendidos',
      error: error.sqlMessage || error.message,
    });
  }
});

// ===============================
// VENTAS DEL MES POR DÍA
// GET /reportes/ventas-mes?mes=2026-08&periodo=calendario&alcance=vendido
// ===============================
router.get('/ventas-mes', async (req, res) => {
  try {
    const alcance = normalizarAlcance(req.query.alcance);
    const rango = obtenerRangoMes(req.query.mes, req.query.periodo);

    const diasSQL = `
      SELECT
        DATE_FORMAT(fecha_analisis, '%Y-%m-%d') AS fecha,
        SUM(precio_total) AS ventas,
        SUM(compra_total) AS costo,
        SUM(ganancia) AS ganancia,
        SUM(cantidad) AS unidades,
        COUNT(DISTINCT CONCAT(tipo_venta, '-', id_movimiento)) AS documentos,
        COALESCE(SUM(ganancia) / NULLIF(SUM(precio_total), 0) * 100, 0) AS margen
      FROM (
        ${buildMovimientosSQL(alcance)}
      ) mov
      WHERE fecha_analisis >= ?
        AND fecha_analisis < ?
      GROUP BY DATE(fecha_analisis)
      ORDER BY fecha ASC
    `;

    const [resumenSeleccionado, resumenVendido, resumenCobrado, resumenPendiente, diasResult] =
      await Promise.all([
        consultarResumenRango(alcance, rango.inicio, rango.finExclusivo),
        consultarResumenRango('vendido', rango.inicio, rango.finExclusivo),
        consultarResumenRango('cobrado', rango.inicio, rango.finExclusivo),
        consultarResumenRango('pendiente', rango.inicio, rango.finExclusivo),
        dbPromise.query(diasSQL, [rango.inicio, rango.finExclusivo]),
      ]);

    const dias = completarDias(rango.inicio, rango.finExclusivo, diasResult[0]);

    return res.json({
      filtros: {
        mes: rango.mes,
        periodo: rango.periodo,
        alcance,
        alcance_label: labelAlcance(alcance),
      },
      rango: {
        inicio: rango.inicio,
        fin: rango.fin,
        fin_exclusivo: rango.finExclusivo,
      },
      resumen: resumenSeleccionado,
      comparativo: {
        vendido: resumenVendido,
        cobrado: resumenCobrado,
        pendiente: resumenPendiente,
      },
      dias,
    });
  } catch (error) {
    const status = /formato|válido/i.test(error.message) ? 400 : 500;
    console.error('❌ Error ventas del mes:', error);
    return res.status(status).json({
      success: false,
      message: error.message || 'Error consultando ventas del mes',
      error: error.sqlMessage || undefined,
    });
  }
});

// ===============================
// DETALLE DE VENTAS DE UN DÍA
// GET /reportes/ventas-dia?fecha=2026-08-12&alcance=vendido&page=1&limit=25
// ===============================
router.get('/ventas-dia', async (req, res) => {
  try {
    const fecha = validarFecha(req.query.fecha);
    const alcance = normalizarAlcance(req.query.alcance);
    const page = getPage(req);
    const limit = getLimit(req, 25, 100);
    const offset = (page - 1) * limit;
    const tipo = String(req.query.tipo || '').trim().toUpperCase();
    const tiposPermitidos = ['VENTA_RAPIDA', 'VENTA_FACTURADA', 'FIANZA'];
    const busqueda = String(req.query.q || '').trim();

    const condiciones = ['mov.fecha_analisis = ?'];
    const params = [fecha];

    if (tiposPermitidos.includes(tipo)) {
      condiciones.push('mov.tipo_venta = ?');
      params.push(tipo);
    }

    if (busqueda) {
      condiciones.push(`
        (
          mov.producto LIKE ?
          OR mov.cliente LIKE ?
          OR mov.documento LIKE ?
          OR CAST(mov.id_lote AS CHAR) LIKE ?
        )
      `);
      const like = `%${busqueda}%`;
      params.push(like, like, like, like);
    }

    const whereSQL = condiciones.join('\nAND ');
    const baseSQL = buildMovimientosSQL(alcance);

    const totalSQL = `
      SELECT COUNT(*) AS total
      FROM (
        ${baseSQL}
      ) mov
      WHERE ${whereSQL}
    `;

    const detalleSQL = `
      SELECT
        mov.tipo_venta,
        mov.tipo_label,
        mov.id_movimiento,
        mov.id_linea,
        mov.documento,
        mov.id_producto,
        mov.producto,
        mov.id_lote,
        mov.id_cliente,
        mov.cliente,
        mov.cantidad,
        mov.precio_venta,
        mov.precio_compra,
        mov.precio_total,
        mov.compra_total,
        mov.ganancia,
        COALESCE(mov.ganancia / NULLIF(mov.precio_total, 0) * 100, 0) AS margen,
        mov.fecha_venta,
        mov.fecha_pago,
        mov.fecha_analisis,
        mov.estado_pago
      FROM (
        ${baseSQL}
      ) mov
      WHERE ${whereSQL}
      ORDER BY mov.id_movimiento DESC, mov.id_linea ASC
      LIMIT ${limit} OFFSET ${offset}
    `;

    const resumenSQL = `
      ${resumenSelectSQL()}
      FROM (
        ${baseSQL}
      ) mov
      WHERE mov.fecha_analisis = ?
    `;

    const [totalResult, detalleResult, resumenResult] = await Promise.all([
      dbPromise.query(totalSQL, params),
      dbPromise.query(detalleSQL, params),
      dbPromise.query(resumenSQL, [fecha]),
    ]);

    const total = Number(totalResult[0][0]?.total || 0);

    return res.json({
      filtros: {
        fecha,
        alcance,
        alcance_label: labelAlcance(alcance),
        tipo: tiposPermitidos.includes(tipo) ? tipo : '',
        q: busqueda,
      },
      resumen: resumenResult[0][0] || {},
      pagination: {
        page,
        limit,
        total,
        total_pages: Math.max(Math.ceil(total / limit), 1),
      },
      items: detalleResult[0],
    });
  } catch (error) {
    const status = /formato/i.test(error.message) ? 400 : 500;
    console.error('❌ Error detalle ventas del día:', error);
    return res.status(status).json({
      success: false,
      message: error.message || 'Error consultando detalle del día',
      error: error.sqlMessage || undefined,
    });
  }
});

module.exports = router;