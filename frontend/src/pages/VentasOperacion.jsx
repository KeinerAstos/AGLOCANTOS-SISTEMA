import { useCallback, useEffect, useMemo, useState } from "react";
import {
  apiFetch,
  getOperationalWarehouse,
} from "../api/client.js";
import "../ventas-operacion-v2.css";

function fechaLocal(fecha = new Date()) {
  const anio = fecha.getFullYear();
  const mes = String(fecha.getMonth() + 1).padStart(2, "0");
  const dia = String(fecha.getDate()).padStart(2, "0");

  return `${anio}-${mes}-${dia}`;
}

function dinero(value) {
  return Number(value || 0).toLocaleString("es-CO", {
    style: "currency",
    currency: "COP",
    maximumFractionDigits: 0,
  });
}

function numero(value) {
  return Number(value || 0).toLocaleString("es-CO", {
    maximumFractionDigits: 2,
  });
}

function etiquetaTipo(tipo) {
  if (tipo === "VENTA_RAPIDA") return "Venta rápida";
  if (tipo === "VENTA_FACTURADA") return "Venta facturada";
  return "Venta a crédito";
}

function claseTipo(tipo) {
  if (tipo === "VENTA_RAPIDA") return "rapida";
  if (tipo === "VENTA_FACTURADA") return "facturada";
  return "fianza";
}

async function leerError(response, fallback) {
  try {
    const contentType = response.headers.get("content-type") || "";

    if (contentType.includes("application/json")) {
      const data = await response.json();
      return data?.message || data?.error || fallback;
    }

    const text = await response.text();
    return text || fallback;
  } catch {
    return fallback;
  }
}

function VentasOperacion() {
  const warehouse = useMemo(
    () => getOperationalWarehouse(),
    []
  );

  const hoy = useMemo(() => fechaLocal(), []);

  const [filtros, setFiltros] = useState({
    fecha_desde: hoy,
    fecha_hasta: hoy,
    tipo: "TODAS",
    q: "",
    alcance_bodega: "ACTUAL",
  });

  const [filtrosAplicados, setFiltrosAplicados] = useState({
    fecha_desde: hoy,
    fecha_hasta: hoy,
    tipo: "TODAS",
    q: "",
    alcance_bodega: "ACTUAL",
  });

  const [consulta, setConsulta] = useState({
    items: [],
    totals: {
      total: 0,
      unidades: 0,
      documentos: 0,
      rapidas: 0,
      facturadas: 0,
      fianzas: 0,
      con_despiece: 0,
    },
    pagination: {
      page: 1,
      limit: 25,
      total: 0,
      total_pages: 1,
    },
  });

  const [loading, setLoading] = useState(false);
  const [mensaje, setMensaje] = useState("");
  const [seleccion, setSeleccion] = useState(null);
  const [detalle, setDetalle] = useState(null);
  const [loadingDetalle, setLoadingDetalle] = useState(false);
  const [descargando, setDescargando] = useState("");
  const [mostrarAvanzados, setMostrarAvanzados] =
    useState(false);

  const construirQuery = useCallback(
    (page = 1) => {
      const params = new URLSearchParams({
        fecha_desde: filtrosAplicados.fecha_desde,
        fecha_hasta: filtrosAplicados.fecha_hasta,
        tipo: filtrosAplicados.tipo,
        q: filtrosAplicados.q.trim(),
        page: String(page),
        limit: "25",
      });

      if (
        filtrosAplicados.alcance_bodega === "ACTUAL" &&
        warehouse?.id_bodega
      ) {
        params.set(
          "id_bodega",
          String(warehouse.id_bodega)
        );
      }

      return params;
    },
    [filtrosAplicados, warehouse]
  );

  const cargar = useCallback(
    async (page = 1) => {
      try {
        setLoading(true);
        setMensaje("");

        const response = await apiFetch(
          `/ventas-operacion?${construirQuery(page).toString()}`
        );
        const data = await response.json().catch(() => null);

        if (!response.ok || data?.success === false) {
          throw new Error(
            data?.message ||
              "No se pudieron consultar las ventas."
          );
        }

        setConsulta({
          items: Array.isArray(data?.items)
            ? data.items
            : [],
          totals: data?.totals || {},
          pagination: data?.pagination || {
            page: 1,
            limit: 25,
            total: 0,
            total_pages: 1,
          },
        });
      } catch (error) {
        console.error(
          "Error consultando ventas del día a día:",
          error
        );
        setMensaje(
          error.message ||
            "No se pudo conectar con el servidor."
        );
      } finally {
        setLoading(false);
      }
    },
    [construirQuery]
  );

  // carga inicial (página 1) y cuando cambian los filtros de la consulta
  useEffect(() => {
    cargar(1); // eslint-disable-line react-hooks/set-state-in-effect
  }, [cargar]);

  const aplicarFiltros = (next) => {
    setFiltros(next);
    setFiltrosAplicados(next);
  };

  const cambiarFiltro = (event) => {
    const { name, value } = event.target;

    setFiltros((actual) => ({
      ...actual,
      [name]: value,
    }));
  };

  const aplicarFiltroInmediato = (name, value) => {
    const next = {
      ...filtros,
      [name]: value,
    };

    aplicarFiltros(next);
  };

  const rangoRapido = (modo) => {
    const ahora = new Date();
    const fin = new Date(
      ahora.getFullYear(),
      ahora.getMonth(),
      ahora.getDate()
    );
    const inicio = new Date(fin);

    if (modo === "AYER") {
      inicio.setDate(inicio.getDate() - 1);
      fin.setDate(fin.getDate() - 1);
    } else if (modo === "7D") {
      inicio.setDate(inicio.getDate() - 6);
    } else if (modo === "30D") {
      inicio.setDate(inicio.getDate() - 29);
    } else if (modo === "MES") {
      inicio.setDate(1);
    }

    return {
      fecha_desde: fechaLocal(inicio),
      fecha_hasta: fechaLocal(fin),
    };
  };

  const aplicarRangoRapido = (modo) => {
    const rango = rangoRapido(modo);

    aplicarFiltros({
      ...filtros,
      ...rango,
    });
  };

  const rangoEstaActivo = (modo) => {
    const rango = rangoRapido(modo);

    return (
      filtrosAplicados.fecha_desde ===
        rango.fecha_desde &&
      filtrosAplicados.fecha_hasta ===
        rango.fecha_hasta
    );
  };

  const consultarBusqueda = (event) => {
    event.preventDefault();
    setFiltrosAplicados({ ...filtros });
  };

  const aplicarAvanzados = () => {
    setFiltrosAplicados({ ...filtros });
    setMostrarAvanzados(false);
  };

  const limpiarFiltros = () => {
    const inicial = {
      fecha_desde: hoy,
      fecha_hasta: hoy,
      tipo: "TODAS",
      q: "",
      alcance_bodega: "ACTUAL",
    };

    aplicarFiltros(inicial);
    setMostrarAvanzados(false);
  };

  const etiquetaTipoFiltro =
    filtrosAplicados.tipo === "VENTA_RAPIDA"
      ? "Venta rápida"
      : filtrosAplicados.tipo ===
        "VENTA_FACTURADA"
      ? "Venta facturada"
      : filtrosAplicados.tipo === "FIANZA"
      ? "Venta a crédito"
      : "Todas las ventas";

  const abrirDetalle = async (item) => {
    try {
      setSeleccion(item);
      setDetalle(null);
      setLoadingDetalle(true);

      const response = await apiFetch(
        `/ventas-operacion/detalle?${item.detalle_query}`
      );
      const data = await response.json().catch(() => null);

      if (!response.ok || data?.success === false) {
        throw new Error(
          data?.message ||
            "No se pudo consultar el detalle."
        );
      }

      setDetalle(data.detalle);
    } catch (error) {
      console.error("Error consultando detalle:", error);
      setMensaje(
        error.message ||
          "No se pudo consultar el detalle."
      );
      setSeleccion(null);
    } finally {
      setLoadingDetalle(false);
    }
  };

  const cerrarDetalle = () => {
    setSeleccion(null);
    setDetalle(null);
    setLoadingDetalle(false);
  };

  const abrirComprobante = async () => {
    if (!seleccion?.detalle_query) return;

    const ventana = window.open("", "_blank");

    if (ventana) {
      ventana.document.write(
        "<html><body style='font-family:Arial;padding:30px'>" +
          "<h3>Preparando comprobante...</h3>" +
          "<p>Espera un momento.</p>" +
          "</body></html>"
      );
    }

    try {
      setDescargando("comprobante");

      const response = await apiFetch(
        `/ventas-operacion/comprobante?${seleccion.detalle_query}`,
        {
          headers: {
            Accept: "application/pdf",
          },
        }
      );

      if (!response.ok) {
        throw new Error(
          await leerError(
            response,
            "No se pudo generar el comprobante."
          )
        );
      }

      const blob = await response.blob();
      const url = URL.createObjectURL(blob);

      if (ventana) {
        ventana.location.href = url;
      } else {
        const link = document.createElement("a");
        link.href = url;
        link.download = `comprobante_${seleccion.documento}_${seleccion.fecha}.pdf`;
        document.body.appendChild(link);
        link.click();
        link.remove();
      }

      window.setTimeout(
        () => URL.revokeObjectURL(url),
        60000
      );
    } catch (error) {
      ventana?.close();
      setMensaje(
        error.message ||
          "No se pudo abrir el comprobante."
      );
    } finally {
      setDescargando("");
    }
  };

  const descargarDespiece = async () => {
    const idDespiece = Number(detalle?.id_despiece || 0);

    if (!idDespiece) return;

    try {
      setDescargando("despiece");

      const response = await apiFetch(
        `/despieces/${idDespiece}/pdf/produccion`,
        {
          headers: {
            Accept: "application/pdf",
          },
        }
      );

      if (!response.ok) {
        throw new Error(
          await leerError(
            response,
            "No se pudo descargar el despiece."
          )
        );
      }

      const blob = await response.blob();
      const url = URL.createObjectURL(blob);
      const link = document.createElement("a");

      link.href = url;
      link.download = `despiece_${detalle.documento}_${detalle.fecha}.pdf`;
      document.body.appendChild(link);
      link.click();
      link.remove();

      window.setTimeout(
        () => URL.revokeObjectURL(url),
        60000
      );
    } catch (error) {
      setMensaje(
        error.message ||
          "No se pudo descargar el despiece."
      );
    } finally {
      setDescargando("");
    }
  };

  const totalPages = Math.max(
    Number(consulta.pagination?.total_pages || 1),
    1
  );
  const currentPage = Math.max(
    Number(consulta.pagination?.page || 1),
    1
  );

  return (
    <div className="ventas-operacion-page">
      <section className="ventas-operacion-hero">
        <div>
          <span className="ventas-operacion-eyebrow">
            CONTROL COMERCIAL
          </span>
          <h2>Ventas del día a día</h2>
          <p>
            Consulta ventas rápidas, facturadas y a crédito.
            Abre el detalle, revisa el comprobante y descarga
            el despiece cuando exista.
          </p>
        </div>

        <div className="ventas-operacion-warehouse">
          <span>Bodega de referencia</span>
          <strong>
            {warehouse?.nombre || "Todas las bodegas"}
          </strong>
        </div>
      </section>

      <section className="ventas-operacion-controls-v2">
        <div className="ventas-operacion-control-top">
          <form
            className="ventas-operacion-searchbox"
            onSubmit={consultarBusqueda}
          >
            <span>⌕</span>
            <input
              type="search"
              name="q"
              value={filtros.q}
              onChange={cambiarFiltro}
              placeholder="Buscar factura, cliente, producto o bodega..."
            />
            <button type="submit" disabled={loading}>
              {loading ? "Buscando..." : "Buscar"}
            </button>
          </form>

          <button
            type="button"
            className={`ventas-operacion-advanced-toggle ${
              mostrarAvanzados ? "active" : ""
            }`}
            onClick={() =>
              setMostrarAvanzados(
                (actual) => !actual
              )
            }
          >
            Filtros avanzados
          </button>
        </div>

        <div className="ventas-operacion-quick-groups">
          <div className="ventas-operacion-quick-group">
            <span>Periodo</span>
            <div className="ventas-operacion-chip-row">
              {[
                ["HOY", "Hoy"],
                ["AYER", "Ayer"],
                ["7D", "7 días"],
                ["30D", "30 días"],
                ["MES", "Este mes"],
              ].map(([value, label]) => (
                <button
                  key={value}
                  type="button"
                  className={`ventas-operacion-chip ${
                    rangoEstaActivo(value)
                      ? "active"
                      : ""
                  }`}
                  onClick={() =>
                    aplicarRangoRapido(value)
                  }
                >
                  {label}
                </button>
              ))}
            </div>
          </div>

          <div className="ventas-operacion-quick-group">
            <span>Tipo de venta</span>
            <div className="ventas-operacion-chip-row">
              {[
                ["TODAS", "Todas", ""],
                [
                  "VENTA_RAPIDA",
                  "Rápidas",
                  "rapida",
                ],
                [
                  "VENTA_FACTURADA",
                  "Facturadas",
                  "facturada",
                ],
                ["FIANZA", "Crédito", "fianza"],
              ].map(([value, label, extra]) => (
                <button
                  key={value}
                  type="button"
                  className={`ventas-operacion-chip ${extra} ${
                    filtrosAplicados.tipo === value
                      ? "active"
                      : ""
                  }`}
                  onClick={() =>
                    aplicarFiltroInmediato(
                      "tipo",
                      value
                    )
                  }
                >
                  {label}
                </button>
              ))}
            </div>
          </div>
        </div>

        {mostrarAvanzados ? (
          <div className="ventas-operacion-advanced-panel">
            <div className="ventas-operacion-advanced-grid">
              <label>
                <span>Desde</span>
                <input
                  type="date"
                  name="fecha_desde"
                  value={filtros.fecha_desde}
                  onChange={cambiarFiltro}
                />
              </label>

              <label>
                <span>Hasta</span>
                <input
                  type="date"
                  name="fecha_hasta"
                  value={filtros.fecha_hasta}
                  onChange={cambiarFiltro}
                />
              </label>

              <label>
                <span>Bodegas</span>
                <select
                  name="alcance_bodega"
                  value={filtros.alcance_bodega}
                  onChange={cambiarFiltro}
                >
                  <option value="ACTUAL">
                    Solo bodega operativa
                  </option>
                  <option value="TODAS">
                    Todas las bodegas
                  </option>
                </select>
              </label>

              <div className="ventas-operacion-advanced-actions">
                <button
                  type="button"
                  onClick={aplicarAvanzados}
                  disabled={loading}
                >
                  Aplicar rango
                </button>

                <button
                  type="button"
                  className="secondary"
                  onClick={limpiarFiltros}
                >
                  Restablecer
                </button>
              </div>
            </div>
          </div>
        ) : null}

        <div className="ventas-operacion-active-summary">
          <span>Mostrando</span>
          <strong>
            {filtrosAplicados.fecha_desde ===
            filtrosAplicados.fecha_hasta
              ? filtrosAplicados.fecha_desde
              : `${filtrosAplicados.fecha_desde} → ${filtrosAplicados.fecha_hasta}`}
          </strong>
          <i />
          <strong>{etiquetaTipoFiltro}</strong>
          <i />
          <strong>
            {filtrosAplicados.alcance_bodega ===
            "ACTUAL"
              ? warehouse?.nombre ||
                "Bodega operativa"
              : "Todas las bodegas"}
          </strong>
        </div>
      </section>

      {mensaje && (
        <div className="ventas-operacion-message">
          {mensaje}
          <button
            type="button"
            onClick={() => setMensaje("")}
          >
            ×
          </button>
        </div>
      )}

      <section className="ventas-operacion-kpis ventas-operacion-kpis-v2">
        <article className="total">
          <span>Total vendido</span>
          <strong>
            {dinero(consulta.totals?.total)}
          </strong>
        </article>

        <article>
          <span>Operaciones</span>
          <strong>
            {numero(consulta.totals?.documentos)}
          </strong>
        </article>

        <button
          type="button"
          className={
            filtrosAplicados.tipo ===
            "VENTA_RAPIDA"
              ? "active"
              : ""
          }
          onClick={() =>
            aplicarFiltroInmediato(
              "tipo",
              "VENTA_RAPIDA"
            )
          }
          title="Filtrar por ventas rápidas"
        >
          <span>Ventas rápidas</span>
          <strong>
            {numero(consulta.totals?.rapidas)}
          </strong>
        </button>

        <button
          type="button"
          className={
            filtrosAplicados.tipo ===
            "VENTA_FACTURADA"
              ? "active"
              : ""
          }
          onClick={() =>
            aplicarFiltroInmediato(
              "tipo",
              "VENTA_FACTURADA"
            )
          }
          title="Filtrar por ventas facturadas"
        >
          <span>Facturadas</span>
          <strong>
            {numero(consulta.totals?.facturadas)}
          </strong>
        </button>

        <button
          type="button"
          className={
            filtrosAplicados.tipo === "FIANZA"
              ? "active"
              : ""
          }
          onClick={() =>
            aplicarFiltroInmediato(
              "tipo",
              "FIANZA"
            )
          }
          title="Filtrar por ventas a crédito"
        >
          <span>Ventas a crédito</span>
          <strong>
            {numero(consulta.totals?.fianzas)}
          </strong>
        </button>

        <article>
          <span>Con despiece</span>
          <strong>
            {numero(consulta.totals?.con_despiece)}
          </strong>
        </article>
      </section>

      <section className="ventas-operacion-card">
        <div className="ventas-operacion-card-head">
          <div>
            <span>RESULTADOS</span>
            <h3>Movimientos encontrados</h3>
          </div>
          <strong>
            {numero(consulta.pagination?.total)} registros
          </strong>
        </div>

        <div className="ventas-operacion-table-wrap">
          <table className="ventas-operacion-table">
            <thead>
              <tr>
                <th>Fecha</th>
                <th>Tipo</th>
                <th>Comprobante</th>
                <th>Cliente</th>
                <th>Resumen</th>
                <th>Unidades</th>
                <th>Total</th>
                <th>Bodega</th>
                <th>Despiece</th>
                <th></th>
              </tr>
            </thead>
            <tbody>
              {loading ? (
                <tr>
                  <td colSpan="10">
                    <div className="ventas-operacion-empty">
                      Consultando ventas...
                    </div>
                  </td>
                </tr>
              ) : consulta.items.length === 0 ? (
                <tr>
                  <td colSpan="10">
                    <div className="ventas-operacion-empty">
                      No hay ventas para los filtros seleccionados.
                    </div>
                  </td>
                </tr>
              ) : (
                consulta.items.map((item) => (
                  <tr
                    key={`${item.tipo}-${item.id_interno}-${item.fecha}-${item.id_cliente || 0}-${item.id_bodega || 0}`}
                  >
                    <td>{item.fecha}</td>
                    <td>
                      <span
                        className={`ventas-operacion-type ${claseTipo(
                          item.tipo
                        )}`}
                      >
                        {etiquetaTipo(item.tipo)}
                      </span>
                    </td>
                    <td>
                      <strong>{item.documento}</strong>
                    </td>
                    <td>{item.cliente}</td>
                    <td
                      className="ventas-operacion-products"
                      title={item.resumen_productos}
                    >
                      {item.resumen_productos || "—"}
                    </td>
                    <td>{numero(item.unidades)}</td>
                    <td>
                      <strong>{dinero(item.total)}</strong>
                    </td>
                    <td>{item.bodega}</td>
                    <td>
                      {item.tiene_despiece ? (
                        <span className="ventas-operacion-cut yes">
                          Disponible
                        </span>
                      ) : (
                        <span className="ventas-operacion-cut">
                          No aplica
                        </span>
                      )}
                    </td>
                    <td>
                      <button
                        type="button"
                        className="ventas-operacion-detail-btn"
                        onClick={() => abrirDetalle(item)}
                      >
                        Ver detalle
                      </button>
                    </td>
                  </tr>
                ))
              )}
            </tbody>
          </table>
        </div>

        <div className="ventas-operacion-pagination">
          <span>
            Página {currentPage} de {totalPages}
          </span>
          <div>
            <button
              type="button"
              disabled={loading || currentPage <= 1}
              onClick={() => cargar(currentPage - 1)}
            >
              Anterior
            </button>
            <button
              type="button"
              disabled={
                loading || currentPage >= totalPages
              }
              onClick={() => cargar(currentPage + 1)}
            >
              Siguiente
            </button>
          </div>
        </div>
      </section>

      {seleccion && (
        <div
          className="ventas-operacion-modal-backdrop"
          onClick={cerrarDetalle}
        >
          <section
            className="ventas-operacion-modal"
            onClick={(event) => event.stopPropagation()}
          >
            <header>
              <div>
                <span>DETALLE DE OPERACIÓN</span>
                <h3>
                  {detalle?.documento ||
                    seleccion.documento}
                </h3>
              </div>
              <button
                type="button"
                onClick={cerrarDetalle}
                aria-label="Cerrar"
              >
                ×
              </button>
            </header>

            {loadingDetalle ? (
              <div className="ventas-operacion-modal-loading">
                Consultando detalle...
              </div>
            ) : detalle ? (
              <>
                <div className="ventas-operacion-detail-grid">
                  <article>
                    <span>Tipo</span>
                    <strong>{detalle.tipo_label}</strong>
                  </article>
                  <article>
                    <span>Fecha</span>
                    <strong>{detalle.fecha}</strong>
                  </article>
                  <article>
                    <span>Cliente</span>
                    <strong>{detalle.cliente}</strong>
                  </article>
                  <article>
                    <span>Bodega</span>
                    <strong>{detalle.bodega}</strong>
                  </article>
                  <article>
                    <span>Unidades</span>
                    <strong>{numero(detalle.unidades)}</strong>
                  </article>
                  <article className="total">
                    <span>Total</span>
                    <strong>{dinero(detalle.total)}</strong>
                  </article>
                </div>

                {detalle.repetido && (
                  <div className="ventas-operacion-warning">
                    Este número de factura aparece en más de una
                    fecha o cliente. El detalle mostrado corresponde
                    exactamente a la fecha, cliente y bodega de la
                    fila seleccionada.
                  </div>
                )}

                {detalle.despiece_ambiguo && (
                  <div className="ventas-operacion-warning">
                    El despiece todavía está relacionado únicamente
                    por tipo y número de factura. Verifica el archivo
                    antes de imprimir porque el número está repetido.
                  </div>
                )}

                <div className="ventas-operacion-detail-table-wrap">
                  <table className="ventas-operacion-detail-table">
                    <thead>
                      <tr>
                        <th>Producto</th>
                        <th>Lote</th>
                        <th>Cantidad</th>
                        <th>Precio</th>
                        <th>Total</th>
                      </tr>
                    </thead>
                    <tbody>
                      {detalle.productos.map(
                        (producto, index) => (
                          <tr
                            key={`${producto.id_producto}-${producto.id_lote}-${index}`}
                          >
                            <td>{producto.producto}</td>
                            <td>
                              {producto.id_lote || "—"}
                            </td>
                            <td>
                              {numero(producto.cantidad)}
                            </td>
                            <td>
                              {dinero(
                                producto.precio_venta
                              )}
                            </td>
                            <td>
                              <strong>
                                {dinero(producto.total)}
                              </strong>
                            </td>
                          </tr>
                        )
                      )}
                    </tbody>
                  </table>
                </div>

                <footer>
                  <button
                    type="button"
                    className="secondary"
                    onClick={abrirComprobante}
                    disabled={Boolean(descargando)}
                  >
                    {descargando === "comprobante"
                      ? "Preparando..."
                      : "Ver comprobante"}
                  </button>

                  {detalle.tiene_despiece && (
                    <button
                      type="button"
                      className="primary"
                      onClick={descargarDespiece}
                      disabled={Boolean(descargando)}
                    >
                      {descargando === "despiece"
                        ? "Descargando..."
                        : "Descargar despiece"}
                    </button>
                  )}
                </footer>
              </>
            ) : (
              <div className="ventas-operacion-modal-loading">
                No fue posible cargar el detalle.
              </div>
            )}
          </section>
        </div>
      )}
    </div>
  );
}

export default VentasOperacion;
