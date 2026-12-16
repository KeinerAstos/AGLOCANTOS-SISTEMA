import { useEffect, useMemo, useRef, useState } from "react";
import { apiFetch } from "../api/client.js";
import DespieceSketchCut from "../components/DespieceSketchCut.jsx";
import { descargarPdfAutenticado } from "../utils/descargarPdfAutenticado.js";

function Fianzas() {
  const [form, setForm] = useState({
    id_factura: "",
    fecha_venta: "",
    id_cliente: "",
    cliente_nombre: "",
  });

  const [clienteBusqueda, setClienteBusqueda] = useState("");
  const [clientes, setClientes] = useState([]);

  const [items, setItems] = useState([]);
  const [toast, setToast] = useState(null);
  const [loading, setLoading] = useState(false);
  const [facturaIdGuardada, setFacturaIdGuardada] = useState(null);
  const despieceCreditoRef = useRef(null);

  const formatearFechaLocal = (fecha = new Date()) => {
    const anio = fecha.getFullYear();
    const mes = String(fecha.getMonth() + 1).padStart(2, "0");
    const dia = String(fecha.getDate()).padStart(2, "0");

    return `${anio}-${mes}-${dia}`;
  };

  const fechaActual = () => formatearFechaLocal(new Date());

  useEffect(() => {
    setForm((prev) => ({
      ...prev,
      fecha_venta: fechaActual(),
    }));
  }, []);

  const mostrarToast = (mensaje, tipo = "ok") => {
    setToast({ mensaje, tipo });

    setTimeout(() => {
      setToast(null);
    }, 3200);
  };

  const money = (valor) => {
    return Number(valor || 0).toLocaleString("es-CO", {
      style: "currency",
      currency: "COP",
      maximumFractionDigits: 0,
    });
  };

  const plainNumber = (valor) => {
    return Number(valor || 0).toLocaleString("es-CO", {
      minimumFractionDigits: 0,
      maximumFractionDigits: 2,
    });
  };

  const resumen = useMemo(() => {
    const total = items.reduce((acc, item) => {
      return acc + Number(item.cantidad || 0) * Number(item.precio_venta || 0);
    }, 0);

    const unidades = items.reduce((acc, item) => {
      return acc + Number(item.cantidad || 0);
    }, 0);

    const itemsValidos = items.filter((item) => {
      return (
        Number(item.id_producto) > 0 &&
        Number(item.id_lote) > 0 &&
        Number(item.cantidad) > 0 &&
        Number(item.precio_venta) > 0
      );
    }).length;

    return {
      total,
      unidades,
      itemsValidos,
      promedioItem: itemsValidos > 0 ? total / itemsValidos : 0,
    };
  }, [items]);

  const handleFormChange = (e) => {
    const { name, value } = e.target;

    if (name === "id_factura") {
      setFacturaIdGuardada(null);
    }

    setForm((prev) => ({
      ...prev,
      [name]: value,
    }));
  };

  const buscarClientes = async (valor) => {
    setClienteBusqueda(valor);

    setForm((prev) => ({
      ...prev,
      id_cliente: "",
      cliente_nombre: "",
    }));

    if (valor.trim().length < 2) {
      setClientes([]);
      return;
    }

    try {
      const response = await apiFetch(
        `/clientes/search_cliente?q=${encodeURIComponent(valor.trim())}`
      );

      let data = null;

      try {
        data = await response.json();
      } catch {
        data = null;
      }

      if (!response.ok || !Array.isArray(data)) {
        setClientes([]);
        return;
      }

      setClientes(data);
    } catch (error) {
      console.error("Error buscando cliente:", error);
      setClientes([]);
    }
  };

  const seleccionarCliente = (cliente) => {
    setForm((prev) => ({
      ...prev,
      id_cliente: cliente.id_cliente,
      cliente_nombre: cliente.nombre,
    }));

    setClienteBusqueda(cliente.nombre);
    setClientes([]);
  };

  const quitarCliente = () => {
    setForm((prev) => ({
      ...prev,
      id_cliente: "",
      cliente_nombre: "",
    }));

    setClienteBusqueda("");
    setClientes([]);
  };

  const agregarItem = () => {
    const nuevoItem = {
      rowId: crypto.randomUUID(),
      busqueda: "",
      resultados: [],
      id_producto: "",
      nombre_producto: "",
      lotes: [],
      id_lote: "",
      cantidad: "",
      precio_venta: "",
      stock_lote: 0,
      costo_lote: 0,
      fecha_lote: "",
      loadingLotes: false,
    };

    setItems((prev) => [...prev, nuevoItem]);
  };

  const eliminarItem = (rowId) => {
    setItems((prev) => prev.filter((item) => item.rowId !== rowId));
  };

  const actualizarItem = (rowId, cambios) => {
    setItems((prev) =>
      prev.map((item) =>
        item.rowId === rowId
          ? {
              ...item,
              ...cambios,
            }
          : item
      )
    );
  };

  const buscarProducto = async (rowId, valor) => {
    actualizarItem(rowId, {
      busqueda: valor,
      resultados: [],
      id_producto: "",
      nombre_producto: "",
      lotes: [],
      id_lote: "",
      stock_lote: 0,
      costo_lote: 0,
      fecha_lote: "",
    });

    if (valor.trim().length < 2) {
      return;
    }

    try {
      const response = await apiFetch(
        `/facturas_fianza/search_producto?q=${encodeURIComponent(
          valor.trim()
        )}`
      );

      let data = null;

      try {
        data = await response.json();
      } catch {
        data = null;
      }

      if (!response.ok || !Array.isArray(data)) {
        actualizarItem(rowId, { resultados: [] });
        return;
      }

      actualizarItem(rowId, { resultados: data });
    } catch (error) {
      console.error("Error buscando producto:", error);
      actualizarItem(rowId, { resultados: [] });
    }
  };

  const seleccionarProducto = async (rowId, producto) => {
    actualizarItem(rowId, {
      busqueda: producto.nombre,
      resultados: [],
      id_producto: producto.id_producto,
      nombre_producto: producto.nombre,
      lotes: [],
      id_lote: "",
      stock_lote: 0,
      costo_lote: 0,
      fecha_lote: "",
      loadingLotes: true,
    });

    try {
      const response = await apiFetch(
        `/facturas_fianza/lotes/${producto.id_producto}`
      );

      let data = null;

      try {
        data = await response.json();
      } catch {
        data = null;
      }

      if (!response.ok) {
        mostrarToast(data?.message || data?.error || "Error cargando lotes", "err");
        actualizarItem(rowId, {
          lotes: [],
          loadingLotes: false,
        });
        return;
      }

      const lotesDisponibles = Array.isArray(data) ? data : [];

      actualizarItem(rowId, {
        lotes: lotesDisponibles,
        loadingLotes: false,
      });

      if (lotesDisponibles.length === 0) {
        mostrarToast(
          "El producto no tiene lotes registrados en la bodega seleccionada",
          "info"
        );
      }
    } catch (error) {
      console.error("Error cargando lotes:", error);
      mostrarToast("No se pudieron cargar los lotes", "err");

      actualizarItem(rowId, {
        lotes: [],
        loadingLotes: false,
      });
    }
  };

  const seleccionarLote = (rowId, idLote) => {
    const item = items.find((i) => i.rowId === rowId);
    const lote = item?.lotes?.find((l) => String(l.id_lote) === String(idLote));

    if (!lote) {
      actualizarItem(rowId, {
        id_lote: "",
        stock_lote: 0,
        costo_lote: 0,
        fecha_lote: "",
      });
      return;
    }

    actualizarItem(rowId, {
      id_lote: lote.id_lote,
      stock_lote: Number(lote.cantidad_actual || 0),
      costo_lote: Number(lote.precio_compra || 0),
      fecha_lote: lote.fecha_ingreso || "",
    });

    if (Number(lote.cantidad_actual || 0) <= 0) {
      mostrarToast(`Lote con saldo ${plainNumber(lote.cantidad_actual)}. La venta se puede registrar y el inventario continuara en negativo.`, "info");
    }
  };

  const validarFormulario = () => {
    if (!Number(form.id_factura)) {
      mostrarToast("Ingrese el número de factura", "err");
      return false;
    }

    if (!form.fecha_venta) {
      mostrarToast("Ingrese la fecha de venta", "err");
      return false;
    }

    if (!Number(form.id_cliente)) {
      mostrarToast("Seleccione un cliente", "err");
      return false;
    }

    if (items.length === 0) {
      mostrarToast("Debe agregar al menos un producto", "err");
      return false;
    }

    for (let index = 0; index < items.length; index++) {
      const item = items[index];
      const fila = index + 1;

      if (!Number(item.id_producto)) {
        mostrarToast(`Seleccione el producto en la fila ${fila}`, "err");
        return false;
      }

      if (!Number(item.id_lote)) {
        mostrarToast(`Seleccione el lote en la fila ${fila}`, "err");
        return false;
      }

      if (!Number(item.cantidad) || Number(item.cantidad) <= 0) {
        mostrarToast(`Ingrese una cantidad válida en la fila ${fila}`, "err");
        return false;
      }

      if (!Number(item.precio_venta) || Number(item.precio_venta) <= 0) {
        mostrarToast(`Ingrese un precio válido en la fila ${fila}`, "err");
        return false;
      }

    }

    return true;
  };

  const registrarFactura = async (e) => {
    e.preventDefault();

    if (!validarFormulario()) return;

    const payload = {
      id_factura: Number(form.id_factura),
      fecha_venta: form.fecha_venta,
      id_cliente: Number(form.id_cliente),
      productos: items.map((item) => ({
        id_producto: Number(item.id_producto),
        id_lote: Number(item.id_lote),
        cantidad: Number(item.cantidad),
        precio_venta: Number(item.precio_venta),
      })),
    };

    try {
      setLoading(true);

      const response = await apiFetch(`/facturas_fianza/fianza`, {
        method: "POST",
        body: JSON.stringify(payload),
      });

      let data = null;

      try {
        data = await response.json();
      } catch {
        data = null;
      }

      if (!response.ok) {
        mostrarToast(
          data?.message || data?.error || "Error HTTP al guardar la factura",
          "err"
        );
        return;
      }

      if (data?.success === false) {
        mostrarToast(data?.message || "Error al guardar factura", "err");
        return;
      }

      const idFacturaFinal = data?.id_factura || payload.id_factura;
      setFacturaIdGuardada(idFacturaFinal);

      if (despieceCreditoRef.current?.tienePendiente()) {
        try {
          await despieceCreditoRef.current.guardar(idFacturaFinal);
        } catch (despieceError) {
          mostrarToast(
            `La factura #${idFacturaFinal} quedó guardada, pero el despiece no: ${despieceError.message}`,
            "err"
          );
          return;
        }
      }

      mostrarToast(data?.message || "Factura a crédito registrada correctamente", "ok");
    } catch (error) {
      console.error("Error registrando factura:", error);
      mostrarToast("No se pudo conectar con el servidor", "err");
    } finally {
      setLoading(false);
    }
  };

  const resolverIdDespieceCredito = async (idFactura) => {
    const guardado = despieceCreditoRef.current?.obtenerGuardado?.();
    const idGuardado = Number(guardado?.id_despiece || 0);

    if (idGuardado) {
      return idGuardado;
    }

    const response = await apiFetch(
      `/despieces/documento/VENTA_CREDITO/${encodeURIComponent(idFactura)}`
    );

    if (response.status === 404) {
      return 0;
    }

    const data = await response.json().catch(() => null);

    if (!response.ok) {
      throw new Error(
        data?.message ||
          data?.error ||
          "No se pudo consultar el despiece asociado a la venta a crédito"
      );
    }

    return Number(data?.despiece?.id_despiece || 0);
  };

  const descargarFacturaCredito = async () => {
    const idParaDescargar = Number(facturaIdGuardada || form.id_factura || 0);

    if (!idParaDescargar) {
      mostrarToast("Ingrese número de factura para descargar", "err");
      return;
    }

    try {
      const idDespiece = await resolverIdDespieceCredito(idParaDescargar);
      const ruta = idDespiece
        ? `/despieces/${idDespiece}/pdf/cliente`
        : `/imprimir_pdf_fianza/fianza/pdf/${encodeURIComponent(idParaDescargar)}`;

      await descargarPdfAutenticado({
        ruta,
        nombreArchivo: idDespiece
          ? `venta_credito_${idParaDescargar}_con_piezas.pdf`
          : `venta_credito_${idParaDescargar}.pdf`,
      });

      mostrarToast(
        idDespiece
          ? "Comprobante con lista de piezas descargado"
          : "Comprobante descargado. Esta venta todavía no tiene despiece asociado.",
        "ok"
      );
    } catch (error) {
      console.error("Error descargando venta a crédito:", error);
      mostrarToast(
        error.message || "No se pudo descargar el comprobante",
        "err"
      );
    }
  };

  const descargarOrdenCorteCredito = async () => {
    const idParaDescargar = Number(facturaIdGuardada || form.id_factura || 0);

    if (!idParaDescargar) {
      mostrarToast("Ingrese número de factura para descargar", "err");
      return;
    }

    try {
      const idDespiece = await resolverIdDespieceCredito(idParaDescargar);

      if (!idDespiece) {
        mostrarToast(
          "La venta a crédito todavía no tiene un despiece guardado.",
          "err"
        );
        return;
      }

      await descargarPdfAutenticado({
        ruta: `/despieces/${idDespiece}/pdf/produccion`,
        nombreArchivo: `orden_corte_credito_${idParaDescargar}.pdf`,
      });

      mostrarToast("Despiece para producción descargado", "ok");
    } catch (error) {
      console.error("Error descargando orden de corte:", error);
      mostrarToast(
        error.message || "No se pudo descargar el despiece de corte",
        "err"
      );
    }
  };

  const limpiarFormulario = () => {
    despieceCreditoRef.current?.reset();
    setFacturaIdGuardada(null);
    setForm({
      id_factura: "",
      fecha_venta: fechaActual(),
      id_cliente: "",
      cliente_nombre: "",
    });

    setClienteBusqueda("");
    setClientes([]);
    setItems([]);
  };

  return (
    <div className="credito-page">
      <section className="credito-hero">
        <div>
          <h2>🧾 Ventas a Crédito</h2>
          <p>
            Registra productos entregados a clientes registrados, seleccionando
            cliente, lote y precio de venta. El sistema controla el impacto en
            stock y genera comprobante de la factura.
          </p>
        </div>

        <div className="credito-hero-actions">
          <button
            type="button"
            className="credito-btn credito-btn-ghost"
            onClick={limpiarFormulario}
          >
            Limpiar formulario
          </button>

          <button
            type="button"
            className="credito-btn credito-btn-secondary"
            onClick={descargarFacturaCredito}
          >
            Descargar comprobante + piezas
          </button>

          <button
            type="button"
            className="credito-btn credito-btn-primary"
            onClick={descargarOrdenCorteCredito}
          >
            Descargar despiece de corte
          </button>
        </div>
      </section>

      <form onSubmit={registrarFactura}>
        <section className="credito-panel">
          <div className="credito-panel-header">
            <div>
              <h3>Datos de la factura a crédito</h3>
              <p>Completa la información principal antes de agregar productos.</p>
            </div>
          </div>

          <div className="credito-panel-body">
            <div className="credito-grid">
              <div className="credito-field">
                <label>Número de factura</label>
                <input
                  type="number"
                  name="id_factura"
                  value={form.id_factura}
                  onChange={handleFormChange}
                  placeholder="Ej: 10025"
                />
              </div>

              <div className="credito-field">
                <label>Fecha de venta</label>
                <input
                  type="date"
                  name="fecha_venta"
                  value={form.fecha_venta}
                  onChange={handleFormChange}
                />
              </div>

              <div className="credito-field credito-span-2 credito-search-wrap">
                <label>Buscar cliente</label>
                <input
                  type="text"
                  value={clienteBusqueda}
                  onChange={(e) => buscarClientes(e.target.value)}
                  placeholder="Escriba el nombre del cliente..."
                  autoComplete="off"
                />

                {clientes.length > 0 && (
                  <ul className="credito-results">
                    {clientes.map((cliente) => (
                      <li
                        key={cliente.id_cliente}
                        onClick={() => seleccionarCliente(cliente)}
                      >
                        <strong>{cliente.nombre}</strong>
                        <span>ID: {cliente.id_cliente}</span>
                      </li>
                    ))}
                  </ul>
                )}
              </div>

              <div className="credito-field">
                <label>ID Cliente</label>
                <input type="number" value={form.id_cliente} readOnly />
              </div>
            </div>

            {form.id_cliente && (
              <div className="credito-client-card">
                <div>
                  <strong>{form.cliente_nombre}</strong>
                  <span>ID: {form.id_cliente}</span>
                </div>

                <button
                  type="button"
                  className="credito-btn credito-btn-ghost"
                  onClick={quitarCliente}
                >
                  Cambiar
                </button>
              </div>
            )}

            <div className="credito-section-divider">
              <div>
                <h3>Productos de la factura</h3>
                <p>
                  Agrega productos, selecciona el lote y valida cantidades antes
                  de registrar.
                </p>
              </div>

              <button
                type="button"
                className="credito-btn credito-btn-ghost"
                onClick={agregarItem}
              >
                + Añadir producto
              </button>
            </div>

            <div className="credito-table-wrap">
              <table className="credito-table">
                <thead>
                  <tr>
                    <th>Producto</th>
                    <th>ID</th>
                    <th>Lote</th>
                    <th>Cantidad</th>
                    <th>Precio venta</th>
                    <th>Total</th>
                    <th>Acción</th>
                  </tr>
                </thead>

                <tbody>
                  {items.length === 0 ? (
                    <tr>
                      <td colSpan="7" className="credito-empty-row">
                        No hay productos agregados. Usa el botón “Añadir
                        producto”.
                      </td>
                    </tr>
                  ) : (
                    items.map((item, index) => {
                      const totalItem =
                        Number(item.cantidad || 0) *
                        Number(item.precio_venta || 0);

                      const cantidadMayorStock =
                        Number(item.id_lote) > 0 &&
                        Number(item.cantidad || 0) > Number(item.stock_lote || 0);

                      return (
                        <tr key={item.rowId}>
                          <td className="credito-product-cell">
                            <div className="credito-search-wrap">
                              <input
                                type="text"
                                value={item.busqueda}
                                onChange={(e) =>
                                  buscarProducto(item.rowId, e.target.value)
                                }
                                placeholder="Buscar producto..."
                                autoComplete="off"
                              />

                              {item.resultados.length > 0 && (
                                <ul className="credito-results">
                                  {item.resultados.map((producto) => (
                                    <li
                                      key={producto.id_producto}
                                      onClick={() =>
                                        seleccionarProducto(item.rowId, producto)
                                      }
                                    >
                                      <strong>{producto.nombre}</strong>
                                      <span>
                                        Compra: {money(producto.precio_compra)} ·
                                        Stock: {producto.stock}
                                      </span>
                                    </li>
                                  ))}
                                </ul>
                              )}
                            </div>
                          </td>

                          <td>
                            <input value={item.id_producto} readOnly />
                          </td>

                          <td>
                            <select
                              value={item.id_lote}
                              onChange={(e) =>
                                seleccionarLote(item.rowId, e.target.value)
                              }
                            >
                              <option value="">
                                {item.loadingLotes
                                  ? "Cargando lotes..."
                                  : item.id_producto
                                  ? "Seleccionar lote"
                                  : "Primero busca un producto"}
                              </option>

                              {item.lotes.map((lote) => {
                                const stock = Number(lote.cantidad_actual || 0);
                                const estado =
                                  stock < 0
                                    ? "SALDO NEGATIVO"
                                    : stock === 0
                                    ? "SALDO CERO"
                                    : stock <= 5
                                    ? "STOCK BAJO"
                                    : "DISPONIBLE";

                                return (
                                  <option key={lote.id_lote} value={lote.id_lote}>
                                    {estado} · Lote #{lote.id_lote} · {lote.propietario_tipo === "INVERSIONISTA" ? lote.propietario_nombre : "Empresa"} · Costo{" "}
                                    {money(lote.precio_compra)} · Stock{" "}
                                    {plainNumber(lote.cantidad_actual)}
                                  </option>
                                );
                              })}
                            </select>

                            {item.id_lote && (
                              <div className="credito-lote-helper">
                                <strong>
                                  Stock: {plainNumber(item.stock_lote)} un.
                                </strong>{" "}
                                · Costo: {money(item.costo_lote)} · Entrada:{" "}
                                {item.fecha_lote || "Sin fecha"}
                              </div>
                            )}
                          </td>

                          <td>
                            <input
                              type="number"
                              min="0"
                              step="0.01"
                              value={item.cantidad}
                              onChange={(e) =>
                                actualizarItem(item.rowId, {
                                  cantidad: e.target.value,
                                })
                              }
                              className={cantidadMayorStock ? "input-error" : ""}
                              placeholder="0"
                            />
                          </td>

                          <td>
                            <input
                              type="number"
                              min="0"
                              step="0.01"
                              value={item.precio_venta}
                              onChange={(e) =>
                                actualizarItem(item.rowId, {
                                  precio_venta: e.target.value,
                                })
                              }
                              placeholder="0"
                            />
                          </td>

                          <td>
                            <input
                              type="text"
                              value={money(totalItem)}
                              className="credito-total-input"
                              readOnly
                            />
                          </td>

                          <td>
                            <button
                              type="button"
                              className="credito-delete-btn"
                              onClick={() => eliminarItem(item.rowId)}
                              title={`Eliminar fila ${index + 1}`}
                            >
                              ✕
                            </button>
                          </td>
                        </tr>
                      );
                    })
                  )}
                </tbody>
              </table>
            </div>
          </div>
        </section>

        <div className="credito-despiece-section">
          <DespieceSketchCut
                    ref={despieceCreditoRef}
                    documentoTipo="VENTA_CREDITO"
                    documentoId={facturaIdGuardada || form.id_factura}
                    clienteNombre={form.cliente_nombre || clienteBusqueda}
                    titulo="Despiece para venta a crédito"
                  />
        </div>

        <section className="credito-summary-layout">
          <article className="credito-summary-card credito-main-summary">
            <div className="credito-summary-header">
              <h3>Resumen de la factura</h3>
            </div>

            <div className="credito-summary-body">
              <div className="credito-total-box">
                <span>Total general</span>
                <strong>{money(resumen.total)}</strong>
              </div>

              <div className="credito-mini-stats">
                <div>
                  <span>Items</span>
                  <strong>{resumen.itemsValidos}</strong>
                </div>

                <div>
                  <span>Unidades</span>
                  <strong>{plainNumber(resumen.unidades)}</strong>
                </div>

                <div>
                  <span>Promedio item</span>
                  <strong>{money(resumen.promedioItem)}</strong>
                </div>

                <div>
                  <span>Factura</span>
                  <strong>{form.id_factura || "—"}</strong>
                </div>
              </div>

              <div className="credito-summary-actions">
                <button
                  type="submit"
                  className="credito-btn credito-btn-save"
                  disabled={loading}
                >
                  {loading ? "Registrando..." : "Registrar venta a crédito"}
                </button>

                <button
                  type="button"
                  className="credito-btn credito-btn-primary"
                  onClick={descargarFacturaCredito}
                >
                  Descargar comprobante + piezas
                </button>

                <button
                  type="button"
                  className="credito-btn credito-btn-primary"
                  onClick={descargarOrdenCorteCredito}
                >
                  Descargar despiece de corte
                </button>

                <button
                  type="button"
                  className="credito-btn credito-btn-ghost"
                  onClick={agregarItem}
                >
                  Agregar otro item
                </button>

                <button
                  type="button"
                  className="credito-btn credito-btn-ghost"
                  onClick={limpiarFormulario}
                >
                  Nueva factura
                </button>
              </div>
            </div>
          </article>

          <article className="credito-summary-card">
            <div className="credito-summary-header">
              <h3>Control operativo</h3>
            </div>

            <div className="credito-tips">
              <div>
                <span>1</span>
                <p>
                  Selecciona siempre el lote correcto. El lote define de dónde se
                  descuenta el stock.
                </p>
              </div>

              <div>
                <span>2</span>
                <p>
                  Valida el total antes de registrar. Al guardar, la factura
                  afecta cartera y existencias.
                </p>
              </div>

              <div>
                <span>3</span>
                <p>
                  Después de guardar, puedes imprimir el comprobante usando el
                  número de factura.
                </p>
              </div>
            </div>
          </article>
        </section>
      </form>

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
    </div>
  );
}

export default Fianzas;