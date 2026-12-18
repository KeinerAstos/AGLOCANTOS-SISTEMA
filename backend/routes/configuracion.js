// Configuración del sistema: datos de la empresa para facturas y comprobantes.
//   GET  /configuracion/empresa                 -> datos actuales
//   PUT  /configuracion/empresa                 -> guardar (solo rol admin)
//   GET  /configuracion/empresa/factura-ejemplo -> PDF de muestra con esos datos (no toca ventas reales)
const express = require('express');
const { leerEmpresa, guardarEmpresa } = require('../services/empresaConfig');
const { enviarFactura, fechaLarga } = require('../services/pdfFactura');

const router = express.Router();

router.get('/empresa', async (req, res) => {
  res.json({ ok: true, empresa: await leerEmpresa() });
});

router.put('/empresa', express.json({ limit: '64kb' }), async (req, res) => {
  if (req.user?.rol && req.user.rol !== 'admin') {
    return res.status(403).json({ ok: false, message: 'Solo un administrador puede cambiar los datos de la empresa.' });
  }
  try {
    res.json({ ok: true, empresa: await guardarEmpresa(req.body || {}) });
  } catch (error) {
    res.status(error.status || 500).json({ ok: false, message: error.message });
  }
});

router.get('/empresa/factura-ejemplo', async (req, res) => {
  const empresa = await leerEmpresa();
  const credito = req.query.tipo === 'credito';
  const hoy = new Date();
  await enviarFactura(res, {
    tipo: credito ? 'credito' : 'venta',
    titulo: credito ? empresa.titulo_credito : empresa.titulo_factura,
    numero: 'MUESTRA',
    archivo: 'factura_muestra.pdf',
    fechas: credito ? [['Fecha de venta', fechaLarga(hoy)]] : [['Fecha de venta', fechaLarga(hoy)], ['Fecha de pago', fechaLarga(hoy)]],
    estado: credito ? ['CRÉDITO', 'aviso'] : ['PAGADA', 'ok'],
    cliente: { nombre: 'Cliente de ejemplo', id: 1, direccion: 'Dirección del cliente', telefono: '300 000 0000' },
    condiciones: [['Forma de pago', credito ? 'Crédito' : 'Contado'], ['Productos', '3'], ['Unidades', '27']],
    items: [
      { descripcion: 'Tablero melamina blanca 15 mm 2440 × 1830', lote: 101, cantidad: 2, precio: 231500 },
      { descripcion: 'Canto PVC blanco 22 mm (metro)', lote: 102, cantidad: 20, precio: 2900 },
      { descripcion: 'Bisagra cazoleta 35 mm', lote: 103, cantidad: 5, precio: 7500 },
    ],
    conLote: !credito,
    etiquetaTotal: credito ? 'TOTAL CRÉDITO' : 'TOTAL A PAGAR',
    nota: credito ? empresa.nota_credito : empresa.nota_factura,
    firmas: credito ? ['Firma del vendedor', 'Firma y cédula del cliente (deudor)'] : undefined,
    empresa,
  });
});

module.exports = router;
