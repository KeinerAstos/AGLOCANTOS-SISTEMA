require('dotenv').config();
const express = require('express');
const cors = require('cors');
const app = express();
const path = require('path');

app.use(cors());
app.use(express.json());
app.use(express.urlencoded({ extended: true }));

// 🔹 RUTAS API
app.use('/ventas', require('./routes/ventas'));
app.use('/productos', require('./routes/productos'));
app.use('/lotes', require('./routes/lotes'));
app.use('/reportes', require('./routes/reportes'));
app.use('/inventario', require('./routes/inventario'));
app.use('/clientes', require('./routes/clientes'));
app.use('/stock', require('./routes/stock'));
app.use('/facturas_fianza', require('./routes/facturas_fianza'));
app.use('/imprimir_pdf_fianza', require('./routes/imprimir_pdf_fianza'));
app.use('/facturas_cancelar', require('./routes/facturas_cancelar'));
app.use('/auth', require('./routes/auth'));

// 🔹 SERVIR FRONTEND (DESPUÉS)
app.use(express.static(path.join(__dirname, '..')));

// 🔹 RUTA DEFAULT
app.get('/', (req, res) => {
  res.sendFile(path.join(__dirname, '..', 'index.html'));
});

app.listen(process.env.PORT || 3000, () => {
  console.log("Servidor corriendo");
});