const express = require("express");
const router = express.Router();
const db = require("../config/db");
const PDFDocument = require("pdfkit");
const path = require("path");
const fs = require("fs");

/* ======================================================
   BUSCAR CLIENTES
   GET /facturas_cancelar/clientes?q=
====================================================== */
router.get("/clientes", (req, res) => {
  const query = req.query.q || "";
  const like = `%${query.toLowerCase()}%`;

  const sql = `
    SELECT 
      id_cliente,
      nombre,
      direccion
    FROM clientes
    WHERE LOWER(nombre) LIKE ?
    LIMIT 10
  `;

  db.query(sql, [like], (err, result) => {
    if (err) {
      console.error("Error buscando clientes:", err);
      return res.status(500).json({
        error: "Error buscando clientes",
        detail: err.sqlMessage,
      });
    }

    res.json(result);
  });
});

/* ======================================================
   BUSCAR PRODUCTOS
   GET /facturas_cancelar/productos?q=
====================================================== */
router.get("/productos", (req, res) => {
  const query = req.query.q || "";
  const like = `%${query.toLowerCase()}%`;

  const sql = `
    SELECT 
      l.id_lote,
      l.id_producto,
      i.nombre,
      l.precio_compra,
      l.cantidad_actual AS stock
    FROM lotes AS l
    JOIN inventario AS i ON l.id_producto = i.id_producto
    WHERE 
      LOWER(i.nombre) LIKE ?
      OR CAST(l.id_producto AS CHAR) LIKE ?
    ORDER BY l.cantidad_actual DESC, l.id_lote ASC
    LIMIT 10
  `;

  db.query(sql, [like, like], (err, result) => {
    if (err) {
      console.error("Error buscando productos:", err);
      return res.status(500).json({
        error: "Error buscando productos",
        detail: err.sqlMessage,
      });
    }

    res.json(result);
  });
});

/* ======================================================
   OBTENER LOTES POR PRODUCTO
   GET /facturas_cancelar/lotes/:id_producto
====================================================== */
router.get("/lotes/:id_producto", (req, res) => {
  const id_producto = req.params.id_producto;

  const sql = `
    SELECT 
      id_lote,
      precio_compra,
      cantidad_actual,
      fecha_ingreso
    FROM lotes
    WHERE id_producto = ?
    ORDER BY fecha_ingreso DESC
  `;

  db.query(sql, [id_producto], (err, result) => {
    if (err) {
      console.error("Error obteniendo lotes:", err);
      return res.status(500).json({
        error: "Error obteniendo lotes",
        detail: err.sqlMessage,
      });
    }

    res.json(result);
  });
});

/* ======================================================
   INSERTAR FACTURA CANCELADA
   POST /facturas_cancelar
====================================================== */
router.post("/", (req, res) => {
  const {
    id_factura,
    fecha_cancelacion,
    id_cliente,
    productos,
  } = req.body;

  if (!id_factura || !fecha_cancelacion || !id_cliente) {
    return res.status(400).json({
      ok: false,
      error: "Faltan datos principales de la factura",
    });
  }

  if (!Array.isArray(productos) || productos.length === 0) {
    return res.status(400).json({
      ok: false,
      error: "No hay productos en la factura",
    });
  }

  for (let i = 0; i < productos.length; i++) {
    const p = productos[i];

    if (!p.id_producto || !p.id_lote || !p.cantidad || !p.precio_venta) {
      return res.status(400).json({
        ok: false,
        error: `Datos incompletos en el producto ${i + 1}`,
      });
    }

    if (Number(p.cantidad) <= 0 || Number(p.precio_venta) <= 0) {
      return res.status(400).json({
        ok: false,
        error: `Valores inválidos en el producto ${i + 1}`,
      });
    }
  }

  db.beginTransaction((err) => {
    if (err) {
      console.error("Error iniciando transacción:", err);
      return res.status(500).json({
        ok: false,
        error: "Error iniciando transacción",
      });
    }

    const sql = `
      INSERT INTO facturas_c
      (
        id_factura,
        id_producto,
        id_lote,
        cantidad,
        precio_venta,
        fecha_venta,
        id_cliente,
        fecha_cancelacion
      )
      VALUES ?
    `;

    const values = productos.map((p) => [
      Number(id_factura),
      Number(p.id_producto),
      Number(p.id_lote),
      Number(p.cantidad),
      Number(p.precio_venta),
      fecha_cancelacion,
      Number(id_cliente),
      fecha_cancelacion,
    ]);

    db.query(sql, [values], (err) => {
      if (err) {
        return db.rollback(() => {
          console.error("Error insertando factura cancelada:", err);
          res.status(500).json({
            ok: false,
            error: "Error insertando factura cancelada",
            detail: err.sqlMessage,
          });
        });
      }

      db.commit((err) => {
        if (err) {
          return db.rollback(() => {
            console.error("Error confirmando transacción:", err);
            res.status(500).json({
              ok: false,
              error: "Error confirmando transacción",
            });
          });
        }

        res.json({
          ok: true,
          id_factura: Number(id_factura),
          message: `Factura cancelada #${id_factura} guardada correctamente`,
        });
      });
    });
  });
});

/* ======================================================
   GENERAR PDF
   GET /facturas_cancelar/pdf/:id
====================================================== */
router.get("/pdf/:id", (req, res) => {
  const id_factura = req.params.id;

  const sqlFactura = `
    SELECT 
      fc.id_factura,
      fc.fecha_venta,
      fc.fecha_cancelacion,
      c.id_cliente,
      c.nombre,
      c.direccion,
      c.telefono
    FROM facturas_c fc
    JOIN clientes c ON c.id_cliente = fc.id_cliente
    WHERE fc.id_factura = ?
    LIMIT 1
  `;

  db.query(sqlFactura, [id_factura], (err, facturaRows) => {
    if (err) {
      console.error("Error consultando factura:", err);
      return res.status(500).send("Error consultando factura");
    }

    if (!facturaRows.length) {
      return res.status(404).send("Factura no encontrada");
    }

    const factura = facturaRows[0];

    const sqlProductos = `
      SELECT 
        i.nombre,
        fc.cantidad,
        fc.precio_venta,
        fc.id_lote
      FROM facturas_c fc
      JOIN inventario i ON i.id_producto = fc.id_producto
      WHERE fc.id_factura = ?
    `;

    db.query(sqlProductos, [id_factura], (err, productos) => {
      if (err) {
        console.error("Error consultando productos:", err);
        return res.status(500).send("Error consultando productos");
      }

      const doc = new PDFDocument({
        size: "A4",
        margin: 40,
      });

      res.setHeader("Content-Type", "application/pdf");
      res.setHeader(
        "Content-Disposition",
        `inline; filename=factura_cancelada_${id_factura}.pdf`
      );

      doc.pipe(res);

      const logoPathJpg = path.join(__dirname, "../../imagenes/logo.jpg");
      const logoPathPng = path.join(__dirname, "../../imagenes/logo.png");

      if (fs.existsSync(logoPathJpg)) {
        doc.image(logoPathJpg, 40, 30, { width: 90 });
      } else if (fs.existsSync(logoPathPng)) {
        doc.image(logoPathPng, 40, 30, { width: 90 });
      }

      doc.fontSize(14).text("AGLO CANTOS", 150, 35);
      doc.fontSize(9).text("Factura a Cancelar", 150, 55);
      doc.text("Sistema de facturación", 150, 70);

      doc.rect(390, 30, 160, 75).stroke();
      doc.fontSize(12).text("COMPROBANTE", 405, 42, {
        width: 130,
        align: "center",
      });
      doc.fontSize(9).text(`No. ${factura.id_factura}`, 405, 65, {
        width: 130,
        align: "center",
      });
      doc.text(`Fecha: ${factura.fecha_cancelacion}`, 405, 82, {
        width: 130,
        align: "center",
      });

      doc.fontSize(11).text("DATOS DEL CLIENTE", 40, 135);
      doc.fontSize(9);
      doc.text(`Cliente: ${factura.nombre}`, 40, 155);
      doc.text(`ID Cliente: ${factura.id_cliente}`, 40, 171);
      doc.text(`Dirección: ${factura.direccion || ""}`, 40, 187);
      doc.text(`Teléfono: ${factura.telefono || ""}`, 40, 203);

      let y = 240;

      doc.moveTo(40, y).lineTo(550, y).stroke();
      y += 10;

      doc.fontSize(9).font("Helvetica-Bold");
      doc.text("Producto", 45, y);
      doc.text("Lote", 250, y);
      doc.text("Cant.", 310, y);
      doc.text("V. Unitario", 370, y);
      doc.text("Total", 480, y);

      y += 15;
      doc.moveTo(40, y).lineTo(550, y).stroke();
      y += 10;

      let subtotal = 0;

      doc.font("Helvetica").fontSize(9);

      productos.forEach((item) => {
        const cantidad = Number(item.cantidad);
        const precio = Number(item.precio_venta);
        const total = cantidad * precio;
        subtotal += total;

        doc.text(item.nombre, 45, y, { width: 190 });
        doc.text(String(item.id_lote), 250, y);
        doc.text(String(cantidad), 310, y);
        doc.text(precio.toLocaleString("es-CO"), 370, y, {
          width: 80,
          align: "right",
        });
        doc.text(total.toLocaleString("es-CO"), 470, y, {
          width: 80,
          align: "right",
        });

        y += 20;
      });

      doc.moveTo(40, y).lineTo(550, y).stroke();

      y += 25;

      doc.font("Helvetica-Bold").fontSize(11);
      doc.text("TOTAL:", 365, y);
      doc.rect(460, y - 5, 90, 22).stroke();
      doc.text(subtotal.toLocaleString("es-CO"), 465, y, {
        width: 80,
        align: "right",
      });

      y += 60;

      doc.font("Helvetica").fontSize(9);
      doc.text("Firma Cliente: ___________________________", 40, y);
      doc.text("Firma Responsable: ___________________________", 300, y);

      y += 40;

      doc.fontSize(8);
      doc.text("Comprobante generado por el sistema.");
      doc.text("Documento correspondiente a factura a cancelar.");

      doc.end();
    });
  });
});

module.exports = router;