const crypto = require('crypto');
const fs = require('fs');
const path = require('path');
const express = require('express');
const multer = require('multer');
const db = require('../config/db');

const router = express.Router();
const pool = db.promise();
const mediaDir = path.join(__dirname, '..', 'storage', 'catalogo');
fs.mkdirSync(mediaDir, { recursive: true });

function safeString(value, max = 5000) {
  return String(value || '').trim().slice(0, max);
}

function nullableNumber(value) {
  if (value === '' || value == null) return null;
  const parsed = Number(value);
  return Number.isFinite(parsed) ? parsed : null;
}

function boolValue(value) {
  return ['1', 'true', 'yes', 'si', 'on'].includes(String(value).toLowerCase()) ? 1 : 0;
}

function slugify(value) {
  return safeString(value, 200)
    .normalize('NFD')
    .replace(/[\u0300-\u036f]/g, '')
    .toLowerCase()
    .replace(/[^a-z0-9]+/g, '-')
    .replace(/^-+|-+$/g, '')
    .slice(0, 180) || `producto-${Date.now()}`;
}

async function uniqueSlug(base, idToIgnore = null) {
  let candidate = base;
  let suffix = 2;
  while (true) {
    const params = [candidate];
    let sql = 'SELECT id_producto_catalogo FROM catalogo_productos WHERE slug = ?';
    if (idToIgnore) {
      sql += ' AND id_producto_catalogo <> ?';
      params.push(idToIgnore);
    }
    sql += ' LIMIT 1';
    const [rows] = await pool.query(sql, params);
    if (!rows.length) return candidate;
    candidate = `${base}-${suffix++}`.slice(0, 180);
  }
}

async function uniqueCategorySlug(base, idToIgnore = null) {
  let candidate = base;
  let suffix = 2;
  while (true) {
    const params = [candidate];
    let sql = 'SELECT id_categoria FROM catalogo_categorias WHERE slug = ?';
    if (idToIgnore) {
      sql += ' AND id_categoria <> ?';
      params.push(idToIgnore);
    }
    sql += ' LIMIT 1';
    const [rows] = await pool.query(sql, params);
    if (!rows.length) return candidate;
    candidate = `${base}-${suffix++}`.slice(0, 160);
  }
}

const storage = multer.diskStorage({
  destination: (req, file, cb) => cb(null, mediaDir),
  filename: (req, file, cb) => {
    const ext = path.extname(file.originalname || '').toLowerCase() || '.jpg';
    const safeExt = ['.jpg', '.jpeg', '.png', '.webp'].includes(ext) ? ext : '.jpg';
    cb(null, `${Date.now()}_${crypto.randomBytes(6).toString('hex')}${safeExt}`);
  },
});

const upload = multer({
  storage,
  limits: { fileSize: 8 * 1024 * 1024, files: 8 },
  fileFilter: (req, file, cb) => {
    const ok = ['image/jpeg', 'image/png', 'image/webp'].includes(file.mimetype);
    if (!ok) {
      const error = new Error('Solo se permiten imágenes JPG, PNG o WEBP.');
      error.statusCode = 400;
      return cb(error);
    }
    return cb(null, true);
  },
});

async function loadImages(productIds) {
  if (!productIds.length) return new Map();
  const placeholders = productIds.map(() => '?').join(',');
  const [rows] = await pool.query(
    `SELECT id_imagen, id_producto_catalogo, url_imagen, texto_alt, orden, principal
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
      id_imagen: Number(row.id_imagen),
      url: row.url_imagen,
      alt: row.texto_alt || '',
      orden: Number(row.orden || 0),
      principal: Boolean(row.principal),
    });
  }
  return map;
}

async function loadProducts() {
  const [rows] = await pool.query(
    `SELECT p.*, c.nombre AS categoria_nombre
     FROM catalogo_productos p
     LEFT JOIN catalogo_categorias c ON c.id_categoria = p.id_categoria
     ORDER BY p.actualizado_en DESC, p.id_producto_catalogo DESC`
  );
  const ids = rows.map((row) => Number(row.id_producto_catalogo));
  const images = await loadImages(ids);
  return rows.map((row) => ({
    ...row,
    id_producto_catalogo: Number(row.id_producto_catalogo),
    id_categoria: row.id_categoria ? Number(row.id_categoria) : null,
    publicado: Boolean(row.publicado),
    destacado: Boolean(row.destacado),
    nuevo: Boolean(row.nuevo),
    imagenes: images.get(Number(row.id_producto_catalogo)) || [],
  }));
}

async function replaceImages(connection, productId, images, productName) {
  await connection.query(
    'DELETE FROM catalogo_producto_imagenes WHERE id_producto_catalogo = ?',
    [productId]
  );

  const clean = Array.isArray(images)
    ? images
        .map((item) => (typeof item === 'string' ? item : item?.url))
        .map((value) => safeString(value, 1000))
        .filter(Boolean)
        .slice(0, 12)
    : [];

  for (let index = 0; index < clean.length; index += 1) {
    await connection.query(
      `INSERT INTO catalogo_producto_imagenes
       (id_producto_catalogo, url_imagen, texto_alt, orden, principal)
       VALUES (?, ?, ?, ?, ?)`,
      [productId, clean[index], productName, index, index === 0 ? 1 : 0]
    );
  }
}

function productPayload(body) {
  const tipoVenta = ['STOCK', 'SOBRE_PEDIDO', 'COTIZACION'].includes(body.tipo_venta)
    ? body.tipo_venta
    : 'SOBRE_PEDIDO';

  return {
    id_categoria: nullableNumber(body.id_categoria),
    nombre: safeString(body.nombre, 180),
    descripcion_corta: safeString(body.descripcion_corta, 500),
    descripcion: safeString(body.descripcion, 8000),
    precio_actual: nullableNumber(body.precio_actual),
    precio_promocional: nullableNumber(body.precio_promocional),
    tipo_venta: tipoVenta,
    tiempo_entrega_dias: nullableNumber(body.tiempo_entrega_dias),
    ancho_cm: nullableNumber(body.ancho_cm),
    alto_cm: nullableNumber(body.alto_cm),
    profundidad_cm: nullableNumber(body.profundidad_cm),
    material: safeString(body.material, 220),
    color: safeString(body.color, 220),
    publicado: boolValue(body.publicado),
    destacado: boolValue(body.destacado),
    nuevo: boolValue(body.nuevo),
    imagenes: Array.isArray(body.imagenes) ? body.imagenes : [],
  };
}

router.get('/bootstrap', async (req, res) => {
  try {
    const [categories] = await pool.query(
      `SELECT * FROM catalogo_categorias ORDER BY orden, nombre`
    );
    const [configRows] = await pool.query(
      'SELECT clave, valor FROM catalogo_configuracion'
    );
    const config = configRows.reduce((acc, row) => {
      acc[row.clave] = row.valor || '';
      return acc;
    }, {});

    return res.json({
      ok: true,
      categorias: categories.map((row) => ({
        ...row,
        id_categoria: Number(row.id_categoria),
        activa: Boolean(row.activa),
      })),
      productos: await loadProducts(),
      config,
    });
  } catch (error) {
    console.error('Error bootstrap catalogo:', error);
    return res.status(500).json({ ok: false, message: 'No se pudo cargar la administración del catálogo.' });
  }
});

router.post('/upload', upload.array('imagenes', 8), (req, res) => {
  const files = req.files || [];
  return res.json({
    ok: true,
    imagenes: files.map((file) => ({
      url: `/catalogo-media/${file.filename}`,
      nombre: file.originalname,
    })),
  });
});

router.post('/categorias', async (req, res) => {
  try {
    const nombre = safeString(req.body.nombre, 120);
    if (!nombre) return res.status(400).json({ ok: false, message: 'Escribe el nombre de la categoría.' });
    const slug = await uniqueCategorySlug(slugify(nombre));
    const [result] = await pool.query(
      `INSERT INTO catalogo_categorias (nombre, slug, descripcion, activa, orden)
       VALUES (?, ?, ?, 1, ?)`,
      [nombre, slug, safeString(req.body.descripcion, 500), Number(req.body.orden || 100)]
    );
    return res.status(201).json({ ok: true, id_categoria: Number(result.insertId) });
  } catch (error) {
    console.error('Error creando categoria:', error);
    return res.status(500).json({ ok: false, message: 'No se pudo crear la categoría.' });
  }
});

router.delete('/categorias/:id', async (req, res) => {
  try {
    const id = Number(req.params.id);
    const [countRows] = await pool.query(
      'SELECT COUNT(*) AS total FROM catalogo_productos WHERE id_categoria = ?',
      [id]
    );
    if (Number(countRows[0]?.total || 0) > 0) {
      return res.status(409).json({ ok: false, message: 'La categoría tiene productos. Muévelos antes de eliminarla.' });
    }
    await pool.query('DELETE FROM catalogo_categorias WHERE id_categoria = ?', [id]);
    return res.json({ ok: true });
  } catch (error) {
    console.error('Error eliminando categoria:', error);
    return res.status(500).json({ ok: false, message: 'No se pudo eliminar la categoría.' });
  }
});

router.post('/productos', async (req, res) => {
  const data = productPayload(req.body);
  if (!data.nombre) return res.status(400).json({ ok: false, message: 'El nombre del mueble es obligatorio.' });
  const connection = await pool.getConnection();
  try {
    await connection.beginTransaction();
    const slug = await uniqueSlug(slugify(data.nombre));
    const [result] = await connection.query(
      `INSERT INTO catalogo_productos
       (id_categoria, nombre, slug, descripcion_corta, descripcion,
        precio_actual, precio_promocional, tipo_venta, tiempo_entrega_dias,
        ancho_cm, alto_cm, profundidad_cm, material, color,
        publicado, destacado, nuevo)
       VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)`,
      [
        data.id_categoria, data.nombre, slug, data.descripcion_corta, data.descripcion,
        data.precio_actual, data.precio_promocional, data.tipo_venta, data.tiempo_entrega_dias,
        data.ancho_cm, data.alto_cm, data.profundidad_cm, data.material, data.color,
        data.publicado, data.destacado, data.nuevo,
      ]
    );
    const id = Number(result.insertId);
    await replaceImages(connection, id, data.imagenes, data.nombre);
    await connection.commit();
    return res.status(201).json({ ok: true, id_producto_catalogo: id, slug });
  } catch (error) {
    await connection.rollback();
    console.error('Error creando producto catalogo:', error);
    return res.status(500).json({ ok: false, message: 'No se pudo crear el producto.' });
  } finally {
    connection.release();
  }
});

router.put('/productos/:id', async (req, res) => {
  const id = Number(req.params.id);
  const data = productPayload(req.body);
  if (!Number.isInteger(id) || id <= 0) return res.status(400).json({ ok: false, message: 'Producto inválido.' });
  if (!data.nombre) return res.status(400).json({ ok: false, message: 'El nombre del mueble es obligatorio.' });
  const connection = await pool.getConnection();
  try {
    await connection.beginTransaction();
    const slug = await uniqueSlug(slugify(data.nombre), id);
    const [result] = await connection.query(
      `UPDATE catalogo_productos SET
         id_categoria = ?, nombre = ?, slug = ?, descripcion_corta = ?, descripcion = ?,
         precio_actual = ?, precio_promocional = ?, tipo_venta = ?, tiempo_entrega_dias = ?,
         ancho_cm = ?, alto_cm = ?, profundidad_cm = ?, material = ?, color = ?,
         publicado = ?, destacado = ?, nuevo = ?, actualizado_en = CURRENT_TIMESTAMP
       WHERE id_producto_catalogo = ?`,
      [
        data.id_categoria, data.nombre, slug, data.descripcion_corta, data.descripcion,
        data.precio_actual, data.precio_promocional, data.tipo_venta, data.tiempo_entrega_dias,
        data.ancho_cm, data.alto_cm, data.profundidad_cm, data.material, data.color,
        data.publicado, data.destacado, data.nuevo, id,
      ]
    );
    if (!result.affectedRows) {
      await connection.rollback();
      return res.status(404).json({ ok: false, message: 'Producto no encontrado.' });
    }
    await replaceImages(connection, id, data.imagenes, data.nombre);
    await connection.commit();
    return res.json({ ok: true, id_producto_catalogo: id, slug });
  } catch (error) {
    await connection.rollback();
    console.error('Error actualizando producto catalogo:', error);
    return res.status(500).json({ ok: false, message: 'No se pudo actualizar el producto.' });
  } finally {
    connection.release();
  }
});

router.delete('/productos/:id', async (req, res) => {
  const id = Number(req.params.id);
  if (!Number.isInteger(id) || id <= 0) return res.status(400).json({ ok: false, message: 'Producto inválido.' });
  const connection = await pool.getConnection();
  try {
    await connection.beginTransaction();
    await connection.query('DELETE FROM catalogo_producto_imagenes WHERE id_producto_catalogo = ?', [id]);
    const [result] = await connection.query('DELETE FROM catalogo_productos WHERE id_producto_catalogo = ?', [id]);
    if (!result.affectedRows) {
      await connection.rollback();
      return res.status(404).json({ ok: false, message: 'Producto no encontrado.' });
    }
    await connection.commit();
    return res.json({ ok: true });
  } catch (error) {
    await connection.rollback();
    console.error('Error eliminando producto:', error);
    return res.status(500).json({ ok: false, message: 'No se pudo eliminar el producto.' });
  } finally {
    connection.release();
  }
});

router.put('/configuracion', async (req, res) => {
  try {
    const allowed = ['marca_publica', 'whatsapp', 'hero_titulo', 'hero_subtitulo'];
    for (const key of allowed) {
      if (!(key in req.body)) continue;
      await pool.query(
        `INSERT INTO catalogo_configuracion (clave, valor)
         VALUES (?, ?)
         ON DUPLICATE KEY UPDATE valor = VALUES(valor), actualizado_en = CURRENT_TIMESTAMP`,
        [key, safeString(req.body[key], 1500)]
      );
    }
    return res.json({ ok: true });
  } catch (error) {
    console.error('Error configuracion catalogo:', error);
    return res.status(500).json({ ok: false, message: 'No se pudo guardar la configuración.' });
  }
});

module.exports = router;
