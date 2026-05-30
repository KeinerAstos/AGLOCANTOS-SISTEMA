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
  'https://str-app.azurewebsites.net',
  'https://str-app-fnc5fmemfwc3dfca.mexicocentral-01.azurewebsites.net',
  ...String(process.env.CORS_ORIGINS || '')
    .split(',')
    .map((origin) => origin.trim().replace(/\/$/, ''))
    .filter(Boolean),
];

console.log('🌐 CORS permitidos:', allowedOrigins);

app.use(
  cors({
    origin: function (origin, callback) {
      if (!origin) {
        return callback(null, true);
      }

      const originNormalizado = origin.trim().replace(/\/$/, '');

      if (allowedOrigins.includes(originNormalizado)) {
        return callback(null, true);
      }

      return callback(new Error(`Origen no permitido por CORS: ${origin}`));
    },
    methods: ['GET', 'POST', 'PUT', 'PATCH', 'DELETE', 'OPTIONS'],
    allowedHeaders: ['Content-Type', 'Authorization'],
    credentials: true,
  })
);

app.use(express.json());
app.use(express.urlencoded({ extended: true }));

// ===============================
// RUTAS PÚBLICAS
// ===============================
app.use('/auth', require('./routes/auth'));

// PDFs públicos temporalmente porque window.open() no envía Authorization Bearer
app.use('/imprimir_pdf_fianza', require('./routes/imprimir_pdf_fianza'));

// ===============================
// RUTAS PRIVADAS
// ===============================
app.use('/ventas', authMiddleware, require('./routes/ventas'));
app.use('/productos', authMiddleware, require('./routes/productos'));
app.use('/lotes', authMiddleware, require('./routes/lotes'));
app.use('/reportes', authMiddleware, require('./routes/reportes'));
app.use('/inventario', authMiddleware, require('./routes/inventario'));
app.use('/clientes', authMiddleware, require('./routes/clientes'));
app.use('/stock', authMiddleware, require('./routes/stock'));
app.use('/facturas_fianza', authMiddleware, require('./routes/facturas_fianza'));
app.use('/facturas_cancelar', authMiddleware, require('./routes/facturas_cancelar'));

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