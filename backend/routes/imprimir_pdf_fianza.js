const express = require('express');
const router = express.Router();
const db = require('../config/db');

const PDFDocument = require('pdfkit');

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

      // 📄 Crear PDF
      const doc = new PDFDocument({ margin: 40 });

      res.setHeader('Content-Type', 'application/pdf');
      res.setHeader(
        'Content-Disposition',
        `inline; filename=fianza_${id_factura}.pdf`
      );

      doc.pipe(res);

      // 🧾 ENCABEZADO
      doc.fontSize(14).text('AGLO CANTOS', { align: 'center' });
      doc.fontSize(10).text('Dirección: Calle 51 Sur #16A - 37', { align: 'center' });
      doc.text('Teléfono: 311 492 8797', { align: 'center' });

      doc.moveDown();

      doc.fontSize(12).text(`COMPROBANTE FIANZA`, { align: 'right' });
      doc.text(`No: ${factura.id_factura}`, { align: 'right' });
      doc.text(`Fecha: ${factura.fecha_venta}`, { align: 'right' });

      doc.moveDown();

      // 👤 CLIENTE
      doc.fontSize(11).text('DATOS DEL CLIENTE');
      doc.fontSize(10);
      doc.text(`Nombre: ${factura.nombre}`);
      doc.text(`Dirección: ${factura.direccion}`);
      doc.text(`Teléfono: ${factura.telefono}`);

      doc.moveDown();

      // 📦 TABLA
      doc.fontSize(10).text('Descripción', 40, doc.y, { continued: true });
      doc.text('Cant', 250, doc.y, { continued: true });
      doc.text('V. Unit', 300, doc.y, { continued: true });
      doc.text('Total', 380, doc.y);

      doc.moveDown();

      let totalGeneral = 0;

      productos.forEach(p => {
        const total = p.cantidad * p.precio_venta;
        totalGeneral += total;

        doc.text(p.nombre, 40, doc.y, { continued: true });
        doc.text(p.cantidad.toString(), 250, doc.y, { continued: true });
        doc.text(
          Number(p.precio_venta).toLocaleString('es-CO'),
          300,
          doc.y,
          { continued: true }
        );
        doc.text(
          total.toLocaleString('es-CO'),
          380,
          doc.y
        );
      });

      doc.moveDown();

      // 💰 TOTAL
      doc.fontSize(12).text(
        `TOTAL FIANZA: ${totalGeneral.toLocaleString('es-CO')}`,
        { align: 'right' }
      );

      doc.moveDown(2);

      // ✍️ FIRMAS
      doc.fontSize(10);
      doc.text('Firma Cliente: _________________________');
      doc.text('Firma Vendedor: _______________________');

      doc.moveDown();

      doc.fontSize(8).text(
        'Comprobante generado por sistema. No responsable de IVA.',
        { align: 'center' }
      );

      doc.end();
    });
  });
});

module.exports = router;