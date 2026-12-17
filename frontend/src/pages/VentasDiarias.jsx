import { useMemo, useState } from "react";
import { apiFetch } from "../api/client.js";
import Icono from "../components/Icono.jsx";
import PuntoVenta from "../components/PuntoVenta.jsx";

// Ventas diarias: punto de venta con dos modos (rápida y facturada) + historial de los últimos días.
// La pantalla de cobro está en components/PuntoVenta.jsx (la comparte Venta a crédito).

function VentasDiarias() {
  // ---------- historial (ventana) ----------
  const [modalAbierto, setModalAbierto] = useState(false);
  const [historialDias, setHistorialDias] = useState([]);
  const [historialPage, setHistorialPage] = useState(1);
  const [historialHasMore, setHistorialHasMore] = useState(false);
  const [historialLoading, setHistorialLoading] = useState(false);
  const [fechaFiltro, setFechaFiltro] = useState("");
  const [toast, setToast] = useState(null);

  // ===============================
  // HELPERS
  // ===============================
  const mostrarToast = (mensaje, tipo = "ok") => {
    setToast({ mensaje, tipo });

    setTimeout(() => {
      setToast(null);
    }, 3200);
  };

  const formatearFechaLocal = (fecha = new Date()) => {
    const anio = fecha.getFullYear();
    const mes = String(fecha.getMonth() + 1).padStart(2, "0");
    const dia = String(fecha.getDate()).padStart(2, "0");

    return `${anio}-${mes}-${dia}`;
  };

  const money = (value) =>
    Number(value || 0).toLocaleString("es-CO", {
      style: "currency",
      currency: "COP",
      maximumFractionDigits: 0,
    });

  const leerJsonSeguro = async (response) => {
    try {
      return await response.json();
    } catch {
      return null;
    }
  };

  const normalizarFecha = (fecha) => {
    if (!fecha) return "Sin fecha";

    if (fecha instanceof Date) {
      return formatearFechaLocal(fecha);
    }

    return String(fecha).split("T")[0];
  };

  const calcularTotalVenta = (venta) => {
    const totalBackend = Number(venta.total_venta);

    if (!Number.isNaN(totalBackend) && totalBackend > 0) {
      return totalBackend;
    }

    return Number(venta.cantidad_venta || 0) * Number(venta.precio_venta || 0);
  };

  // ===============================
  // HISTORIAL VENTA RÁPIDA
  // ===============================
  const normalizarRespuestaHistorial = (data) => {
    if (Array.isArray(data?.dias)) {
      return {
        dias: data.dias.map((dia) => ({
          fecha: normalizarFecha(dia.fecha || dia.fecha_dia),
          cantidad_ventas: Number(
            dia.cantidad_ventas ||
            dia.total_ventas ||
            dia.ventas?.length ||
            0
          ),
          total_dia: Number(dia.total_dia || dia.total || 0),
          ventas: Array.isArray(dia.ventas) ? dia.ventas : [],
        })),
        hasMore: Boolean(data.hasMore),
      };
    }

    if (Array.isArray(data)) {
      const agrupado = data.reduce((acc, venta) => {
        const fecha = normalizarFecha(
          venta.fecha_dia || venta.fecha_venta || venta.fecha
        );

        if (!acc[fecha]) {
          acc[fecha] = [];
        }

        acc[fecha].push(venta);
        return acc;
      }, {});

      const dias = Object.keys(agrupado)
        .sort()
        .reverse()
        .map((fecha) => {
          const ventasDia = agrupado[fecha];
          const totalDia = ventasDia.reduce(
            (total, venta) => total + calcularTotalVenta(venta),
            0
          );

          return {
            fecha,
            cantidad_ventas: ventasDia.length,
            total_dia: totalDia,
            ventas: ventasDia,
          };
        });

      return {
        dias,
        hasMore: false,
      };
    }

    return {
      dias: [],
      hasMore: false,
    };
  };

  const cargarHistorial = async ({
    page = 1,
    append = false,
    fecha = "",
  } = {}) => {
    try {
      setHistorialLoading(true);

      const params = new URLSearchParams();

      if (fecha) {
        params.append("fecha", fecha);
      } else {
        params.append("limitDias", "10");
        params.append("page", String(page));
      }

      const response = await apiFetch(`/ventas?${params.toString()}`);
      const data = await leerJsonSeguro(response);

      if (!response.ok) {
        mostrarToast(
          data?.message || data?.error || "Error al cargar historial",
          "err"
        );
        return;
      }

      if (data?.success === false) {
        mostrarToast(data?.message || "Error al cargar historial", "err");
        return;
      }

      const historialNormalizado = normalizarRespuestaHistorial(data);

      setHistorialDias((prev) =>
        append
          ? [...prev, ...historialNormalizado.dias]
          : historialNormalizado.dias
      );

      setHistorialPage(page);
      setHistorialHasMore(historialNormalizado.hasMore);
    } catch (error) {
      console.error("Error cargando historial:", error);
      mostrarToast("No se pudo conectar con el servidor", "err");
    } finally {
      setHistorialLoading(false);
    }
  };

  const abrirModal = async () => {
    setModalAbierto(true);
    setFechaFiltro("");
    setHistorialDias([]);
    setHistorialPage(1);
    setHistorialHasMore(false);

    await cargarHistorial({
      page: 1,
    });
  };

  const cerrarModal = () => {
    setModalAbierto(false);
  };

  const buscarHistorialPorFecha = async () => {
    if (!fechaFiltro) {
      mostrarToast("Selecciona una fecha para buscar", "info");
      return;
    }

    setHistorialDias([]);
    setHistorialPage(1);
    setHistorialHasMore(false);

    await cargarHistorial({
      page: 1,
      fecha: fechaFiltro,
    });
  };

  const cargarUltimosDiezDias = async () => {
    setFechaFiltro("");
    setHistorialDias([]);
    setHistorialPage(1);
    setHistorialHasMore(false);

    await cargarHistorial({
      page: 1,
    });
  };

  const cargarMasDias = async () => {
    await cargarHistorial({
      page: historialPage + 1,
      append: true,
    });
  };

  const eliminarVenta = async (idVenta) => {
    const confirmar = window.confirm("¿Eliminar esta venta?");

    if (!confirmar) return;

    try {
      const response = await apiFetch(`/ventas/${idVenta}`, {
        method: "DELETE",
      });

      const data = await leerJsonSeguro(response);

      if (!response.ok) {
        mostrarToast(
          data?.message || data?.error || "Error eliminando venta",
          "err"
        );
        return;
      }

      if (data?.success === false) {
        mostrarToast(data?.message || "Error eliminando venta", "err");
        return;
      }

      mostrarToast(data?.message || "Venta eliminada", "ok");

      await cargarHistorial({
        page: 1,
        fecha: fechaFiltro,
      });
    } catch (error) {
      console.error("Error eliminando venta:", error);
      mostrarToast("No se pudo conectar con el servidor", "err");
    }
  };

  const resumenHistorial = useMemo(() => {
    const totalVentas = historialDias.reduce((total, dia) => {
      return total + Number(dia.cantidad_ventas || dia.ventas?.length || 0);
    }, 0);

    const totalDinero = historialDias.reduce((total, dia) => {
      return total + Number(dia.total_dia || 0);
    }, 0);

    return {
      totalVentas,
      totalDinero,
      totalDias: historialDias.length,
    };
  }, [historialDias]);

  // ===============================
  // MODOS DEL PUNTO DE VENTA
  // ===============================
  const modos = useMemo(() => [
    {
      id: "rapida",
      etiqueta: "Venta rápida",
      icono: "rayo",
      tituloTicket: "Ticket de mostrador",
      textoCobrar: "Cobrar",
      productosUrl: (q) => `/facturas_cancelar/productos?q=${encodeURIComponent(q)}`,
      lotesUrl: (id) => `/inventario/lotes/${id}`,
      clientesUrl: null,
      pideFactura: false,
      permiteNegativo: true,           // se vende aunque falten entradas: el lote queda en negativo (triggers de permitir_stock_negativo_db.js)
      despiece: null,
      // una venta por línea (POST /ventas); si una falla, las anteriores ya quedaron registradas
      registrar: async ({ lineas, fecha }) => {
        const registradas = [];
        for (const linea of lineas) {
          const response = await apiFetch("/ventas", {
            method: "POST",
            body: JSON.stringify({
              id_producto: Number(linea.id_producto),
              id_lote: Number(linea.id_lote),
              cantidad_venta: Number(linea.cantidad),
              precio_venta: Number(linea.precio),
              fecha_venta: fecha,
            }),
          });
          const data = await leerJsonSeguro(response);
          if (!response.ok || data?.success === false) {
            const previo = registradas.length ? `Se registraron ${registradas.length} de ${lineas.length} líneas. ` : "";
            return { ok: false, registradas, mensaje: `${previo}${linea.nombre}: ${data?.message || data?.error || "no se pudo registrar"}` };
          }
          registradas.push(linea.key);
        }
        return { ok: true, mensaje: lineas.length === 1 ? "¡Venta registrada!" : `¡${lineas.length} ventas registradas!` };
      },
    },
    {
      id: "facturada",
      etiqueta: "Venta facturada",
      icono: "documento",
      tituloTicket: "Factura",
      textoCobrar: "Guardar factura",
      productosUrl: (q) => `/facturas_cancelar/productos?q=${encodeURIComponent(q)}`,
      lotesUrl: (id) => `/inventario/lotes/${id}`,
      clientesUrl: (q) => `/facturas_cancelar/clientes?q=${encodeURIComponent(q)}`,
      pideFactura: true,
      permiteNegativo: true,           // la factura se registra aunque el lote quede en negativo
      despiece: { documentoTipo: "FACTURA_VENTA", titulo: "Despiece para venta facturada" },
      pdfComprobante: (id) => `/facturas_cancelar/pdf/${encodeURIComponent(id)}`,
      nombreComprobante: (id, conPiezas) => (conPiezas ? `factura_${id}_con_piezas.pdf` : `factura_${id}.pdf`),
      nombreOrden: (id) => `orden_corte_factura_${id}.pdf`,
      registrar: async ({ lineas, fecha, idFactura, cliente }) => {
        const response = await apiFetch(`/facturas_cancelar`, {
          method: "POST",
          body: JSON.stringify({
            id_factura: idFactura,
            fecha_cancelacion: fecha,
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
        if (!response.ok || !(data?.ok || data?.success)) {
          return { ok: false, mensaje: data?.message || data?.error || "No se pudo registrar la factura" };
        }
        return { ok: true, idFactura: data.id_factura || idFactura, mensaje: data.message || "Venta facturada registrada correctamente" };
      },
    },
  ], []);

  const alRegistrar = () => {
    if (modalAbierto) cargarHistorial({ page: 1, fecha: fechaFiltro });
  };

  // ===============================
  // RENDER
  // ===============================
  return (
    <>
      <PuntoVenta
        modos={modos}
        onRegistrada={alRegistrar}
        barraExtra={(
          <button type="button" className="pos-btn" onClick={abrirModal}>
            <Icono nombre="reloj" /> Historial
          </button>
        )}
      />

      {modalAbierto && (
        <div className="ventas-modal-backdrop" onClick={cerrarModal}>
          <div
            className="ventas-modal-content"
            onClick={(e) => e.stopPropagation()}
          >
            <div className="ventas-modal-header">
              <div>
                <h2>🔎 Historial de Ventas</h2>
                <p className="ventas-modal-subtitle">
                  Consulta los últimos 10 días con ventas o busca una fecha
                  específica.
                </p>
              </div>

              <button className="ventas-modal-close" onClick={cerrarModal}>
                ✕
              </button>
            </div>

            <div className="ventas-modal-body">
              <div className="ventas-historial-toolbar">
                <div>
                  <label>Buscar por fecha</label>
                  <input
                    type="date"
                    value={fechaFiltro}
                    onChange={(e) => setFechaFiltro(e.target.value)}
                  />
                </div>

                <button
                  type="button"
                  className="ventas-btn-filter"
                  disabled={historialLoading}
                  onClick={buscarHistorialPorFecha}
                >
                  Buscar
                </button>

                <button
                  type="button"
                  className="ventas-btn-filter ventas-btn-filter-secondary"
                  disabled={historialLoading}
                  onClick={cargarUltimosDiezDias}
                >
                  Últimos 10 días
                </button>
              </div>

              {historialDias.length > 0 && (
                <div className="ventas-historial-resumen">
                  <div>
                    <span>Días mostrados</span>
                    <strong>{resumenHistorial.totalDias}</strong>
                  </div>

                  <div>
                    <span>Ventas</span>
                    <strong>{resumenHistorial.totalVentas}</strong>
                  </div>

                  <div>
                    <span>Total</span>
                    <strong>{money(resumenHistorial.totalDinero)}</strong>
                  </div>
                </div>
              )}

              {historialLoading && historialDias.length === 0 ? (
                <p className="ventas-empty-modal">Cargando historial...</p>
              ) : historialDias.length === 0 ? (
                <p className="ventas-empty-modal">
                  No hay ventas para mostrar.
                </p>
              ) : (
                <>
                  {historialDias.map((dia) => {
                    const ventasDia = Array.isArray(dia.ventas)
                      ? dia.ventas
                      : [];
                    const totalDia = Number(dia.total_dia || 0);
                    const cantidadVentas = Number(
                      dia.cantidad_ventas || ventasDia.length || 0
                    );

                    return (
                      <details className="ventas-dia-card" key={dia.fecha}>
                        <summary className="ventas-dia-header">
                          <div className="ventas-dia-fecha">
                            📅 {dia.fecha}
                            <span>
                              {cantidadVentas} venta
                              {cantidadVentas !== 1 ? "s" : ""}
                            </span>
                          </div>

                          <div className="ventas-dia-total">
                            {money(totalDia)}
                            <span>▼</span>
                          </div>
                        </summary>

                        <div className="ventas-dia-detalle">
                          {ventasDia.length === 0 ? (
                            <p className="ventas-empty-day">
                              No hay detalle disponible para este día.
                            </p>
                          ) : (
                            ventasDia.map((venta) => {
                              const totalVenta = calcularTotalVenta(venta);

                              return (
                                <div
                                  className="ventas-item-venta"
                                  key={venta.id_venta}
                                >
                                  <div>
                                    <div className="ventas-item-nombre">
                                      {venta.nombre ||
                                        venta.producto ||
                                        venta.id_producto}
                                    </div>

                                    <div className="ventas-item-qty">
                                      × {venta.cantidad_venta} unidades ·{" "}
                                      {money(venta.precio_venta || 0)} c/u
                                    </div>
                                  </div>

                                  <div className="ventas-item-right">
                                    <span className="ventas-item-total">
                                      {money(totalVenta)}
                                    </span>

                                    <button
                                      type="button"
                                      className="ventas-btn-delete"
                                      onClick={() =>
                                        eliminarVenta(venta.id_venta)
                                      }
                                    >
                                      ✕
                                    </button>
                                  </div>
                                </div>
                              );
                            })
                          )}

                          <div className="ventas-dia-resumen">
                            Total del día:
                            <strong>{money(totalDia)}</strong>
                          </div>
                        </div>
                      </details>
                    );
                  })}

                  {!fechaFiltro && historialHasMore && (
                    <button
                      type="button"
                      className="ventas-btn-load-more"
                      disabled={historialLoading}
                      onClick={cargarMasDias}
                    >
                      {historialLoading
                        ? "Cargando..."
                        : "Cargar 10 días más"}
                    </button>
                  )}

                  {historialLoading && historialDias.length > 0 && (
                    <p className="ventas-loading-inline">
                      Actualizando historial...
                    </p>
                  )}
                </>
              )}
            </div>
          </div>
        </div>
      )}

      {toast && (
        <div className="ventas-toast-wrap">
          <div className={`ventas-toast ventas-toast-${toast.tipo}`}>
            <span>
              {toast.tipo === "ok" ? "✓" : toast.tipo === "err" ? "✕" : "ℹ"}
            </span>
            <span>{toast.mensaje}</span>
          </div>
        </div>
      )}
    </>
  );
}

export default VentasDiarias;
