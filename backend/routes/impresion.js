// Impresión en red: cualquier persona conectada manda a imprimir una factura, comprobante o despiece y lo imprime
// la "estación de impresión" (un navegador abierto en el equipo que tiene la impresora: /app/estacion-impresion).
//
//   GET    /impresion/estado                      -> habilitada, estación por defecto, estaciones (en línea o no)
//   PUT    /impresion/config                      -> { habilitada, estacion_defecto }   (solo admin)
//   POST   /impresion/estaciones                  -> la estación se registra / avisa que sigue viva { id, nombre, impresora }
//   DELETE /impresion/estaciones/:id              -> quitar una estación (solo admin)
//   GET    /impresion/estaciones/:id/siguiente    -> la estación pide el siguiente trabajo (lo marca "imprimiendo")
//   POST   /impresion/trabajos                    -> encolar { ruta, titulo, tipo, copias, estacion_id? }
//   PATCH  /impresion/trabajos/:id                -> la estación informa { estado: "impreso" | "error", mensaje }
//   GET    /impresion/trabajos?estacion=&limit=   -> últimos trabajos
// Solo se aceptan rutas de documentos PDF conocidas (ver RUTAS_PERMITIDAS).
const express = require('express');
const db = require('../config/db');

const router = express.Router();
const pool = () => db.promise();
const EN_LINEA_SEG = 45;                       // una estación que no da señal en este tiempo se considera apagada

const RUTAS_PERMITIDAS = [
  /^\/facturas_cancelar\/pdf\/\d+$/,
  /^\/imprimir_pdf_fianza\/fianza\/pdf\/\d+$/,
  /^\/despieces\/\d+\/pdf\/(cliente|produccion)$/,
  /^\/produccion\/despieces\/\d+\/pdf(\?modo=(color|bn))?$/,
  /^\/configuracion\/empresa\/factura-ejemplo(\?tipo=credito)?$/,
];
const rutaPermitida = (ruta) => typeof ruta === 'string' && RUTAS_PERMITIDAS.some((re) => re.test(ruta));

let tablasListas = false;
async function asegurarTablas() {
  if (tablasListas) return;
  await pool().query(`CREATE TABLE IF NOT EXISTS impresion_estaciones (
    id VARCHAR(40) NOT NULL PRIMARY KEY,
    nombre VARCHAR(80) NOT NULL,
    impresora VARCHAR(120) NULL,
    id_usuario INT NULL,
    ultima_senal TIMESTAMP NOT NULL DEFAULT CURRENT_TIMESTAMP,
    creada_en TIMESTAMP NOT NULL DEFAULT CURRENT_TIMESTAMP
  ) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4`);
  await pool().query(`CREATE TABLE IF NOT EXISTS impresion_trabajos (
    id INT NOT NULL AUTO_INCREMENT PRIMARY KEY,
    estacion_id VARCHAR(40) NOT NULL,
    titulo VARCHAR(160) NOT NULL,
    tipo VARCHAR(40) NULL,
    ruta VARCHAR(255) NOT NULL,
    copias TINYINT NOT NULL DEFAULT 1,
    estado VARCHAR(20) NOT NULL DEFAULT 'pendiente',
    mensaje VARCHAR(255) NULL,
    creado_por INT NULL,
    creado_por_nombre VARCHAR(120) NULL,
    creado_en TIMESTAMP NOT NULL DEFAULT CURRENT_TIMESTAMP,
    actualizado_en TIMESTAMP NOT NULL DEFAULT CURRENT_TIMESTAMP ON UPDATE CURRENT_TIMESTAMP,
    KEY idx_estacion_estado (estacion_id, estado, id)
  ) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4`);
  await pool().query(`CREATE TABLE IF NOT EXISTS empresa_configuracion (
    clave VARCHAR(60) NOT NULL PRIMARY KEY, valor TEXT NULL,
    actualizado_en TIMESTAMP NOT NULL DEFAULT CURRENT_TIMESTAMP ON UPDATE CURRENT_TIMESTAMP
  ) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4`);
  tablasListas = true;
}

async function config() {
  const [filas] = await pool().query("SELECT clave, valor FROM empresa_configuracion WHERE clave IN ('impresion_habilitada', 'impresion_estacion_defecto')");
  const c = Object.fromEntries(filas.map((f) => [f.clave, f.valor]));
  return { habilitada: c.impresion_habilitada === '1', estacion_defecto: c.impresion_estacion_defecto || '' };
}

async function estaciones() {
  const [filas] = await pool().query(`
    SELECT e.id, e.nombre, e.impresora, e.ultima_senal,
           TIMESTAMPDIFF(SECOND, e.ultima_senal, NOW()) AS segundos,
           (SELECT COUNT(*) FROM impresion_trabajos t WHERE t.estacion_id = e.id AND t.estado IN ('pendiente', 'imprimiendo')) AS pendientes
    FROM impresion_estaciones e ORDER BY e.nombre`);
  return filas.map((e) => ({ ...e, en_linea: Number(e.segundos) <= EN_LINEA_SEG, pendientes: Number(e.pendientes) }));
}

const esAdmin = (req) => !req.user?.rol || req.user.rol === 'admin';
const texto = (v, max) => String(v ?? '').trim().slice(0, max);
const manejar = (fn) => async (req, res) => {
  try {
    await asegurarTablas();
    await fn(req, res);
  } catch (error) {
    console.error('[impresion]', error);
    res.status(error.status || 500).json({ ok: false, message: error.message || 'Error de impresión' });
  }
};

router.get('/estado', manejar(async (req, res) => {
  res.json({ ok: true, ...(await config()), estaciones: await estaciones() });
}));

router.put('/config', express.json(), manejar(async (req, res) => {
  if (!esAdmin(req)) return res.status(403).json({ ok: false, message: 'Solo un administrador puede cambiar la impresión.' });
  const { habilitada, estacion_defecto } = req.body || {};
  const guardar = (clave, valor) => pool().query(
    'INSERT INTO empresa_configuracion (clave, valor) VALUES (?, ?) ON DUPLICATE KEY UPDATE valor = VALUES(valor)', [clave, valor]);
  if (habilitada !== undefined) await guardar('impresion_habilitada', habilitada ? '1' : '0');
  if (estacion_defecto !== undefined) await guardar('impresion_estacion_defecto', texto(estacion_defecto, 40));
  res.json({ ok: true, ...(await config()), estaciones: await estaciones() });
}));

router.post('/estaciones', express.json(), manejar(async (req, res) => {
  const id = texto(req.body?.id, 40);
  if (!/^[A-Za-z0-9_-]{8,40}$/.test(id)) return res.status(400).json({ ok: false, message: 'Identificador de estación inválido.' });
  const nombre = texto(req.body?.nombre, 80) || 'Estación de impresión';
  const impresora = texto(req.body?.impresora, 120);
  await pool().query(
    `INSERT INTO impresion_estaciones (id, nombre, impresora, id_usuario, ultima_senal) VALUES (?, ?, ?, ?, NOW())
     ON DUPLICATE KEY UPDATE nombre = VALUES(nombre), impresora = VALUES(impresora), id_usuario = VALUES(id_usuario), ultima_senal = NOW()`,
    [id, nombre, impresora, req.user?.id_usuario || null]);
  // la primera estación que se conecta queda como predeterminada si no hay ninguna
  const c = await config();
  if (!c.estacion_defecto) {
    await pool().query("INSERT INTO empresa_configuracion (clave, valor) VALUES ('impresion_estacion_defecto', ?) ON DUPLICATE KEY UPDATE valor = VALUES(valor)", [id]);
  }
  res.json({ ok: true, ...(await config()) });
}));

router.delete('/estaciones/:id', manejar(async (req, res) => {
  if (!esAdmin(req)) return res.status(403).json({ ok: false, message: 'Solo un administrador puede quitar estaciones.' });
  await pool().query("UPDATE impresion_trabajos SET estado = 'cancelado', mensaje = 'Estación eliminada' WHERE estacion_id = ? AND estado IN ('pendiente', 'imprimiendo')", [req.params.id]);
  await pool().query('DELETE FROM impresion_estaciones WHERE id = ?', [req.params.id]);
  res.json({ ok: true, estaciones: await estaciones() });
}));

router.get('/estaciones/:id/siguiente', manejar(async (req, res) => {
  const id = req.params.id;
  const [r] = await pool().query('UPDATE impresion_estaciones SET ultima_senal = NOW() WHERE id = ?', [id]);
  if (!r.affectedRows) return res.status(404).json({ ok: false, message: 'Estación no registrada.' });
  // trabajos que quedaron "imprimiendo" más de 2 minutos (la estación se cerró a mitad): vuelven a la cola
  await pool().query("UPDATE impresion_trabajos SET estado = 'pendiente' WHERE estacion_id = ? AND estado = 'imprimiendo' AND actualizado_en < NOW() - INTERVAL 2 MINUTE", [id]);
  // tomar un trabajo de forma atómica: LAST_INSERT_ID(id) guarda el id en la MISMA conexión, por eso se usa una sola
  const { habilitada } = await config();                  // la estación muestra si la función está activa
  const conexion = await pool().getConnection();
  try {
    const [toma] = await conexion.query(
      "UPDATE impresion_trabajos SET estado = 'imprimiendo', id = LAST_INSERT_ID(id) WHERE estacion_id = ? AND estado = 'pendiente' ORDER BY id LIMIT 1", [id]);
    if (!toma.affectedRows) return res.json({ ok: true, habilitada, trabajo: null });
    const [[trabajo]] = await conexion.query('SELECT * FROM impresion_trabajos WHERE id = LAST_INSERT_ID()');
    res.json({ ok: true, habilitada, trabajo });
  } finally {
    conexion.release();
  }
}));

router.post('/trabajos', express.json(), manejar(async (req, res) => {
  const c = await config();
  if (!c.habilitada) return res.status(409).json({ ok: false, message: 'La impresión en red está desactivada (Configuración → Datos de la empresa).' });
  const ruta = texto(req.body?.ruta, 255);
  if (!rutaPermitida(ruta)) return res.status(400).json({ ok: false, message: 'Ese documento no se puede imprimir en red.' });
  const lista = await estaciones();
  const pedida = texto(req.body?.estacion_id, 40);
  const estacion = lista.find((e) => e.id === pedida) || lista.find((e) => e.id === c.estacion_defecto) || lista.find((e) => e.en_linea);
  if (!estacion) return res.status(409).json({ ok: false, message: 'No hay ninguna estación de impresión registrada.' });
  const copias = Math.min(5, Math.max(1, Math.floor(Number(req.body?.copias) || 1)));
  const [r] = await pool().query(
    'INSERT INTO impresion_trabajos (estacion_id, titulo, tipo, ruta, copias, creado_por, creado_por_nombre) VALUES (?, ?, ?, ?, ?, ?, ?)',
    [estacion.id, texto(req.body?.titulo, 160) || 'Documento', texto(req.body?.tipo, 40), ruta, copias, req.user?.id_usuario || null, texto(req.user?.email, 120)]);
  res.json({ ok: true, id: r.insertId, estacion: { id: estacion.id, nombre: estacion.nombre, en_linea: estacion.en_linea } });
}));

router.patch('/trabajos/:id', express.json(), manejar(async (req, res) => {
  const estado = ['impreso', 'error', 'pendiente', 'cancelado'].includes(req.body?.estado) ? req.body.estado : null;
  if (!estado) return res.status(400).json({ ok: false, message: 'Estado inválido.' });
  await pool().query('UPDATE impresion_trabajos SET estado = ?, mensaje = ? WHERE id = ?', [estado, texto(req.body?.mensaje, 255) || null, Number(req.params.id)]);
  res.json({ ok: true });
}));

router.get('/trabajos', manejar(async (req, res) => {
  const limite = Math.min(100, Math.max(1, Number(req.query.limit) || 20));
  const params = [];
  let where = '';
  if (req.query.estacion) { where = 'WHERE t.estacion_id = ?'; params.push(String(req.query.estacion)); }
  const [filas] = await pool().query(
    `SELECT t.id, t.estacion_id, e.nombre AS estacion, t.titulo, t.tipo, t.copias, t.estado, t.mensaje, t.creado_por_nombre, t.creado_en, t.actualizado_en
     FROM impresion_trabajos t LEFT JOIN impresion_estaciones e ON e.id = t.estacion_id ${where} ORDER BY t.id DESC LIMIT ${limite}`, params);
  res.json({ ok: true, trabajos: filas });
}));

module.exports = router;
module.exports.rutaPermitida = rutaPermitida;          // para las pruebas (tests/impresion.test.js)
