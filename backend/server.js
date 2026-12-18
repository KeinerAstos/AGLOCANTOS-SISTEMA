const path = require('path');
require('dotenv').config({ path: path.join(__dirname, '..', '.env') });

const express = require('express');
const cors = require('cors');
const authMiddleware = require('./middlewares/authMiddleware');

const app = express();

// ===============================
// CORS
// ===============================
const allowedOrigins = [
  'http://localhost:5173',
  'http://127.0.0.1:5173',
  'http://localhost:3000',
  'https://str-app.azurewebsites.net',
  'https://str-app-fnc5fmemfwc3dfca.mexicocentral-01.azurewebsites.net',
  ...String(process.env.CORS_ORIGINS || '')
    .split(',')
    .map((origin) => origin.trim().replace(/\/$/, ''))
    .filter(Boolean),
];

console.log('🌐 CORS permitidos:', allowedOrigins);

// Delegate: compara el Origin contra el Host de la petición.
// Esto permite automáticamente cualquier same-origin (incluida la URL
// del túnel de Cloudflare, que cambia cada vez que lo reinicias),
// sin tener que editar la whitelist cada vez.
const corsOptionsDelegate = function (req, callback) {
  const origin = req.header('Origin');
  let allow = true;

  if (origin) {
    const originHost = origin.replace(/^https?:\/\//, '').replace(/\/$/, '');
    const requestHost = req.headers.host;
    const originNormalizado = origin.trim().replace(/\/$/, '');

    allow = originHost === requestHost || allowedOrigins.includes(originNormalizado);

    if (!allow) {
      console.log(`❌ Origen no permitido: ${origin} (host de la petición: ${requestHost})`);
    }
  }

  callback(null, {
    origin: allow,
    methods: ['GET', 'POST', 'PUT', 'PATCH', 'DELETE', 'OPTIONS'],
    allowedHeaders: ['Content-Type', 'Authorization'],
    credentials: true,
  });
};

app.use(cors(corsOptionsDelegate));

app.use(express.json());
app.use(express.urlencoded({ extended: true }));

// ===============================
// RUTAS PÚBLICAS
// ===============================
app.use('/auth', require('./routes/auth'));

// Catalogo publico de muebles: no requiere autenticacion.
app.use('/catalogo-publico', require('./routes/catalogo_publico'));

// Fotografias publicas del catalogo.
app.use(
  '/catalogo-media',
  express.static(path.join(__dirname, 'storage', 'catalogo'), {
    fallthrough: false,
    maxAge: '7d',
  })
);

// El comprobante de crédito era público ("window.open() no envía Bearer") y cualquiera podía ver los datos de un
// cliente cambiando el número en la dirección. Ahora la página lo pide con la sesión (descargarPdfAutenticado /
// abrirPdfAutenticado / impresión en red), así que va protegido como las demás rutas (más abajo, en RUTAS PRIVADAS).

// ===============================
// RUTAS PRIVADAS
// ===============================
app.use('/imprimir_pdf_fianza', authMiddleware, require('./routes/imprimir_pdf_fianza'));

// MULTI-WAREHOUSE ROUTES START
// Compatibility routes must be mounted before the legacy routes.
app.use('/ventas', authMiddleware, require('./routes/ventas_bodegas'));
app.use('/facturas_cancelar', authMiddleware, require('./routes/facturas_cancelar_bodegas'));
app.use('/facturas_fianza', authMiddleware, require('./routes/facturas_fianza_bodegas'));
app.use('/inventario', authMiddleware, require('./routes/inventario_bodegas'));

app.use('/bodegas', authMiddleware, require('./routes/bodegas'));
app.use('/traslados', authMiddleware, require('./routes/traslados'));

// INVESTMENT MODULE ROUTE START
app.use('/inversiones', authMiddleware, require('./routes/inversiones'));
// INVESTMENT MODULE ROUTE END
// MULTI-WAREHOUSE ROUTES END

app.use('/ventas', authMiddleware, require('./routes/ventas'));
app.use('/productos', authMiddleware, require('./routes/productos'));
app.use('/lotes', authMiddleware, require('./routes/lotes'));
app.use('/reportes', authMiddleware, require('./routes/reportes'));
app.use('/catalogo-admin', authMiddleware, require('./routes/catalogo_admin'));
app.use('/ventas-operacion', authMiddleware, require('./routes/ventas_operacion'));
app.use('/produccion/lector', authMiddleware, require('./routes/lector_foto'));
app.use('/configuracion', authMiddleware, require('./routes/configuracion'));
app.use('/impresion', authMiddleware, require('./routes/impresion'));
app.use('/produccion/despieces', authMiddleware, require('./routes/produccion_despieces'));
app.use('/inventario', authMiddleware, require('./routes/inventario'));
app.use('/clientes', authMiddleware, require('./routes/clientes'));
app.use('/stock', authMiddleware, require('./routes/stock'));
app.use('/facturas_fianza', authMiddleware, require('./routes/facturas_fianza'));
app.use('/facturas_cancelar', authMiddleware, require('./routes/facturas_cancelar'));
app.use('/facturas_historial', authMiddleware, require('./routes/facturas_historial'));
app.use('/despieces', authMiddleware, require('./routes/despieces'));

// ===============================
// SERVIR FRONTEND REACT / VITE
// ===============================
const frontendPath = path.join(__dirname, '..', 'frontend', 'dist');
const assetsPath = path.join(frontendPath, 'assets');

console.log('📁 Frontend path:', frontendPath);
console.log('📁 Assets path:', assetsPath);

// Servir assets generados por Vite:
// /assets/index-xxxx.js
// /assets/index-xxxx.css
// /assets/imagenes, fuentes, etc.
app.use(
  '/assets',
  express.static(assetsPath, {
    fallthrough: false,
    immutable: true,
    maxAge: '1y',
  })
);

// Servir archivos raíz del build:
// index.html, favicon.svg, vite.svg, etc.
app.use(express.static(frontendPath));

// Si un asset no existe, NO devolver index.html.
// Esto evita el error MIME type text/html para CSS/JS.
app.get(/^\/assets\/.*$/, (req, res) => {
  return res.status(404).send('Asset no encontrado');
});

// Fallback SOLO para React Router:
// /app
// /app/ventas
// /app/inventario
// /app/reportes
// etc.
app.get(/.*/, (req, res) => {
  res.sendFile(path.join(frontendPath, 'index.html'), (err) => {
    if (err) {
      console.error('❌ Error sirviendo React:', err);
      return res.status(500).send('Error cargando frontend React');
    }
  });
});

// ===============================
// INICIAR SERVIDOR
// ===============================
const PORT = process.env.PORT || 3000;

app.listen(PORT, () => {
  console.log(`Servidor corriendo en puerto ${PORT}`);
});