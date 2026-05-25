const express = require('express');
const router = express.Router();
const db = require('../config/db');

// ===============================
// Helpers
// ===============================
function getLimit(req, defaultLimit = 10, maxLimit = 50) {
  const raw = Number(req.query.limit || defaultLimit);
  if (Number.isNaN(raw)) return defaultLimit;
  return Math.min(Math.max(raw, 1), maxLimit);
}

function buildPeriodoExpr(fechaCampo) {
  return `
    DATE_FORMAT(
      CASE 
        WHEN DAY(${fechaCampo}) >= 21 
          THEN DATE_FORMAT(${fechaCampo}, '%Y-%m-01')
        ELSE DATE_FORMAT(DATE_SUB(${fechaCampo}, INTERVAL 1 MONTH), '%Y-%m-01')
      END,
    '%Y-%m-01')
  `;
}

// ===============================
// BASE DE MOVIMIENTOS DE VENTA
// Incluye:
// - ventas: venta rápida
// - facturas_c: venta facturada
// - facturas_f: fianza / crédito pendiente
// ===============================
const movimientosVentasSQL = `
  SELECT
    'VENTA_RAPIDA' AS tipo_venta,
    vt.id_venta AS id_movimiento,
    vt.id_producto,
    vt.id_lote,
    vt.cantidad_venta AS cantidad,
    vt.precio_venta,
    vt.fecha_venta AS fecha_movimiento,
    ${buildPeriodoExpr('vt.fecha_venta')} AS mes_base,
    (vt.precio_venta * vt.cantidad_venta) AS precio_total,
    (L.precio_compra * vt.cantidad_venta) AS compra_total,
    ((vt.precio_venta * vt.cantidad_venta) - (L.precio_compra * vt.cantidad_venta)) AS ganancia
  FROM ventas vt
  INNER JOIN lotes L ON vt.id_lote = L.id_lote
  WHERE vt.fecha_venta IS NOT NULL

  UNION ALL

  SELECT
    'VENTA_FACTURADA' AS tipo_venta,
    fc.id_factura AS id_movimiento,
    fc.id_producto,
    fc.id_lote,
    fc.cantidad,
    fc.precio_venta,
    fc.fecha_cancelacion AS fecha_movimiento,
    ${buildPeriodoExpr('fc.fecha_cancelacion')} AS mes_base,
    (fc.precio_venta * fc.cantidad) AS precio_total,
    (L.precio_compra * fc.cantidad) AS compra_total,
    ((fc.precio_venta * fc.cantidad) - (L.precio_compra * fc.cantidad)) AS ganancia
  FROM facturas_c fc
  INNER JOIN lotes L ON fc.id_lote = L.id_lote
  WHERE fc.fecha_cancelacion IS NOT NULL

  UNION ALL

  SELECT
    'FIANZA' AS tipo_venta,
    ff.id_factura AS id_movimiento,
    ff.id_producto,
    ff.id_lote,
    ff.cantidad,
    ff.precio_venta,
    ff.fecha_venta AS fecha_movimiento,
    ${buildPeriodoExpr('ff.fecha_venta')} AS mes_base,
    (ff.precio_venta * ff.cantidad) AS precio_total,
    (L.precio_compra * ff.cantidad) AS compra_total,
    ((ff.precio_venta * ff.cantidad) - (L.precio_compra * ff.cantidad)) AS ganancia
  FROM facturas_f ff
  INNER JOIN lotes L ON ff.id_lote = L.id_lote
  WHERE ff.fecha_venta IS NOT NULL
`;

// ===============================
// PROMEDIO MENSUAL
// Conserva compatibilidad con tu frontend viejo
// GET /reportes/promedio-mensual
// ===============================
router.get('/promedio-mensual', (req, res) => {
  const incluirFianzas = String(req.query.incluir_fianzas || '1') === '1';

  const sql = `
    SELECT 
      mes_base,
      CONCAT(
        '21 ',
        DATE_FORMAT(mes_base, '%b %Y'),
        ' - 20 ',
        DATE_FORMAT(DATE_ADD(mes_base, INTERVAL 1 MONTH), '%b %Y')
      ) AS rango,
      SUM(precio_total) AS precio_total,
      SUM(compra_total) AS compra_total,
      SUM(ganancia) AS ganancia
    FROM (
      ${movimientosVentasSQL}
    ) AS total
    ${incluirFianzas ? '' : "WHERE tipo_venta <> 'FIANZA'"}
    GROUP BY mes_base
    ORDER BY mes_base ASC
  `;

  db.query(sql, (err, result) => {
    if (err) {
      console.error("❌ Error promedio mensual:", err);
      return res.status(500).json({
        success: false,
        message: "Error en la consulta de promedio mensual",
        error: err.sqlMessage || err.message
      });
    }

    return res.json(result);
  });
});

// ===============================
// RESUMEN EJECUTIVO
// GET /reportes/resumen-avanzado
// ===============================
router.get('/resumen-avanzado', (req, res) => {
  const sql = `
    SELECT
      COALESCE(SUM(precio_total), 0) AS ventas_total,
      COALESCE(SUM(compra_total), 0) AS costo_total,
      COALESCE(SUM(ganancia), 0) AS ganancia_total,
      COALESCE(SUM(cantidad), 0) AS unidades_total,
      COUNT(DISTINCT CONCAT(tipo_venta, '-', id_movimiento)) AS documentos_total,
      COUNT(DISTINCT id_producto) AS productos_vendidos,
      COALESCE(SUM(ganancia) / NULLIF(SUM(precio_total), 0) * 100, 0) AS margen_total,
      COALESCE(SUM(precio_total) / NULLIF(COUNT(DISTINCT CONCAT(tipo_venta, '-', id_movimiento)), 0), 0) AS ticket_promedio
    FROM (
      ${movimientosVentasSQL}
    ) AS mov
  `;

  db.query(sql, (err, rows) => {
    if (err) {
      console.error("❌ Error resumen avanzado:", err);
      return res.status(500).json({
        success: false,
        message: "Error calculando resumen avanzado",
        error: err.sqlMessage || err.message
      });
    }

    return res.json(rows[0] || {});
  });
});

// ===============================
// EVOLUCIÓN POR PERIODO 21-20
// GET /reportes/evolucion
// ===============================
router.get('/evolucion', (req, res) => {
  const sql = `
    SELECT
      mes_base,
      CONCAT(
        '21 ',
        DATE_FORMAT(mes_base, '%b %Y'),
        ' - 20 ',
        DATE_FORMAT(DATE_ADD(mes_base, INTERVAL 1 MONTH), '%b %Y')
      ) AS periodo,
      SUM(precio_total) AS ventas,
      SUM(compra_total) AS costo,
      SUM(ganancia) AS ganancia,
      SUM(cantidad) AS unidades,
      COUNT(DISTINCT CONCAT(tipo_venta, '-', id_movimiento)) AS documentos,
      COALESCE(SUM(ganancia) / NULLIF(SUM(precio_total), 0) * 100, 0) AS margen,
      COALESCE(SUM(precio_total) / NULLIF(COUNT(DISTINCT CONCAT(tipo_venta, '-', id_movimiento)), 0), 0) AS ticket_promedio
    FROM (
      ${movimientosVentasSQL}
    ) AS mov
    GROUP BY mes_base
    ORDER BY mes_base ASC
  `;

  db.query(sql, (err, rows) => {
    if (err) {
      console.error("❌ Error evolución reportes:", err);
      return res.status(500).json({
        success: false,
        message: "Error calculando evolución",
        error: err.sqlMessage || err.message
      });
    }

    return res.json(rows);
  });
});

// ===============================
// VENTAS POR TIPO
// GET /reportes/ventas-tipo
// ===============================
router.get('/ventas-tipo', (req, res) => {
  const sql = `
    SELECT
      tipo_venta,
      CASE 
        WHEN tipo_venta = 'VENTA_RAPIDA' THEN 'Venta rápida'
        WHEN tipo_venta = 'VENTA_FACTURADA' THEN 'Venta facturada'
        WHEN tipo_venta = 'FIANZA' THEN 'Fianza / crédito'
        ELSE tipo_venta
      END AS tipo_label,
      SUM(precio_total) AS ventas,
      SUM(compra_total) AS costo,
      SUM(ganancia) AS ganancia,
      SUM(cantidad) AS unidades,
      COUNT(DISTINCT CONCAT(tipo_venta, '-', id_movimiento)) AS documentos,
      COALESCE(SUM(ganancia) / NULLIF(SUM(precio_total), 0) * 100, 0) AS margen
    FROM (
      ${movimientosVentasSQL}
    ) AS mov
    GROUP BY tipo_venta
    ORDER BY ventas DESC
  `;

  db.query(sql, (err, rows) => {
    if (err) {
      console.error("❌ Error ventas por tipo:", err);
      return res.status(500).json({
        success: false,
        message: "Error calculando ventas por tipo",
        error: err.sqlMessage || err.message
      });
    }

    return res.json(rows);
  });
});

// ===============================
// PRODUCTOS MÁS RENTABLES
// GET /reportes/productos-rentables?limit=10
// ===============================
router.get('/productos-rentables', (req, res) => {
  const limit = getLimit(req, 10, 30);

  const sql = `
    SELECT
      mov.id_producto,
      COALESCE(inv.nombre, CONCAT('Producto ', mov.id_producto)) AS producto,
      SUM(mov.cantidad) AS unidades,
      SUM(mov.precio_total) AS ventas,
      SUM(mov.compra_total) AS costo,
      SUM(mov.ganancia) AS ganancia,
      COALESCE(SUM(mov.ganancia) / NULLIF(SUM(mov.precio_total), 0) * 100, 0) AS margen,
      COUNT(DISTINCT CONCAT(mov.tipo_venta, '-', mov.id_movimiento)) AS documentos
    FROM (
      ${movimientosVentasSQL}
    ) AS mov
    LEFT JOIN inventario inv ON inv.id_producto = mov.id_producto
    GROUP BY mov.id_producto, inv.nombre
    ORDER BY ganancia DESC
    LIMIT ?
  `;

  db.query(sql, [limit], (err, rows) => {
    if (err) {
      console.error("❌ Error productos rentables:", err);
      return res.status(500).json({
        success: false,
        message: "Error calculando productos rentables",
        error: err.sqlMessage || err.message
      });
    }

    return res.json(rows);
  });
});

// ===============================
// PRODUCTOS MÁS VENDIDOS POR UNIDADES
// GET /reportes/productos-mas-vendidos?limit=10
// ===============================
router.get('/productos-mas-vendidos', (req, res) => {
  const limit = getLimit(req, 10, 30);

  const sql = `
    SELECT
      mov.id_producto,
      COALESCE(inv.nombre, CONCAT('Producto ', mov.id_producto)) AS producto,
      SUM(mov.cantidad) AS unidades,
      SUM(mov.precio_total) AS ventas,
      SUM(mov.ganancia) AS ganancia,
      COALESCE(SUM(mov.ganancia) / NULLIF(SUM(mov.precio_total), 0) * 100, 0) AS margen
    FROM (
      ${movimientosVentasSQL}
    ) AS mov
    LEFT JOIN inventario inv ON inv.id_producto = mov.id_producto
    GROUP BY mov.id_producto, inv.nombre
    ORDER BY unidades DESC
    LIMIT ?
  `;

  db.query(sql, [limit], (err, rows) => {
    if (err) {
      console.error("❌ Error productos más vendidos:", err);
      return res.status(500).json({
        success: false,
        message: "Error calculando productos más vendidos",
        error: err.sqlMessage || err.message
      });
    }

    return res.json(rows);
  });
});

module.exports = router;