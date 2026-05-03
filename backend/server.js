require('dotenv').config({ path: __dirname + '/.env' });

const express = require('express');
const cors = require('cors');
const app = express();

app.use(cors());
app.use(express.json());
app.use(express.urlencoded({ extended: true }));

// IMPORTAR RUTAS
app.use('/ventas', require('./routes/ventas'));
app.use('/', require('./routes/productos'));
app.use('/lotes', require('./routes/lotes'));
app.use('/reportes', require('./routes/reportes'));
app.use('/inventario', require('./routes/inventario'));
app.use('/clientes', require('./routes/clientes'));
app.use('/stock', require('./routes/stock'));
app.use('/facturas_fianza', require('./routes/facturas_fianza'));
app.use('/imprimir_pdf_fianza', require('./routes/imprimir_pdf_fianza'));
app.use('/facturas_cancelar', require('./routes/facturas_cancelar'));

app.listen(process.env.PORT || 3000, () => {
  console.log("Servidor corriendo");
});