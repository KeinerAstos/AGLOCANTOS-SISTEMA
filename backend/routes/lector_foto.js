// Puente hacia el microservicio Trazo Lector (fotos de listas manuscritas -> piezas).
// Variables de entorno: LECTOR_URL (por defecto http://localhost:8000) y LECTOR_CLAVE (opcional, cabecera X-API-Key).
const express = require('express');
const multer = require('multer');

const router = express.Router();
const upload = multer({ storage: multer.memoryStorage(), limits: { fileSize: 25 * 1024 * 1024 } });

const baseUrl = () => String(process.env.LECTOR_URL || 'http://localhost:8000').replace(/\/$/, '');

function cabeceras(extra = {}) {
  const headers = { ...extra };
  if (process.env.LECTOR_CLAVE) headers['X-API-Key'] = process.env.LECTOR_CLAVE;
  return headers;
}

async function llamar(res, path, options = {}) {
  try {
    const respuesta = await fetch(`${baseUrl()}${path}`, { ...options, signal: AbortSignal.timeout(120000) });
    return respuesta;
  } catch (error) {
    res.status(503).json({
      ok: false,
      message: 'El lector de fotos no responde. Inicia el servicio Trazo Lector (iniciar_servicio.bat) y vuelve a intentar.',
      detalle: error.message,
    });
    return null;
  }
}

router.get('/salud', async (req, res) => {
  const r = await llamar(res, '/salud', { headers: cabeceras() });
  if (!r) return;
  res.status(r.status).json({ ok: r.ok, ...(await r.json().catch(() => ({}))) });
});

router.post('/leer', upload.single('foto'), async (req, res) => {
  if (!req.file) return res.status(400).json({ ok: false, message: 'Adjunta una foto de la lista.' });
  const form = new FormData();
  form.append('foto', new Blob([req.file.buffer], { type: req.file.mimetype || 'image/jpeg' }), req.file.originalname || 'foto.jpg');
  form.append('rotacion', String(Number(req.body?.rotacion) || 0));
  const r = await llamar(res, '/leer', { method: 'POST', body: form, headers: cabeceras() });
  if (!r) return;
  const data = await r.json().catch(() => ({}));
  if (!r.ok) return res.status(r.status).json({ ok: false, message: data.detail || 'No se pudo leer la foto.' });
  res.json({ ok: true, ...data });
});

router.get('/recorte/:id/:archivo', async (req, res) => {
  const r = await llamar(res, `/recorte/${encodeURIComponent(req.params.id)}/${encodeURIComponent(req.params.archivo)}`, { headers: cabeceras() });
  if (!r) return;
  if (!r.ok) return res.status(r.status).end();
  res.set('Content-Type', r.headers.get('content-type') || 'image/png').set('Cache-Control', 'private, max-age=3600');
  res.send(Buffer.from(await r.arrayBuffer()));
});

router.post('/correcciones/:id', express.json({ limit: '2mb' }), async (req, res) => {
  const r = await llamar(res, `/correcciones/${encodeURIComponent(req.params.id)}`, {
    method: 'POST',
    headers: cabeceras({ 'Content-Type': 'application/json' }),
    body: JSON.stringify({ filas: req.body?.filas || [] }),
  });
  if (!r) return;
  const data = await r.json().catch(() => ({}));
  res.status(r.status).json({ ok: r.ok, ...data });
});

router.get('/exportar/:id', async (req, res) => {
  const qs = new URLSearchParams({
    unidad: String(req.query.unidad || 'cm'),
    tipo_canto: String(req.query.tipo_canto || 'FLEXIBLE'),
    veta: String(req.query.veta || 'LIBRE'),
  });
  const r = await llamar(res, `/exportar/${encodeURIComponent(req.params.id)}?${qs}`, { headers: cabeceras() });
  if (!r) return;
  const data = await r.json().catch(() => ({}));
  res.status(r.status).json({ ok: r.ok, ...data });
});

module.exports = router;
