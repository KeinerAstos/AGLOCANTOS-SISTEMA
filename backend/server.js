const path = require('path');
require('dotenv').config({ path: path.join(__dirname, '..', '.env') });

const express = require('express');
const cors = require('cors');
const authMiddleware = require('./middlewares/authMiddleware');

const app = express();

const allowedOrigins = [
  'http://localhost:5173',
  'http://127.0.0.1:5173',
  'https://str-app.azurewebsites.net',
  ...String(process.env.CORS_ORIGINS || '')
    .split(',')
    .map(origin => origin.trim().replace(/\/$/, ''))
    .filter(Boolean)
];

console.log('🌐 CORS permitidos:', allowedOrigins);

app.use(cors({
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
  credentials: true
}));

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
// SERVIR FRONTEND REACT
// ===============================
const frontendPath = path.join(__dirname, '..', 'frontend', 'dist');

app.use(express.static(frontendPath));

// Fallback para React Router: /app, /app/ventas, /app/inventario, etc.
app.get(/.*/, (req, res) => {
  res.sendFile(path.join(frontendPath, 'index.html'));
});

app.listen(process.env.PORT || 3000, () => {
  console.log(`Servidor corriendo en puerto ${process.env.PORT || 3000}`);
});