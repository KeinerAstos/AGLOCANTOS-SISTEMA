const express = require('express');
const router = express.Router();
const db = require('../config/db');

const pool = db.promise();

function positiveInt(value, fallback = null) {
  const number = Number(value);
  if (!Number.isInteger(number) || number <= 0) return fallback;
  return number;
}

function decimal(value, fallback = null) {
  const number = Number(value);
  return Number.isFinite(number) ? number : fallback;
}

function clean(value, max = 500) {
  return String(value || '').trim().slice(0, max);
}

function validDate(value) {
  return /^\d{4}-\d{2}-\d{2}$/.test(String(value || ''));
}

function requireAdmin(req, res, next) {
  const role = String(req.user?.rol || '').toLowerCase();
  if (!['admin', 'administrador'].includes(role)) {
    return res.status(403).json({
      success: false,
      message: 'Solo un administrador puede gestionar inversiones.',
    });
  }
  next();
}

router.use(requireAdmin);

async function ensureSchema() {
  const [rows] = await pool.query(
    `SELECT COUNT(*) AS total
     FROM information_schema.tables
     WHERE table_schema = DATABASE()
       AND table_name IN (
         'propietarios_inventario',
         'inversiones',
         'operaciones_inversion',
         'liquidaciones_inversion'
       )`
  );

  if (Number(rows[0]?.total || 0) < 4) {
    const error = new Error(
      'El modulo de inversiones no esta instalado. Ejecuta la migracion.'
    );
    error.statusCode = 409;
    throw error;
  }
}

async function getInvestment(connection, idInvestment, lock = false) {
  const [rows] = await connection.query(
    `SELECT
       inv.*,
       p.nombre AS propietario_nombre,
       p.codigo AS propietario_codigo,
       i.nombre AS producto_nombre
     FROM inversiones inv
     INNER JOIN propietarios_inventario p
       ON p.id_propietario = inv.id_propietario
     INNER JOIN inventario i
       ON i.id_producto = inv.id_producto
     WHERE inv.id_inversion = ?
     LIMIT 1${lock ? ' FOR UPDATE' : ''}`,
    [idInvestment]
  );

  if (rows.length === 0) {
    const error = new Error('La inversion no existe.');
    error.statusCode = 404;
    throw error;
  }

  return rows[0];
}

function investmentCode(id) {
  const now = new Date();
  return `INV-${now.getFullYear()}-${String(id).padStart(5, '0')}`;
}

function settlementCode(id) {
  const now = new Date();
  const month = String(now.getMonth() + 1).padStart(2, '0');
  return `LIQ-${now.getFullYear()}${month}-${String(id).padStart(5, '0')}`;
}

router.get('/catalogos', async (req, res) => {
  try {
    await ensureSchema();

    const [owners, products, warehouses, investments] = await Promise.all([
      pool.query(
        `SELECT id_propietario, codigo, nombre, documento, email, telefono
         FROM propietarios_inventario
         WHERE tipo = 'INVERSIONISTA'
           AND activo = 1
         ORDER BY nombre`
      ),
      pool.query(
        `SELECT id_producto, nombre
         FROM inventario
         ORDER BY nombre`
      ),
      pool.query(
        `SELECT id_bodega, codigo, nombre, es_principal
         FROM bodegas
         WHERE activa = 1
         ORDER BY es_principal DESC, nombre`
      ),
      pool.query(
        `SELECT
           inv.id_inversion,
           inv.codigo,
           inv.fecha_inicio,
           inv.estado,
           inv.tipo_acuerdo,
           inv.valor_acuerdo,
           inv.periodicidad_liquidacion,
           inv.reconocer_utilidad,
           inv.id_propietario,
           inv.id_producto,
           p.nombre AS propietario_nombre,
           i.nombre AS producto_nombre
         FROM inversiones inv
         INNER JOIN propietarios_inventario p
           ON p.id_propietario = inv.id_propietario
         INNER JOIN inventario i
           ON i.id_producto = inv.id_producto
         ORDER BY inv.id_inversion DESC`
      ),
    ]);

    return res.json({
      success: true,
      inversionistas: owners[0],
      productos: products[0],
      bodegas: warehouses[0],
      inversiones: investments[0].map((item) => ({
        ...item,
        id_inversion: Number(item.id_inversion),
        id_propietario: Number(item.id_propietario),
        id_producto: Number(item.id_producto),
        valor_acuerdo: Number(item.valor_acuerdo || 0),
      })),
    });
  } catch (error) {
    console.error('Error cargando catalogos de inversiones:', error);
    return res.status(error.statusCode || 500).json({
      success: false,
      message: error.message || 'Error cargando catalogos',
    });
  }
});

router.post('/inversionistas', async (req, res) => {
  const name = clean(req.body.nombre, 140);
  const document = clean(req.body.documento, 50) || null;
  const email = clean(req.body.email, 160) || null;
  const phone = clean(req.body.telefono, 50) || null;
  let code = clean(req.body.codigo, 40).toUpperCase();

  if (!name) {
    return res.status(400).json({
      success: false,
      message: 'El nombre del inversionista es obligatorio.',
    });
  }

  try {
    await ensureSchema();

    if (!code) {
      code = `INVERSOR-${Date.now().toString().slice(-8)}`;
    }

    const [result] = await pool.query(
      `INSERT INTO propietarios_inventario
        (tipo, codigo, nombre, documento, email, telefono, activo)
       VALUES ('INVERSIONISTA', ?, ?, ?, ?, ?, 1)`,
      [code, name, document, email, phone]
    );

    return res.status(201).json({
      success: true,
      id_propietario: Number(result.insertId),
      codigo: code,
      message: 'Inversionista creado correctamente.',
    });
  } catch (error) {
    console.error('Error creando inversionista:', error);
    return res.status(error.code === 'ER_DUP_ENTRY' ? 409 : 500).json({
      success: false,
      message:
        error.code === 'ER_DUP_ENTRY'
          ? 'El codigo del inversionista ya existe.'
          : error.message || 'Error creando inversionista',
    });
  }
});

router.post('/', async (req, res) => {
  const idOwner = positiveInt(req.body.id_propietario);
  const idProduct = positiveInt(req.body.id_producto);
  const startDate = clean(req.body.fecha_inicio, 10);
  const agreementType = clean(req.body.tipo_acuerdo, 40);
  const agreementValue = decimal(req.body.valor_acuerdo, 0);
  const periodicity = clean(req.body.periodicidad_liquidacion, 20) || 'MENSUAL';
  const description = clean(req.body.descripcion, 500) || null;
  const initialContribution = decimal(req.body.aporte_inicial, 0);
  const contributionReference = clean(req.body.referencia_aporte, 100) || null;
  const allowedAgreement = [
    'PORCENTAJE_UTILIDAD',
    'PORCENTAJE_VENTA',
    'VALOR_FIJO_UNIDAD',
    'SIN_COMISION',
  ];
  const allowedPeriodicity = ['SEMANAL', 'QUINCENAL', 'MENSUAL', 'MANUAL'];

  if (
    !idOwner ||
    !idProduct ||
    !validDate(startDate) ||
    !allowedAgreement.includes(agreementType) ||
    !allowedPeriodicity.includes(periodicity) ||
    agreementValue < 0 ||
    initialContribution < 0
  ) {
    return res.status(400).json({
      success: false,
      message: 'Los datos de la inversion no son validos.',
    });
  }

  let connection;

  try {
    await ensureSchema();
    connection = await pool.getConnection();
    await connection.beginTransaction();

    const [ownerRows] = await connection.query(
      `SELECT id_propietario
       FROM propietarios_inventario
       WHERE id_propietario = ?
         AND tipo = 'INVERSIONISTA'
         AND activo = 1
       LIMIT 1`,
      [idOwner]
    );

    const [productRows] = await connection.query(
      `SELECT id_producto
       FROM inventario
       WHERE id_producto = ?
       LIMIT 1`,
      [idProduct]
    );

    if (ownerRows.length === 0 || productRows.length === 0) {
      const error = new Error('El inversionista o producto no es valido.');
      error.statusCode = 400;
      throw error;
    }

    const [insertResult] = await connection.query(
      `INSERT INTO inversiones
        (
          codigo,
          id_propietario,
          id_producto,
          fecha_inicio,
          estado,
          tipo_acuerdo,
          valor_acuerdo,
          periodicidad_liquidacion,
          reconocer_utilidad,
          descripcion,
          id_usuario_crea
        )
       VALUES ('TEMP', ?, ?, ?, 'ACTIVA', ?, ?, ?, 'COBRO', ?, ?)`,
      [
        idOwner,
        idProduct,
        startDate,
        agreementType,
        agreementValue,
        periodicity,
        description,
        req.user?.id_usuario || null,
      ]
    );

    const idInvestment = Number(insertResult.insertId);
    const code = investmentCode(idInvestment);

    await connection.query(
      `UPDATE inversiones SET codigo = ? WHERE id_inversion = ?`,
      [code, idInvestment]
    );

    if (initialContribution > 0) {
      await connection.query(
        `INSERT INTO aportes_inversion
          (
            id_inversion,
            fecha_aporte,
            valor_aporte,
            referencia,
            observacion,
            id_usuario
          )
         VALUES (?, ?, ?, ?, 'Aporte inicial', ?)`,
        [
          idInvestment,
          startDate,
          initialContribution,
          contributionReference,
          req.user?.id_usuario || null,
        ]
      );
    }

    await connection.commit();

    return res.status(201).json({
      success: true,
      id_inversion: idInvestment,
      codigo: code,
      message: 'Inversion creada correctamente.',
    });
  } catch (error) {
    if (connection) await connection.rollback().catch(() => {});
    console.error('Error creando inversion:', error);
    return res.status(error.statusCode || 500).json({
      success: false,
      message: error.message || 'Error creando inversion',
    });
  } finally {
    connection?.release();
  }
});

router.get('/resumen', async (req, res) => {
  const idInvestment = positiveInt(req.query.id_inversion);

  if (!idInvestment) {
    return res.status(400).json({
      success: false,
      message: 'Selecciona una inversion.',
    });
  }

  try {
    await ensureSchema();
    const investment = await getInvestment(pool, idInvestment);

    const [contributions, purchases, stock, transit, sales, settlements] =
      await Promise.all([
        pool.query(
          `SELECT COALESCE(SUM(valor_aporte), 0) AS total
           FROM aportes_inversion
           WHERE id_inversion = ?`,
          [idInvestment]
        ),
        pool.query(
          `SELECT
             COALESCE(SUM(costo_total), 0) AS costo_total,
             COALESCE(SUM(cantidad), 0) AS unidades_compradas,
             COUNT(*) AS compras
           FROM compras_inversion
           WHERE id_inversion = ?`,
          [idInvestment]
        ),
        pool.query(
          `SELECT
             COALESCE(SUM(eb.cantidad_actual), 0) AS unidades_disponibles,
             COALESCE(SUM(eb.cantidad_actual * l.precio_compra), 0)
               AS valor_inventario,
             COUNT(DISTINCT CASE WHEN eb.cantidad_actual <> 0 THEN l.id_lote END)
               AS lotes_con_saldo
           FROM lotes l
           LEFT JOIN existencias_bodega eb ON eb.id_lote = l.id_lote
           WHERE l.id_inversion = ?`,
          [idInvestment]
        ),
        pool.query(
          `SELECT COALESCE(SUM(d.cantidad), 0) AS unidades_transito
           FROM traslado_bodega_detalle d
           INNER JOIN traslados_bodega t
             ON t.id_traslado = d.id_traslado
            AND t.estado = 'ENVIADO'
           INNER JOIN lotes l ON l.id_lote = d.id_lote
           WHERE l.id_inversion = ?`,
          [idInvestment]
        ),
        pool.query(
          `SELECT
             COALESCE(SUM(CASE WHEN estado_financiero <> 'ANULADO' THEN cantidad ELSE 0 END), 0)
               AS unidades_vendidas,
             COALESCE(SUM(CASE WHEN estado_financiero <> 'ANULADO' THEN venta_total ELSE 0 END), 0)
               AS ventas_realizadas,
             COALESCE(SUM(CASE WHEN estado_financiero = 'COBRADO' THEN venta_total ELSE 0 END), 0)
               AS ventas_cobradas,
             COALESCE(SUM(CASE WHEN estado_financiero = 'PENDIENTE_COBRO' THEN venta_total ELSE 0 END), 0)
               AS cartera_pendiente,
             COALESCE(SUM(CASE WHEN estado_financiero = 'COBRADO' THEN utilidad_bruta ELSE 0 END), 0)
               AS utilidad_bruta_cobrada,
             COALESCE(SUM(CASE WHEN estado_financiero = 'COBRADO' THEN participacion_empresa ELSE 0 END), 0)
               AS participacion_empresa,
             COALESCE(SUM(CASE WHEN estado_financiero = 'COBRADO' THEN utilidad_inversionista ELSE 0 END), 0)
               AS utilidad_inversionista,
             COALESCE(SUM(CASE WHEN estado_financiero = 'COBRADO' THEN valor_inversionista ELSE 0 END), 0)
               AS valor_inversionista_cobrado
           FROM operaciones_inversion
           WHERE id_inversion = ?`,
          [idInvestment]
        ),
        pool.query(
          `SELECT
             COALESCE(SUM(CASE WHEN estado = 'PAGADA' THEN valor_inversionista ELSE 0 END), 0)
               AS pagado_inversionista,
             COALESCE(SUM(CASE WHEN estado IN ('PENDIENTE','APROBADA') THEN valor_inversionista ELSE 0 END), 0)
               AS en_liquidacion
           FROM liquidaciones_inversion
           WHERE id_inversion = ?`,
          [idInvestment]
        ),
      ]);

    const contribution = Number(contributions[0][0]?.total || 0);
    const purchaseCost = Number(purchases[0][0]?.costo_total || 0);
    const collectedValue = Number(sales[0][0]?.valor_inversionista_cobrado || 0);
    const paid = Number(settlements[0][0]?.pagado_inversionista || 0);
    const inSettlement = Number(settlements[0][0]?.en_liquidacion || 0);

    return res.json({
      success: true,
      inversion: {
        ...investment,
        id_inversion: Number(investment.id_inversion),
        id_propietario: Number(investment.id_propietario),
        id_producto: Number(investment.id_producto),
        valor_acuerdo: Number(investment.valor_acuerdo || 0),
      },
      kpis: {
        capital_aportado: contribution,
        capital_utilizado: purchaseCost,
        capital_disponible: contribution - purchaseCost,
        compras: Number(purchases[0][0]?.compras || 0),
        unidades_compradas: Number(purchases[0][0]?.unidades_compradas || 0),
        unidades_disponibles: Number(stock[0][0]?.unidades_disponibles || 0),
        unidades_transito: Number(transit[0][0]?.unidades_transito || 0),
        lotes_con_saldo: Number(stock[0][0]?.lotes_con_saldo || 0),
        valor_inventario: Number(stock[0][0]?.valor_inventario || 0),
        unidades_vendidas: Number(sales[0][0]?.unidades_vendidas || 0),
        ventas_realizadas: Number(sales[0][0]?.ventas_realizadas || 0),
        ventas_cobradas: Number(sales[0][0]?.ventas_cobradas || 0),
        cartera_pendiente: Number(sales[0][0]?.cartera_pendiente || 0),
        utilidad_bruta_cobrada: Number(
          sales[0][0]?.utilidad_bruta_cobrada || 0
        ),
        participacion_empresa: Number(
          sales[0][0]?.participacion_empresa || 0
        ),
        utilidad_inversionista: Number(
          sales[0][0]?.utilidad_inversionista || 0
        ),
        valor_cobrado_inversionista: collectedValue,
        valor_pagado_inversionista: paid,
        valor_en_liquidacion: inSettlement,
        valor_por_liquidar: collectedValue - paid - inSettlement,
      },
    });
  } catch (error) {
    console.error('Error cargando resumen de inversion:', error);
    return res.status(error.statusCode || 500).json({
      success: false,
      message: error.message || 'Error cargando el resumen',
    });
  }
});

router.get('/lotes', async (req, res) => {
  const idInvestment = positiveInt(req.query.id_inversion);

  if (!idInvestment) {
    return res.status(400).json({
      success: false,
      message: 'Selecciona una inversion.',
    });
  }

  try {
    await ensureSchema();

    const [rows] = await pool.query(
      `SELECT
         l.id_lote,
         l.codigo_lote_inversion,
         l.fecha_ingreso,
         l.precio_compra,
         l.cantidad_inicial,
         l.cantidad_actual AS stock_consolidado,
         b.id_bodega,
         b.nombre AS bodega,
         COALESCE(eb.cantidad_actual, 0) AS stock_bodega,
         eb.ubicacion,
         inv.codigo AS inversion_codigo,
         p.nombre AS propietario_nombre,
         i.nombre AS producto_nombre,
         COALESCE(tr.cantidad_transito, 0) AS cantidad_transito
       FROM lotes l
       INNER JOIN inversiones inv ON inv.id_inversion = l.id_inversion
       INNER JOIN propietarios_inventario p
         ON p.id_propietario = l.id_propietario_inventario
       INNER JOIN inventario i ON i.id_producto = l.id_producto
       CROSS JOIN bodegas b
       LEFT JOIN existencias_bodega eb
         ON eb.id_lote = l.id_lote
        AND eb.id_bodega = b.id_bodega
       LEFT JOIN (
         SELECT
           d.id_lote,
           t.id_bodega_destino,
           SUM(d.cantidad) AS cantidad_transito
         FROM traslado_bodega_detalle d
         INNER JOIN traslados_bodega t
           ON t.id_traslado = d.id_traslado
          AND t.estado = 'ENVIADO'
         GROUP BY d.id_lote, t.id_bodega_destino
       ) tr
         ON tr.id_lote = l.id_lote
        AND tr.id_bodega_destino = b.id_bodega
       WHERE l.id_inversion = ?
         AND b.activa = 1
       ORDER BY l.id_lote DESC, b.es_principal DESC, b.nombre`,
      [idInvestment]
    );

    return res.json({
      success: true,
      items: rows.map((item) => ({
        ...item,
        id_lote: Number(item.id_lote),
        id_bodega: Number(item.id_bodega),
        precio_compra: Number(item.precio_compra || 0),
        cantidad_inicial: Number(item.cantidad_inicial || 0),
        stock_consolidado: Number(item.stock_consolidado || 0),
        stock_bodega: Number(item.stock_bodega || 0),
        cantidad_transito: Number(item.cantidad_transito || 0),
      })),
    });
  } catch (error) {
    console.error('Error cargando lotes de inversion:', error);
    return res.status(error.statusCode || 500).json({
      success: false,
      message: error.message || 'Error cargando inventario de la inversion',
    });
  }
});

router.get('/operaciones', async (req, res) => {
  const idInvestment = positiveInt(req.query.id_inversion);
  const status = clean(req.query.estado, 30);
  const page = Math.max(positiveInt(req.query.page, 1), 1);
  const limit = Math.min(Math.max(positiveInt(req.query.limit, 20), 1), 100);
  const offset = (page - 1) * limit;

  if (!idInvestment) {
    return res.status(400).json({
      success: false,
      message: 'Selecciona una inversion.',
    });
  }

  try {
    await ensureSchema();

    const where = ['oi.id_inversion = ?'];
    const params = [idInvestment];

    if (['PENDIENTE_COBRO', 'COBRADO', 'ANULADO'].includes(status)) {
      where.push('oi.estado_financiero = ?');
      params.push(status);
    }

    const [countRows] = await pool.query(
      `SELECT COUNT(*) AS total
       FROM operaciones_inversion oi
       WHERE ${where.join(' AND ')}`,
      params
    );

    const [rows] = await pool.query(
      `SELECT
         oi.*,
         i.nombre AS producto_nombre,
         b.nombre AS bodega,
         c.nombre AS cliente,
         CASE WHEN lid.id_detalle IS NULL THEN 0 ELSE 1 END AS incluida_liquidacion,
         li.codigo AS liquidacion_codigo,
         li.estado AS liquidacion_estado
       FROM operaciones_inversion oi
       INNER JOIN inventario i ON i.id_producto = oi.id_producto
       INNER JOIN bodegas b ON b.id_bodega = oi.id_bodega
       LEFT JOIN clientes c ON c.id_cliente = oi.id_cliente
       LEFT JOIN liquidacion_inversion_detalle lid
         ON lid.id_operacion = oi.id_operacion
       LEFT JOIN liquidaciones_inversion li
         ON li.id_liquidacion = lid.id_liquidacion
       WHERE ${where.join(' AND ')}
       ORDER BY oi.fecha_venta DESC, oi.id_operacion DESC
       LIMIT ? OFFSET ?`,
      [...params, limit, offset]
    );

    const total = Number(countRows[0]?.total || 0);

    return res.json({
      success: true,
      page,
      limit,
      total,
      totalPages: Math.max(Math.ceil(total / limit), 1),
      items: rows.map((item) => ({
        ...item,
        id_operacion: Number(item.id_operacion),
        id_lote: Number(item.id_lote),
        id_documento: item.id_documento == null ? null : Number(item.id_documento),
        cantidad: Number(item.cantidad || 0),
        costo_unitario: Number(item.costo_unitario || 0),
        precio_unitario: Number(item.precio_unitario || 0),
        venta_total: Number(item.venta_total || 0),
        costo_total: Number(item.costo_total || 0),
        utilidad_bruta: Number(item.utilidad_bruta || 0),
        participacion_empresa: Number(item.participacion_empresa || 0),
        utilidad_inversionista: Number(item.utilidad_inversionista || 0),
        valor_inversionista: Number(item.valor_inversionista || 0),
        incluida_liquidacion: Boolean(item.incluida_liquidacion),
      })),
    });
  } catch (error) {
    console.error('Error cargando operaciones de inversion:', error);
    return res.status(error.statusCode || 500).json({
      success: false,
      message: error.message || 'Error cargando ventas de la inversion',
    });
  }
});

router.get('/movimientos', async (req, res) => {
  const idInvestment = positiveInt(req.query.id_inversion);

  if (!idInvestment) {
    return res.status(400).json({
      success: false,
      message: 'Selecciona una inversion.',
    });
  }

  try {
    await ensureSchema();

    const [rows] = await pool.query(
      `SELECT *
       FROM (
         SELECT
           CONVERT(
             CONCAT('AP-', a.id_aporte)
             USING utf8mb4
           ) COLLATE utf8mb4_unicode_ci AS id_movimiento,

           a.fecha_aporte AS fecha,

           CONVERT(
             'APORTE'
             USING utf8mb4
           ) COLLATE utf8mb4_unicode_ci AS tipo,

           NULL AS id_lote,
           NULL AS cantidad,
           a.valor_aporte AS valor,

           CONVERT(
             a.referencia
             USING utf8mb4
           ) COLLATE utf8mb4_unicode_ci AS referencia,

           CONVERT(
             a.observacion
             USING utf8mb4
           ) COLLATE utf8mb4_unicode_ci AS observacion

         FROM aportes_inversion a
         WHERE a.id_inversion = ?

         UNION ALL

         SELECT
           CONVERT(
             CONCAT('CO-', c.id_compra_inversion)
             USING utf8mb4
           ) COLLATE utf8mb4_unicode_ci,

           c.fecha_compra,

           CONVERT(
             'COMPRA'
             USING utf8mb4
           ) COLLATE utf8mb4_unicode_ci,

           c.id_lote,
           c.cantidad,
           c.costo_total,

           CONVERT(
             CAST(c.numero_factura AS CHAR)
             USING utf8mb4
           ) COLLATE utf8mb4_unicode_ci,

           CONVERT(
             c.observacion
             USING utf8mb4
           ) COLLATE utf8mb4_unicode_ci

         FROM compras_inversion c
         WHERE c.id_inversion = ?

         UNION ALL

         SELECT
           CONVERT(
             CONCAT('VE-', o.id_operacion)
             USING utf8mb4
           ) COLLATE utf8mb4_unicode_ci,

           COALESCE(
             o.fecha_cobro,
             o.fecha_venta
           ),

           CASE
             WHEN o.estado_financiero = 'PENDIENTE_COBRO'
             THEN CONVERT(
               'VENTA_CREDITO'
               USING utf8mb4
             ) COLLATE utf8mb4_unicode_ci

             WHEN o.estado_financiero = 'ANULADO'
             THEN CONVERT(
               'VENTA_ANULADA'
               USING utf8mb4
             ) COLLATE utf8mb4_unicode_ci

             ELSE CONVERT(
               'COBRO_VENTA'
               USING utf8mb4
             ) COLLATE utf8mb4_unicode_ci
           END,

           o.id_lote,
           o.cantidad,
           o.valor_inversionista,

           CONVERT(
             CAST(o.id_documento AS CHAR)
             USING utf8mb4
           ) COLLATE utf8mb4_unicode_ci,

           CONVERT(
             CONCAT(
               o.tipo_origen,
               ' - ',
               o.estado_financiero
             )
             USING utf8mb4
           ) COLLATE utf8mb4_unicode_ci

         FROM operaciones_inversion o
         WHERE o.id_inversion = ?

         UNION ALL

         SELECT
           CONVERT(
             CONCAT('LI-', l.id_liquidacion)
             USING utf8mb4
           ) COLLATE utf8mb4_unicode_ci,

           COALESCE(
             DATE(l.fecha_pago),
             DATE(l.fecha_creacion)
           ),

           CONVERT(
             CONCAT(
               'LIQUIDACION_',
               l.estado
             )
             USING utf8mb4
           ) COLLATE utf8mb4_unicode_ci,

           NULL,
           NULL,
           l.valor_inversionista,

           CONVERT(
             l.codigo
             USING utf8mb4
           ) COLLATE utf8mb4_unicode_ci,

           CONVERT(
             l.observacion
             USING utf8mb4
           ) COLLATE utf8mb4_unicode_ci

         FROM liquidaciones_inversion l
         WHERE l.id_inversion = ?
       ) movimientos

       ORDER BY
         fecha DESC,
         id_movimiento DESC

       LIMIT 150`,
      [
        idInvestment,
        idInvestment,
        idInvestment,
        idInvestment,
      ]
    );

    return res.json({
      success: true,
      items: rows.map((item) => ({
        ...item,

        id_lote:
          item.id_lote == null
            ? null
            : Number(item.id_lote),

        cantidad:
          item.cantidad == null
            ? null
            : Number(item.cantidad),

        valor: Number(item.valor || 0),
      })),
    });
  } catch (error) {
    console.error(
      'Error cargando movimientos de inversion:',
      error
    );

    return res.status(
      error.statusCode || 500
    ).json({
      success: false,
      message:
        error.sqlMessage ||
        error.message ||
        'Error cargando movimientos',
    });
  }
});
router.get('/liquidaciones', async (req, res) => {
  const idInvestment = positiveInt(req.query.id_inversion);

  if (!idInvestment) {
    return res.status(400).json({
      success: false,
      message: 'Selecciona una inversion.',
    });
  }

  try {
    await ensureSchema();
    const [rows] = await pool.query(
      `SELECT
         li.*,
         COUNT(lid.id_detalle) AS operaciones
       FROM liquidaciones_inversion li
       LEFT JOIN liquidacion_inversion_detalle lid
         ON lid.id_liquidacion = li.id_liquidacion
       WHERE li.id_inversion = ?
       GROUP BY li.id_liquidacion
       ORDER BY li.id_liquidacion DESC`,
      [idInvestment]
    );

    return res.json({
      success: true,
      items: rows.map((item) => ({
        ...item,
        id_liquidacion: Number(item.id_liquidacion),
        operaciones: Number(item.operaciones || 0),
        venta_total: Number(item.venta_total || 0),
        costo_total: Number(item.costo_total || 0),
        utilidad_bruta: Number(item.utilidad_bruta || 0),
        participacion_empresa: Number(item.participacion_empresa || 0),
        utilidad_inversionista: Number(item.utilidad_inversionista || 0),
        valor_inversionista: Number(item.valor_inversionista || 0),
      })),
    });
  } catch (error) {
    console.error('Error cargando liquidaciones:', error);
    return res.status(error.statusCode || 500).json({
      success: false,
      message: error.message || 'Error cargando liquidaciones',
    });
  }
});

router.post('/:id/aportes', async (req, res) => {
  const idInvestment = positiveInt(req.params.id);
  const date = clean(req.body.fecha_aporte, 10);
  const value = decimal(req.body.valor_aporte);
  const reference = clean(req.body.referencia, 100) || null;
  const observation = clean(req.body.observacion, 500) || null;

  if (!idInvestment || !validDate(date) || value == null || value <= 0) {
    return res.status(400).json({
      success: false,
      message: 'La fecha y el valor del aporte son obligatorios.',
    });
  }

  try {
    await ensureSchema();
    await getInvestment(pool, idInvestment);

    const [result] = await pool.query(
      `INSERT INTO aportes_inversion
        (id_inversion, fecha_aporte, valor_aporte, referencia, observacion, id_usuario)
       VALUES (?, ?, ?, ?, ?, ?)`,
      [
        idInvestment,
        date,
        value,
        reference,
        observation,
        req.user?.id_usuario || null,
      ]
    );

    return res.status(201).json({
      success: true,
      id_aporte: Number(result.insertId),
      message: 'Aporte registrado correctamente.',
    });
  } catch (error) {
    console.error('Error registrando aporte:', error);
    return res.status(error.statusCode || 500).json({
      success: false,
      message: error.message || 'Error registrando aporte',
    });
  }
});

router.post('/:id/ingreso', async (req, res) => {
  const idInvestment = positiveInt(req.params.id);
  const invoice = positiveInt(req.body.numero_factura);
  const idWarehouse = positiveInt(req.body.id_bodega, 1);
  const date = clean(req.body.fecha_compra, 10);
  const quantity = decimal(req.body.cantidad);
  const unitCost = decimal(req.body.costo_unitario);
  const observation = clean(req.body.observacion, 500) || null;

  if (
    !idInvestment ||
    !invoice ||
    !idWarehouse ||
    !validDate(date) ||
    quantity == null ||
    quantity <= 0 ||
    unitCost == null ||
    unitCost <= 0
  ) {
    return res.status(400).json({
      success: false,
      message: 'Los datos del ingreso de inversion no son validos.',
    });
  }

  let connection;

  try {
    await ensureSchema();
    connection = await pool.getConnection();
    await connection.beginTransaction();

    const investment = await getInvestment(connection, idInvestment, true);

    if (!['ACTIVA', 'BORRADOR'].includes(investment.estado)) {
      const error = new Error('La inversion no admite nuevos ingresos.');
      error.statusCode = 409;
      throw error;
    }

    const [warehouseRows] = await connection.query(
      `SELECT id_bodega, nombre
       FROM bodegas
       WHERE id_bodega = ?
         AND activa = 1
       LIMIT 1`,
      [idWarehouse]
    );

    if (warehouseRows.length === 0) {
      const error = new Error('La bodega no existe o esta inactiva.');
      error.statusCode = 400;
      throw error;
    }

    const [lotResult] = await connection.query(
      `INSERT INTO lotes
        (
          id_producto,
          id_propietario_inventario,
          id_inversion,
          codigo_lote_inversion,
          precio_compra,
          cantidad_actual,
          fecha_ingreso,
          id_compra,
          cantidad_inicial
        )
       VALUES (?, ?, ?, NULL, ?, ?, ?, ?, ?)`,
      [
        investment.id_producto,
        investment.id_propietario,
        idInvestment,
        unitCost,
        quantity,
        date,
        invoice,
        quantity,
      ]
    );

    const idLot = Number(lotResult.insertId);
    const lotCode = `${investment.codigo}-L${String(idLot).padStart(4, '0')}`;

    await connection.query(
      `UPDATE lotes
       SET codigo_lote_inversion = ?
       WHERE id_lote = ?`,
      [lotCode, idLot]
    );

    const [entryResult] = await connection.query(
      `INSERT INTO entrada
        (id_compra, id_producto, id_lote, id_bodega, cantidad, fecha_compra)
       VALUES (?, ?, ?, ?, ?, ?)`,
      [
        invoice,
        investment.id_producto,
        idLot,
        idWarehouse,
        quantity,
        date,
      ]
    );

    await connection.query(
      `INSERT INTO compras_inversion
        (
          id_inversion,
          id_entrada,
          id_lote,
          id_bodega,
          numero_factura,
          fecha_compra,
          cantidad,
          costo_unitario,
          costo_total,
          observacion,
          id_usuario
        )
       VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)`,
      [
        idInvestment,
        Number(entryResult.insertId),
        idLot,
        idWarehouse,
        invoice,
        date,
        quantity,
        unitCost,
        quantity * unitCost,
        observation,
        req.user?.id_usuario || null,
      ]
    );

    await connection.query(
      `UPDATE inversiones
       SET estado = 'ACTIVA'
       WHERE id_inversion = ?`,
      [idInvestment]
    );

    await connection.commit();

    return res.status(201).json({
      success: true,
      id_lote: idLot,
      codigo_lote: lotCode,
      bodega: warehouseRows[0].nombre,
      message: 'Mercancia de la inversion ingresada correctamente.',
    });
  } catch (error) {
    if (connection) await connection.rollback().catch(() => {});
    console.error('Error ingresando mercancia de inversion:', error);
    return res.status(error.statusCode || 500).json({
      success: false,
      message: error.sqlMessage || error.message || 'Error registrando ingreso',
    });
  } finally {
    connection?.release();
  }
});

router.post('/:id/liquidaciones', async (req, res) => {
  const idInvestment = positiveInt(req.params.id);
  const from = clean(req.body.fecha_desde, 10);
  const to = clean(req.body.fecha_hasta, 10);
  const observation = clean(req.body.observacion, 500) || null;

  if (!idInvestment || !validDate(from) || !validDate(to) || from > to) {
    return res.status(400).json({
      success: false,
      message: 'El periodo de liquidacion no es valido.',
    });
  }

  let connection;

  try {
    await ensureSchema();
    connection = await pool.getConnection();
    await connection.beginTransaction();

    await getInvestment(connection, idInvestment, true);

    const [operations] = await connection.query(
      `SELECT oi.*
       FROM operaciones_inversion oi
       LEFT JOIN liquidacion_inversion_detalle lid
         ON lid.id_operacion = oi.id_operacion
       WHERE oi.id_inversion = ?
         AND oi.estado_financiero = 'COBRADO'
         AND oi.fecha_cobro BETWEEN ? AND ?
         AND lid.id_detalle IS NULL
       ORDER BY oi.fecha_cobro, oi.id_operacion
       FOR UPDATE`,
      [idInvestment, from, to]
    );

    if (operations.length === 0) {
      const error = new Error(
        'No hay ventas cobradas pendientes de liquidar en ese periodo.'
      );
      error.statusCode = 409;
      throw error;
    }

    const totals = operations.reduce(
      (acc, item) => {
        acc.venta += Number(item.venta_total || 0);
        acc.costo += Number(item.costo_total || 0);
        acc.utilidad += Number(item.utilidad_bruta || 0);
        acc.empresa += Number(item.participacion_empresa || 0);
        acc.utilidadInversionista += Number(item.utilidad_inversionista || 0);
        acc.valorInversionista += Number(item.valor_inversionista || 0);
        return acc;
      },
      {
        venta: 0,
        costo: 0,
        utilidad: 0,
        empresa: 0,
        utilidadInversionista: 0,
        valorInversionista: 0,
      }
    );

    const [result] = await connection.query(
      `INSERT INTO liquidaciones_inversion
        (
          codigo,
          id_inversion,
          fecha_desde,
          fecha_hasta,
          estado,
          venta_total,
          costo_total,
          utilidad_bruta,
          participacion_empresa,
          utilidad_inversionista,
          valor_inversionista,
          observacion,
          id_usuario_crea
        )
       VALUES
        ('TEMP', ?, ?, ?, 'PENDIENTE', ?, ?, ?, ?, ?, ?, ?, ?)`,
      [
        idInvestment,
        from,
        to,
        totals.venta,
        totals.costo,
        totals.utilidad,
        totals.empresa,
        totals.utilidadInversionista,
        totals.valorInversionista,
        observation,
        req.user?.id_usuario || null,
      ]
    );

    const idSettlement = Number(result.insertId);
    const code = settlementCode(idSettlement);

    await connection.query(
      `UPDATE liquidaciones_inversion
       SET codigo = ?
       WHERE id_liquidacion = ?`,
      [code, idSettlement]
    );

    const values = operations.map((item) => [
      idSettlement,
      Number(item.id_operacion),
    ]);

    await connection.query(
      `INSERT INTO liquidacion_inversion_detalle
        (id_liquidacion, id_operacion)
       VALUES ?`,
      [values]
    );

    await connection.query(
      `UPDATE inversiones
       SET estado = 'EN_LIQUIDACION'
       WHERE id_inversion = ?`,
      [idInvestment]
    );

    await connection.commit();

    return res.status(201).json({
      success: true,
      id_liquidacion: idSettlement,
      codigo: code,
      operaciones: operations.length,
      valor_inversionista: totals.valorInversionista,
      message: 'Liquidacion generada correctamente.',
    });
  } catch (error) {
    if (connection) await connection.rollback().catch(() => {});
    console.error('Error generando liquidacion:', error);
    return res.status(error.statusCode || 500).json({
      success: false,
      message: error.message || 'Error generando liquidacion',
    });
  } finally {
    connection?.release();
  }
});

router.patch('/liquidaciones/:id/estado', async (req, res) => {
  const idSettlement = positiveInt(req.params.id);
  const status = clean(req.body.estado, 20);
  const paymentReference = clean(req.body.referencia_pago, 120) || null;
  const observation = clean(req.body.observacion, 500) || null;

  if (!idSettlement || !['APROBADA', 'PAGADA', 'ANULADA'].includes(status)) {
    return res.status(400).json({
      success: false,
      message: 'El estado de la liquidacion no es valido.',
    });
  }

  if (status === 'PAGADA' && !paymentReference) {
    return res.status(400).json({
      success: false,
      message: 'Indica la referencia o comprobante del pago.',
    });
  }

  let connection;

  try {
    await ensureSchema();
    connection = await pool.getConnection();
    await connection.beginTransaction();

    const [rows] = await connection.query(
      `SELECT *
       FROM liquidaciones_inversion
       WHERE id_liquidacion = ?
       LIMIT 1
       FOR UPDATE`,
      [idSettlement]
    );

    if (rows.length === 0) {
      const error = new Error('La liquidacion no existe.');
      error.statusCode = 404;
      throw error;
    }

    if (status === 'ANULADA' && rows[0].estado === 'PAGADA') {
      const error = new Error('Una liquidacion pagada no puede anularse.');
      error.statusCode = 409;
      throw error;
    }

    await connection.query(
      `UPDATE liquidaciones_inversion
       SET estado = ?,
           fecha_aprobacion = CASE
             WHEN ? = 'APROBADA' AND fecha_aprobacion IS NULL THEN NOW()
             ELSE fecha_aprobacion
           END,
           fecha_pago = CASE
             WHEN ? = 'PAGADA' THEN NOW()
             ELSE fecha_pago
           END,
           referencia_pago = CASE
             WHEN ? = 'PAGADA' THEN ?
             ELSE referencia_pago
           END,
           observacion = COALESCE(?, observacion),
           id_usuario_aprueba = CASE
             WHEN ? = 'APROBADA' THEN ?
             ELSE id_usuario_aprueba
           END,
           id_usuario_paga = CASE
             WHEN ? = 'PAGADA' THEN ?
             ELSE id_usuario_paga
           END
       WHERE id_liquidacion = ?`,
      [
        status,
        status,
        status,
        status,
        paymentReference,
        observation,
        status,
        req.user?.id_usuario || null,
        status,
        req.user?.id_usuario || null,
        idSettlement,
      ]
    );

    if (status === 'ANULADA') {
      await connection.query(
        `DELETE FROM liquidacion_inversion_detalle
         WHERE id_liquidacion = ?`,
        [idSettlement]
      );
    }

    if (status === 'PAGADA') {
      const idInvestment = Number(rows[0].id_inversion);
      const [pendingRows] = await connection.query(
        `SELECT COUNT(*) AS total
         FROM operaciones_inversion oi
         LEFT JOIN liquidacion_inversion_detalle lid
           ON lid.id_operacion = oi.id_operacion
         WHERE oi.id_inversion = ?
           AND oi.estado_financiero = 'COBRADO'
           AND lid.id_detalle IS NULL`,
        [idInvestment]
      );

      const [stockRows] = await connection.query(
        `SELECT COALESCE(SUM(eb.cantidad_actual), 0) AS stock
         FROM lotes l
         LEFT JOIN existencias_bodega eb ON eb.id_lote = l.id_lote
         WHERE l.id_inversion = ?`,
        [idInvestment]
      );

      if (
        Number(pendingRows[0]?.total || 0) === 0 &&
        Number(stockRows[0]?.stock || 0) <= 0
      ) {
        await connection.query(
          `UPDATE inversiones
           SET estado = 'LIQUIDADA'
           WHERE id_inversion = ?`,
          [idInvestment]
        );
      } else {
        await connection.query(
          `UPDATE inversiones
           SET estado = 'ACTIVA'
           WHERE id_inversion = ?`,
          [idInvestment]
        );
      }
    }

    await connection.commit();

    return res.json({
      success: true,
      message: `Liquidacion actualizada a ${status}.`,
    });
  } catch (error) {
    if (connection) await connection.rollback().catch(() => {});
    console.error('Error actualizando liquidacion:', error);
    return res.status(error.statusCode || 500).json({
      success: false,
      message: error.message || 'Error actualizando liquidacion',
    });
  } finally {
    connection?.release();
  }
});

module.exports = router;
