const express = require('express');
const router = express.Router();
const db = require('../config/db');

const { enviarFactura, fechaLarga } = require('../services/pdfFactura');

router.get('/fianza/pdf/:id', (req, res) => {
  const id_factura = req.params.id;

  const sqlFactura = `
    SELECT ff.id_factura, ff.fecha_venta, 
           c.nombre, c.direccion, c.telefono
    FROM facturas_f ff
    JOIN clientes c ON c.id_cliente = ff.id_cliente
    WHERE ff.id_factura = ?
    LIMIT 1
  `;

  const sqlProductos = `
    SELECT i.nombre, ff.cantidad, ff.precio_venta
    FROM facturas_f ff
    JOIN inventario i ON i.id_producto = ff.id_producto
    WHERE ff.id_factura = ?
  `;

  db.query(sqlFactura, [id_factura], (err, facturaRes) => {
    if (err || facturaRes.length === 0) {
      return res.status(404).send("Factura no encontrada");
    }

    const factura = facturaRes[0];

    db.query(sqlProductos, [id_factura], (err, productos) => {
      if (err) return res.status(500).send(err);

      // Mismo formato de factura que la venta facturada (services/pdfFactura.js)
      enviarFactura(res, {
        tipo: 'credito',                       // título y nota salen de Configuración → Datos de la empresa
        titulo: 'VENTA A CRÉDITO',
        numero: factura.id_factura,
        archivo: `credito_${id_factura}.pdf`,
        fechas: [['Fecha de venta', fechaLarga(factura.fecha_venta)]],
        estado: ['CRÉDITO', 'aviso'],
        cliente: { nombre: factura.nombre, direccion: factura.direccion, telefono: factura.telefono },
        condiciones: [
          ['Forma de pago', 'Crédito'],
          ['Productos', String(productos.length)],
          ['Unidades', productos.reduce((s, p) => s + (Number(p.cantidad) || 0), 0).toLocaleString('es-CO')],
        ],
        items: productos.map((p) => ({ descripcion: p.nombre, cantidad: p.cantidad, precio: p.precio_venta })),
        conLote: false,
        etiquetaTotal: 'TOTAL CRÉDITO',
        firmas: ['Firma del vendedor', 'Firma y cédula del cliente (deudor)'],
      }).catch((error) => {
        console.error('[pdf crédito]', error);
        if (!res.headersSent) res.status(500).send('No se pudo generar el PDF');
      });
    });
  });
});

module.exports = router;