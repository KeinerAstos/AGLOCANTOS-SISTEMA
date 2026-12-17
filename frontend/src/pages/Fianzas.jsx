import { apiFetch } from "../api/client.js";
import PuntoVenta from "../components/PuntoVenta.jsx";

// Venta a crédito: el mismo punto de venta de Ventas diarias (components/PuntoVenta.jsx) con un solo modo.
// Pide número de factura y cliente; se puede vender aunque el lote quede en negativo (lo permite el servidor).

async function leerJsonSeguro(response) {
  try {
    return await response.json();
  } catch {
    return null;
  }
}

const MODO_CREDITO = {
  id: "credito",
  etiqueta: "Venta a crédito",
  icono: "tarjeta",
  tituloTicket: "Factura a crédito",
  textoCobrar: "Registrar a crédito",
  productosUrl: (q) => `/facturas_fianza/search_producto?q=${encodeURIComponent(q)}`,
  lotesUrl: (id) => `/facturas_fianza/lotes/${id}`,
  clientesUrl: (q) => `/clientes/search_cliente?q=${encodeURIComponent(q)}`,
  pideFactura: true,
  permiteNegativo: true,
  // como antes: el despiece se asocia también al número escrito (sirve para adjuntarlo a una factura existente)
  despiece: { documentoTipo: "VENTA_CREDITO", titulo: "Despiece para venta a crédito", conNumeroEscrito: true },
  pdfComprobante: (id) => `/imprimir_pdf_fianza/fianza/pdf/${encodeURIComponent(id)}`,
  nombreComprobante: (id, conPiezas) => (conPiezas ? `venta_credito_${id}_con_piezas.pdf` : `venta_credito_${id}.pdf`),
  nombreOrden: (id) => `orden_corte_credito_${id}.pdf`,
  registrar: async ({ lineas, fecha, idFactura, cliente }) => {
    const response = await apiFetch(`/facturas_fianza/fianza`, {
      method: "POST",
      body: JSON.stringify({
        id_factura: idFactura,
        fecha_venta: fecha,
        id_cliente: Number(cliente.id_cliente),
        productos: lineas.map((l) => ({
          id_producto: Number(l.id_producto),
          id_lote: Number(l.id_lote),
          cantidad: Number(l.cantidad),
          precio_venta: Number(l.precio),
        })),
      }),
    });
    const data = await leerJsonSeguro(response);
    if (!response.ok || data?.success === false) {
      return { ok: false, mensaje: data?.message || data?.error || "No se pudo guardar la factura a crédito" };
    }
    return { ok: true, idFactura: data?.id_factura || idFactura, mensaje: data?.message || "Factura a crédito registrada correctamente" };
  },
};

const MODOS = [MODO_CREDITO];

function Fianzas() {
  return <PuntoVenta modos={MODOS} />;
}

export default Fianzas;
