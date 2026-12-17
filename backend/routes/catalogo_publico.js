const express = require('express');
const db = require('../config/db');

const router = express.Router();
const pool = db.promise();

function safeString(value, max = 180) {
  return String(value || '').trim().slice(0, max);
}

function numberOrNull(value) {
  // Number(null) y Number('') dan 0: sin esto un producto sin precio promocional salía con promoción de $0
  if (value === null || value === undefined || value === '') return null;
  const parsed = Number(value);
  return Number.isFinite(parsed) ? parsed : null;
}

async function loadImages(productIds) {
  if (!productIds.length) return new Map();

  const placeholders = productIds.map(() => '?').join(',');
  const [rows] = await pool.query(
    `SELECT id_producto_catalogo, url_imagen, texto_alt, orden, principal
     FROM catalogo_producto_imagenes
     WHERE id_producto_catalogo IN (${placeholders})
     ORDER BY id_producto_catalogo, principal DESC, orden, id_imagen`,
    productIds
  );

  const map = new Map();
  for (const row of rows) {
    const id = Number(row.id_producto_catalogo);
    if (!map.has(id)) map.set(id, []);
    map.get(id).push({
      url: row.url_imagen,
      alt: row.texto_alt || '',
      principal: Boolean(row.principal),
      orden: Number(row.orden || 0),
    });
  }
  return map;
}

async function attachImages(products) {
  const ids = products.map((row) => Number(row.id_producto_catalogo));
  const images = await loadImages(ids);
  return products.map((row) => ({
    ...row,
    id_producto_catalogo: Number(row.id_producto_catalogo),
    precio_actual: numberOrNull(row.precio_actual),
    precio_promocional: numberOrNull(row.precio_promocional),
    ancho_cm: numberOrNull(row.ancho_cm),
    alto_cm: numberOrNull(row.alto_cm),
    profundidad_cm: numberOrNull(row.profundidad_cm),
    tiempo_entrega_dias: numberOrNull(row.tiempo_entrega_dias),
    imagenes: images.get(Number(row.id_producto_catalogo)) || [],
  }));
}

async function loadConfig() {
  const [rows] = await pool.query(
    `SELECT clave, valor
     FROM catalogo_configuracion`
  );

  return rows.reduce((acc, row) => {
    acc[row.clave] = row.valor || '';
    return acc;
  }, {});
}

router.get('/config', async (req, res) => {
  try {
    return res.json({ ok: true, config: await loadConfig() });
  } catch (error) {
    console.error('Error catalogo config:', error);
    return res.status(500).json({ ok: false, message: 'No se pudo cargar la configuración del catálogo.' });
  }
});

router.get('/categorias', async (req, res) => {
  try {
    const [rows] = await pool.query(
      `SELECT
         c.id_categoria,
         c.nombre,
         c.slug,
         c.descripcion,
         c.orden,
         COUNT(p.id_producto_catalogo) AS productos
       FROM catalogo_categorias c
       LEFT JOIN catalogo_productos p
         ON p.id_categoria = c.id_categoria
        AND p.publicado = 1
       WHERE c.activa = 1
       GROUP BY c.id_categoria, c.nombre, c.slug, c.descripcion, c.orden
       ORDER BY c.orden, c.nombre`
    );

    return res.json({
      ok: true,
      categorias: rows.map((row) => ({
        ...row,
        id_categoria: Number(row.id_categoria),
        productos: Number(row.productos || 0),
      })),
    });
  } catch (error) {
    console.error('Error categorias publicas:', error);
    return res.status(500).json({ ok: false, message: 'No se pudieron cargar las categorías.' });
  }
});

router.get('/inicio', async (req, res) => {
  try {
    const [categories] = await pool.query(
      `SELECT
         c.id_categoria,
         c.nombre,
         c.slug,
         c.descripcion,
         c.orden,
         COUNT(p.id_producto_catalogo) AS productos
       FROM catalogo_categorias c
       LEFT JOIN catalogo_productos p
         ON p.id_categoria = c.id_categoria
        AND p.publicado = 1
       WHERE c.activa = 1
       GROUP BY c.id_categoria, c.nombre, c.slug, c.descripcion, c.orden
       ORDER BY c.orden, c.nombre
       LIMIT 8`
    );

    const [featuredRows] = await pool.query(
      `SELECT
         p.*,
         c.nombre AS categoria_nombre,
         c.slug AS categoria_slug
       FROM catalogo_productos p
       LEFT JOIN catalogo_categorias c ON c.id_categoria = p.id_categoria
       WHERE p.publicado = 1
       ORDER BY p.destacado DESC, p.nuevo DESC, p.actualizado_en DESC
       LIMIT 8`
    );

    const productos = await attachImages(featuredRows);

    return res.json({
      ok: true,
      config: await loadConfig(),
      categorias: categories.map((row) => ({
        ...row,
        id_categoria: Number(row.id_categoria),
        productos: Number(row.productos || 0),
      })),
      productos,
    });
  } catch (error) {
    console.error('Error inicio catalogo:', error);
    return res.status(500).json({ ok: false, message: 'No se pudo cargar el catálogo.' });
  }
});

router.get('/productos', async (req, res) => {
  try {
    const q = safeString(req.query.q, 120);
    const categoria = safeString(req.query.categoria, 120);
    const destacados = String(req.query.destacados || '') === '1';

    const where = ['p.publicado = 1'];
    const params = [];

    if (q) {
      where.push('(LOWER(p.nombre) LIKE ? OR LOWER(p.descripcion_corta) LIKE ? OR LOWER(p.descripcion) LIKE ?)');
      const like = `%${q.toLowerCase()}%`;
      params.push(like, like, like);
    }

    if (categoria) {
      where.push('c.slug = ?');
      params.push(categoria);
    }

    if (destacados) {
      where.push('p.destacado = 1');
    }

    const [rows] = await pool.query(
      `SELECT
         p.*,
         c.nombre AS categoria_nombre,
         c.slug AS categoria_slug
       FROM catalogo_productos p
       LEFT JOIN catalogo_categorias c ON c.id_categoria = p.id_categoria
       WHERE ${where.join(' AND ')}
       ORDER BY p.destacado DESC, p.nuevo DESC, p.actualizado_en DESC, p.nombre
       LIMIT 200`,
      params
    );

    return res.json({ ok: true, productos: await attachImages(rows) });
  } catch (error) {
    console.error('Error productos publicos:', error);
    return res.status(500).json({ ok: false, message: 'No se pudieron cargar los productos.' });
  }
});

router.get('/productos/:slug', async (req, res) => {
  try {
    const slug = safeString(req.params.slug, 180);
    const [rows] = await pool.query(
      `SELECT
         p.*,
         c.nombre AS categoria_nombre,
         c.slug AS categoria_slug
       FROM catalogo_productos p
       LEFT JOIN catalogo_categorias c ON c.id_categoria = p.id_categoria
       WHERE p.slug = ?
         AND p.publicado = 1
       LIMIT 1`,
      [slug]
    );

    if (!rows.length) {
      return res.status(404).json({ ok: false, message: 'Producto no encontrado.' });
    }

    const [producto] = await attachImages(rows);
    return res.json({ ok: true, producto, config: await loadConfig() });
  } catch (error) {
    console.error('Error detalle producto:', error);
    return res.status(500).json({ ok: false, message: 'No se pudo cargar el producto.' });
  }
});

module.exports = router;
