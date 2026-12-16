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
  const query = String(req.query.q || "").trim().toLowerCase();
  const like = `%${query}%`;

  const sql = `
    SELECT 
      id_cliente,
      nombre,
      direccion,
      telefono
    FROM clientes
    WHERE LOWER(nombre) LIKE ?
    ORDER BY nombre ASC
    LIMIT 10
  `;

  db.query(sql, [like], (err, result) => {
    if (err) {
      console.error("❌ Error buscando clientes:", err);
      return res.status(500).json({
        ok: false,
        success: false,
        message: "Error buscando clientes",
        error: err.sqlMessage || err.message
      });
    }

    return res.json(result);
  });
});


/* ======================================================
   BUSCAR PRODUCTOS
   GET /facturas_cancelar/productos?q=
====================================================== */
router.get("/productos", (req, res) => {
  const query = String(req.query.q || "").trim().toLowerCase();
  const like = `%${query}%`;

  const sql = `
    SELECT
      i.id_producto,
      i.nombre,
      COUNT(l.id_lote) AS cantidad_lotes,
      COALESCE(SUM(l.cantidad_actual), 0) AS stock
    FROM inventario AS i
    INNER JOIN lotes AS l
      ON l.id_producto = i.id_producto
    WHERE
      LOWER(i.nombre) LIKE ?
      OR CAST(i.id_producto AS CHAR) LIKE ?
    GROUP BY
      i.id_producto,
      i.nombre
    ORDER BY
      i.nombre ASC,
      i.id_producto ASC
    LIMIT 10
  `;

  db.query(sql, [like, like], (err, result) => {
    if (err) {
      console.error("❌ Error buscando productos:", err);
      return res.status(500).json({
        ok: false,
        success: false,
        message: "Error buscando productos",
        error: err.sqlMessage || err.message
      });
    }

    return res.json(result);
  });
});


/* ======================================================
   OBTENER LOTES POR PRODUCTO
   GET /facturas_cancelar/lotes/:id_producto
====================================================== */
router.get("/lotes/:id_producto", (req, res) => {
  const idProducto = Number(req.params.id_producto);

  if (!idProducto || Number.isNaN(idProducto)) {
    return res.status(400).json({
      ok: false,
      success: false,
      message: "ID de producto inválido"
    });
  }

  const sql = `
    SELECT 
      id_lote,
      precio_compra,
      cantidad_actual,
      DATE_FORMAT(fecha_ingreso, '%Y-%m-%d') AS fecha_ingreso
    FROM lotes
    WHERE id_producto = ?
    ORDER BY fecha_ingreso DESC, id_lote DESC
  `;

  db.query(sql, [idProducto], (err, result) => {
    if (err) {
      console.error("❌ Error obteniendo lotes:", err);
      return res.status(500).json({
        ok: false,
        success: false,
        message: "Error obteniendo lotes",
        error: err.sqlMessage || err.message
      });
    }

    return res.json(result);
  });
});


/* ======================================================
   INSERTAR FACTURA CANCELADA
   POST /facturas_cancelar
====================================================== */
router.post("/", (req, res) => {
  console.log("📥 BODY FACTURA CANCELAR:", req.body);

  const {
    id_factura,
    fecha_cancelacion,
    id_cliente,
    productos
  } = req.body;

  if (!id_factura || !fecha_cancelacion || !id_cliente) {
    return res.status(400).json({
      ok: false,
      success: false,
      message: "Faltan datos principales de la factura",
      recibido: req.body
    });
  }

  if (!Array.isArray(productos) || productos.length === 0) {
    return res.status(400).json({
      ok: false,
      success: false,
      message: "No hay productos en la factura"
    });
  }

  const idFactura = Number(id_factura);
  const idCliente = Number(id_cliente);

  if (!idFactura || Number.isNaN(idFactura)) {
    return res.status(400).json({
      ok: false,
      success: false,
      message: "Número de factura inválido"
    });
  }

  if (!idCliente || Number.isNaN(idCliente)) {
    return res.status(400).json({
      ok: false,
      success: false,
      message: "Cliente inválido"
    });
  }

  for (let i = 0; i < productos.length; i++) {
    const p = productos[i];

    const idProducto = Number(p.id_producto);
    const idLote = Number(p.id_lote);
    const cantidad = Number(p.cantidad);
    const precioVenta = Number(p.precio_venta);

    if (!idProducto || !idLote || !cantidad || !precioVenta) {
      return res.status(400).json({
        ok: false,
        success: false,
        message: `Datos incompletos en el producto ${i + 1}`,
        producto: p
      });
    }

    if (
      Number.isNaN(idProducto) ||
      Number.isNaN(idLote) ||
      Number.isNaN(cantidad) ||
      Number.isNaN(precioVenta)
    ) {
      return res.status(400).json({
        ok: false,
        success: false,
        message: `Datos numéricos inválidos en el producto ${i + 1}`,
        producto: p
      });
    }

    if (cantidad <= 0 || precioVenta <= 0) {
      return res.status(400).json({
        ok: false,
        success: false,
        message: `Cantidad o precio inválido en el producto ${i + 1}`,
        producto: p
      });
    }
  }

  db.getConnection((err, connection) => {
    if (err) {
      console.error("❌ Error obteniendo conexión:", err);
      return res.status(500).json({
        ok: false,
        success: false,
        message: "Error conectando con la base de datos",
        error: err.sqlMessage || err.message
      });
    }

    connection.beginTransaction((err) => {
      if (err) {
        connection.release();
        console.error("❌ Error iniciando transacción:", err);
        return res.status(500).json({
          ok: false,
          success: false,
          message: "Error iniciando transacción",
          error: err.sqlMessage || err.message
        });
      }

      const sqlValidarFactura = `
        SELECT id_factura
        FROM facturas_c
        WHERE id_factura = ?
        LIMIT 1
      `;

      connection.query(sqlValidarFactura, [idFactura], (err, facturaExistente) => {
        if (err) {
          return rollback("Error validando factura existente", err);
        }

        if (facturaExistente.length > 0) {
          return rollback(`La factura cancelada #${idFactura} ya existe`, null, 409);
        }

        validarLotes(0);
      });

      function validarLotes(index) {
        if (index >= productos.length) {
          return insertarFacturaCancelada();
        }

        const p = productos[index];

        const sqlLote = `
          SELECT 
            id_lote,
            id_producto,
            cantidad_actual
          FROM lotes
          WHERE id_lote = ? AND id_producto = ?
          FOR UPDATE
        `;

        connection.query(
          sqlLote,
          [Number(p.id_lote), Number(p.id_producto)],
          (err, rows) => {
            if (err) {
              return rollback(`Error validando lote del producto ${index + 1}`, err);
            }

            if (!rows || rows.length === 0) {
              return rollback(`El lote del producto ${index + 1} no existe`, null, 400);
            }

            /*
              Si quieres validar stock suficiente, descomenta este bloque.

            const stockActual = Number(rows[0].cantidad_actual);
            const cantidad = Number(p.cantidad);

            if (cantidad > stockActual) {
              return rollback(
                `Stock insuficiente en el producto ${index + 1}. Disponible: ${stockActual}`,
                null,
                400
              );
            }
            */

            validarLotes(index + 1);
          }
        );
      }

      function insertarFacturaCancelada() {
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
          idFactura,
          Number(p.id_producto),
          Number(p.id_lote),
          Number(p.cantidad),
          Number(p.precio_venta),
          fecha_cancelacion,
          idCliente,
          fecha_cancelacion
        ]);

        connection.query(sql, [values], (err, resultInsert) => {
          if (err) {
            return rollback("Error insertando factura cancelada", err);
          }

          /*
            Si esta factura a cancelar debe descontar stock igual que fianza,
            dejamos activado el descuento.
            Si NO quieres que descuente inventario, comenta la línea:
            actualizarStock(0, resultInsert.affectedRows);
            y descomenta:
            finalizar(resultInsert.affectedRows);
          */

          actualizarStock(0, resultInsert.affectedRows);
          // finalizar(resultInsert.affectedRows);
        });
      }

      function actualizarStock(index, registrosInsertados) {
        if (index >= productos.length) {
          return finalizar(registrosInsertados);
        }

        const p = productos[index];

        const sqlUpdateStock = `
          UPDATE lotes
          SET cantidad_actual = cantidad_actual - ?
          WHERE id_lote = ?
        `;

        connection.query(
          sqlUpdateStock,
          [Number(p.cantidad), Number(p.id_lote)],
          (err) => {
            if (err) {
              return rollback(`Error actualizando stock del producto ${index + 1}`, err);
            }

            actualizarStock(index + 1, registrosInsertados);
          }
        );
      }

      function finalizar(registrosInsertados) {
        connection.commit((err) => {
          if (err) {
            return rollback("Error confirmando transacción", err);
          }

          connection.release();

          return res.json({
            ok: true,
            success: true,
            id_factura: idFactura,
            message: `Factura cancelada #${idFactura} guardada correctamente`,
            registros_insertados: registrosInsertados
          });
        });
      }

      function rollback(message, err, statusCode = 500) {
        return connection.rollback(() => {
          connection.release();

          if (err) {
            console.error(`❌ ${message}:`, err);
          }

          return res.status(statusCode).json({
            ok: false,
            success: false,
            message,
            error: err ? (err.sqlMessage || err.message) : null
          });
        });
      }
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
      DATE_FORMAT(fc.fecha_venta, '%Y-%m-%d') AS fecha_venta,
      DATE_FORMAT(fc.fecha_cancelacion, '%Y-%m-%d') AS fecha_cancelacion,
      c.id_cliente,
      c.nombre,
      c.direccion,
      c.telefono
    FROM facturas_c fc
    JOIN clientes c 
      ON c.id_cliente = fc.id_cliente
    WHERE fc.id_factura = ?
    LIMIT 1
  `;

  db.query(sqlFactura, [id_factura], (err, facturaRows) => {
    if (err) {
      console.error("❌ Error consultando factura:", err);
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
      JOIN inventario i 
        ON i.id_producto = fc.id_producto
      WHERE fc.id_factura = ?
    `;

    db.query(sqlProductos, [id_factura], (err, productos) => {
      if (err) {
        console.error("❌ Error consultando productos:", err);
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