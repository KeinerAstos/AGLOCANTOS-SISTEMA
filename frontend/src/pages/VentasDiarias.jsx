import { useEffect, useMemo, useState } from "react";
import { apiFetch } from "../api/client.js";
import API_URL from "../api/api.js";

function VentasDiarias() {
  const [tipoVenta, setTipoVenta] = useState("rapida");

  // ===============================
  // VENTA RÁPIDA
  // ===============================
  const [busqueda, setBusqueda] = useState("");
  const [resultados, setResultados] = useState([]);
  const [productoSeleccionado, setProductoSeleccionado] = useState(null);

  const [lotes, setLotes] = useState([]);
  const [loteSeleccionado, setLoteSeleccionado] = useState(null);

  const [modalAbierto, setModalAbierto] = useState(false);

  const [historialDias, setHistorialDias] = useState([]);
  const [historialPage, setHistorialPage] = useState(1);
  const [historialHasMore, setHistorialHasMore] = useState(false);
  const [historialLoading, setHistorialLoading] = useState(false);
  const [fechaFiltro, setFechaFiltro] = useState("");

  const [form, setForm] = useState({
    cantidad_venta: "",
    precio_venta: "",
    fecha_venta: "",
  });

  // ===============================
  // VENTA FACTURADA
  // ===============================
  const [facturaIdGuardada, setFacturaIdGuardada] = useState(null);

  const [facturaForm, setFacturaForm] = useState({
    id_factura: "",
    fecha_cancelacion: "",
    searchCliente: "",
    id_cliente: "",
    clienteNombre: "",
    clienteDireccion: "",
  });

  const [clientesFactura, setClientesFactura] = useState([]);
  const [productosFactura, setProductosFactura] = useState([]);

  const [loading, setLoading] = useState(false);
  const [loadingFactura, setLoadingFactura] = useState(false);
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

  const fechaActual = () => {
    const hoy = new Date();
    return hoy.toISOString().split("T")[0];
  };

  const money = (value) =>
    Number(value || 0).toLocaleString("es-CO", {
      style: "currency",
      currency: "COP",
      maximumFractionDigits: 0,
    });

  const number = (value) =>
    Number(value || 0).toLocaleString("es-CO", {
      minimumFractionDigits: 0,
      maximumFractionDigits: 2,
    });

  const leerJsonSeguro = async (response) => {
    try {
      return await response.json();
    } catch {
      return null;
    }
  };

  useEffect(() => {
    const hoy = fechaActual();

    setForm((prev) => ({
      ...prev,
      fecha_venta: hoy,
    }));

    setFacturaForm((prev) => ({
      ...prev,
      fecha_cancelacion: hoy,
    }));
  }, []);

  const normalizarFecha = (fecha) => {
    if (!fecha) return "Sin fecha";

    if (fecha instanceof Date) {
      return fecha.toISOString().split("T")[0];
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

  const formatearFechaLote = (fecha) => {
    if (!fecha) return "Sin fecha";

    const fechaObj = new Date(fecha);

    if (Number.isNaN(fechaObj.getTime())) {
      return fecha;
    }

    return fechaObj.toLocaleDateString("es-CO", {
      day: "2-digit",
      month: "short",
      year: "numeric",
    });
  };

  const stockClass = (stock) => {
    const value = Number(stock || 0);

    if (value <= 0) return "stock-negativo";
    return "stock-positivo";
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

  // ===============================
  // VENTA RÁPIDA
  // ===============================
  const buscarProductos = async (valor) => {
    setBusqueda(valor);
    setProductoSeleccionado(null);
    setLoteSeleccionado(null);
    setLotes([]);

    if (!valor.trim()) {
      setResultados([]);
      return;
    }

    try {
      const response = await apiFetch(
        `/inventario/search?q=${encodeURIComponent(valor.trim())}`
      );

      const data = await leerJsonSeguro(response);

      if (!response.ok || !Array.isArray(data)) {
        setResultados([]);
        return;
      }

      setResultados(data);
    } catch (error) {
      console.error("Error buscando productos:", error);
      setResultados([]);
    }
  };

  const seleccionarProducto = async (producto) => {
    setProductoSeleccionado(producto);
    setBusqueda(producto.nombre);
    setResultados([]);
    setLotes([]);
    setLoteSeleccionado(null);

    try {
      const response = await apiFetch(
        `/inventario/lotes/${producto.id_producto}`
      );

      const data = await leerJsonSeguro(response);

      if (!response.ok) {
        mostrarToast(
          data?.message || data?.error || "Error cargando lotes",
          "err"
        );
        return;
      }

      if (!Array.isArray(data) || data.length === 0) {
        mostrarToast("Este producto no tiene lotes disponibles", "info");
        return;
      }

      setLotes(data);
    } catch (error) {
      console.error("Error cargando lotes:", error);
      mostrarToast("No se pudieron cargar los lotes", "err");
    }
  };

  const seleccionarLote = (lote) => {
    setLoteSeleccionado(lote);
  };

  const handleChange = (e) => {
    const { name, value } = e.target;

    setForm((prev) => ({
      ...prev,
      [name]: value,
    }));
  };

  const limpiarFormulario = () => {
    setBusqueda("");
    setResultados([]);
    setProductoSeleccionado(null);
    setLotes([]);
    setLoteSeleccionado(null);

    setForm({
      cantidad_venta: "",
      precio_venta: "",
      fecha_venta: fechaActual(),
    });
  };

  const registrarVenta = async (e) => {
    e.preventDefault();

    if (!productoSeleccionado) {
      mostrarToast("Selecciona un producto", "err");
      return;
    }

    if (!loteSeleccionado) {
      mostrarToast("Selecciona un lote", "err");
      return;
    }

    const cantidad = Number(form.cantidad_venta);
    const precio = Number(form.precio_venta);

    if (!cantidad || cantidad <= 0) {
      mostrarToast("La cantidad debe ser mayor a cero", "err");
      return;
    }

    if (!precio || precio <= 0) {
      mostrarToast("El precio debe ser mayor a cero", "err");
      return;
    }

    if (!form.fecha_venta) {
      mostrarToast("Selecciona una fecha", "err");
      return;
    }

    const payload = {
      id_producto: Number(productoSeleccionado.id_producto),
      id_lote: Number(loteSeleccionado.id_lote),
      cantidad_venta: cantidad,
      precio_venta: precio,
      fecha_venta: form.fecha_venta,
    };

    try {
      setLoading(true);

      const response = await apiFetch("/ventas", {
        method: "POST",
        body: JSON.stringify(payload),
      });

      const data = await leerJsonSeguro(response);

      if (!response.ok) {
        mostrarToast(
          data?.message || data?.error || "Error al registrar venta",
          "err"
        );
        return;
      }

      if (data?.success === false) {
        mostrarToast(data?.message || "Error al registrar venta", "err");
        return;
      }

      mostrarToast(data?.message || "¡Venta registrada correctamente!", "ok");
      limpiarFormulario();

      if (modalAbierto) {
        await cargarHistorial({
          page: 1,
          fecha: fechaFiltro,
        });
      }
    } catch (error) {
      console.error("Error registrando venta:", error);
      mostrarToast("No se pudo conectar con el servidor", "err");
    } finally {
      setLoading(false);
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
  // VENTA FACTURADA
  // ===============================
  const limpiarFactura = () => {
    setFacturaIdGuardada(null);
    setClientesFactura([]);
    setProductosFactura([]);

    setFacturaForm({
      id_factura: "",
      fecha_cancelacion: fechaActual(),
      searchCliente: "",
      id_cliente: "",
      clienteNombre: "",
      clienteDireccion: "",
    });
  };

  const handleFacturaForm = (e) => {
    const { name, value } = e.target;

    setFacturaForm((prev) => ({
      ...prev,
      [name]: value,
    }));
  };

  const buscarClientesFactura = async (valor) => {
    setFacturaForm((prev) => ({
      ...prev,
      searchCliente: valor,
      id_cliente: "",
      clienteNombre: "",
      clienteDireccion: "",
    }));

    if (valor.trim().length < 2) {
      setClientesFactura([]);
      return;
    }

    try {
      const response = await apiFetch(
        `/facturas_cancelar/clientes?q=${encodeURIComponent(
          valor.trim()
        )}`
      );

      const data = await leerJsonSeguro(response);

      if (!response.ok || !Array.isArray(data)) {
        setClientesFactura([]);
        return;
      }

      setClientesFactura(data);
    } catch (error) {
      console.error("Error buscando clientes:", error);
      setClientesFactura([]);
    }
  };

  const seleccionarClienteFactura = (cliente) => {
    setFacturaForm((prev) => ({
      ...prev,
      searchCliente: cliente.nombre || "",
      id_cliente: cliente.id_cliente || "",
      clienteNombre: cliente.nombre || "",
      clienteDireccion: cliente.direccion || "",
    }));

    setClientesFactura([]);
  };

  const agregarProductoFactura = () => {
    const id = crypto.randomUUID
      ? crypto.randomUUID()
      : `${Date.now()}-${Math.random()}`;

    setProductosFactura((prev) => [
      ...prev,
      {
        rowId: id,
        busqueda: "",
        resultados: [],
        id_producto: "",
        nombre: "",
        lotes: [],
        id_lote: "",
        cantidad: "",
        precio_venta: "",
        loteSeleccionado: null,
      },
    ]);
  };

  const quitarProductoFactura = (rowId) => {
    setProductosFactura((prev) => prev.filter((item) => item.rowId !== rowId));
  };

  const actualizarProductoFactura = (rowId, cambios) => {
    setProductosFactura((prev) =>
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

  const buscarProductoFactura = async (rowId, valor) => {
    actualizarProductoFactura(rowId, {
      busqueda: valor,
      resultados: [],
      id_producto: "",
      nombre: "",
      lotes: [],
      id_lote: "",
      loteSeleccionado: null,
    });

    if (valor.trim().length < 2) {
      return;
    }

    try {
      const response = await apiFetch(
        `/facturas_cancelar/productos?q=${encodeURIComponent(
          valor.trim()
        )}`
      );

      const data = await leerJsonSeguro(response);

      if (!response.ok || !Array.isArray(data)) {
        actualizarProductoFactura(rowId, {
          resultados: [],
        });
        return;
      }

      actualizarProductoFactura(rowId, {
        resultados: data,
      });
    } catch (error) {
      console.error("Error buscando producto para factura:", error);
      actualizarProductoFactura(rowId, {
        resultados: [],
      });
    }
  };

  const seleccionarProductoFactura = async (rowId, producto) => {
    actualizarProductoFactura(rowId, {
      busqueda: producto.nombre || "",
      nombre: producto.nombre || "",
      id_producto: producto.id_producto || "",
      resultados: [],
      lotes: [],
      id_lote: "",
      loteSeleccionado: null,
      cantidad: "",
      precio_venta: "",
    });

    try {
      const response = await apiFetch(
        `/facturas_cancelar/lotes/${producto.id_producto}`
      );

      const data = await leerJsonSeguro(response);

      if (!response.ok || !Array.isArray(data)) {
        mostrarToast(
          data?.message || data?.error || "Error cargando lotes del producto",
          "err"
        );
        return;
      }

      actualizarProductoFactura(rowId, {
        lotes: data,
      });

      if (data.length === 0) {
        mostrarToast("Este producto no tiene lotes disponibles", "info");
      }
    } catch (error) {
      console.error("Error cargando lotes factura:", error);
      mostrarToast("No se pudieron cargar los lotes", "err");
    }
  };

  const seleccionarLoteFactura = (rowId, idLote) => {
    setProductosFactura((prev) =>
      prev.map((item) => {
        if (item.rowId !== rowId) return item;

        const lote = item.lotes.find(
          (l) => String(l.id_lote) === String(idLote)
        );

        return {
          ...item,
          id_lote: idLote,
          loteSeleccionado: lote || null,
        };
      })
    );
  };

  const totalFactura = useMemo(() => {
    return productosFactura.reduce((total, item) => {
      return (
        total +
        Number(item.cantidad || 0) * Number(item.precio_venta || 0)
      );
    }, 0);
  }, [productosFactura]);

  const resumenFactura = useMemo(() => {
    const items = productosFactura.filter((item) => {
      return (
        Number(item.id_producto || 0) > 0 ||
        Number(item.id_lote || 0) > 0 ||
        Number(item.cantidad || 0) > 0 ||
        Number(item.precio_venta || 0) > 0
      );
    });

    const unidades = productosFactura.reduce((total, item) => {
      return total + Number(item.cantidad || 0);
    }, 0);

    return {
      items: items.length,
      unidades,
      promedio: items.length > 0 ? totalFactura / items.length : 0,
    };
  }, [productosFactura, totalFactura]);

  const registrarVentaFacturada = async () => {
    const productos = productosFactura
      .map((item) => ({
        id_producto: Number(item.id_producto),
        id_lote: Number(item.id_lote),
        cantidad: Number(item.cantidad),
        precio_venta: Number(item.precio_venta),
      }))
      .filter((item) => {
        return (
          item.id_producto ||
          item.id_lote ||
          item.cantidad ||
          item.precio_venta
        );
      });

    const payload = {
      id_factura: Number(facturaForm.id_factura),
      fecha_cancelacion: facturaForm.fecha_cancelacion,
      id_cliente: Number(facturaForm.id_cliente),
      productos,
    };

    if (!payload.id_factura) {
      mostrarToast("Ingresa el número de factura", "err");
      return;
    }

    if (!payload.fecha_cancelacion) {
      mostrarToast("Selecciona la fecha de la factura", "err");
      return;
    }

    if (!payload.id_cliente) {
      mostrarToast("Selecciona un cliente desde el buscador", "err");
      return;
    }

    if (productos.length === 0) {
      mostrarToast("Agrega al menos un producto a la factura", "err");
      return;
    }

    for (let i = 0; i < productos.length; i++) {
      const item = productos[i];

      if (!item.id_producto) {
        mostrarToast(`Selecciona el producto en la fila ${i + 1}`, "err");
        return;
      }

      if (!item.id_lote) {
        mostrarToast(`Selecciona el lote en la fila ${i + 1}`, "err");
        return;
      }

      if (!item.cantidad || item.cantidad <= 0) {
        mostrarToast(`Ingresa una cantidad válida en la fila ${i + 1}`, "err");
        return;
      }

      if (!item.precio_venta || item.precio_venta <= 0) {
        mostrarToast(`Ingresa un precio válido en la fila ${i + 1}`, "err");
        return;
      }
    }

    try {
      setLoadingFactura(true);

      const response = await apiFetch(`/facturas_cancelar`, {
        method: "POST",
        body: JSON.stringify(payload),
      });

      const data = await leerJsonSeguro(response);

      if (!response.ok) {
        mostrarToast(
          data?.message || data?.error || "Error registrando venta facturada",
          "err"
        );
        return;
      }

      if (data?.ok || data?.success) {
        setFacturaIdGuardada(data.id_factura || payload.id_factura);
        mostrarToast(
          data.message || "Venta facturada registrada correctamente",
          "ok"
        );

        if (modalAbierto) {
          await cargarHistorial({
            page: 1,
            fecha: fechaFiltro,
          });
        }

        return;
      }

      mostrarToast(
        data?.message || data?.error || "No se pudo registrar la factura",
        "err"
      );
    } catch (error) {
      console.error("Error registrando venta facturada:", error);
      mostrarToast("No se pudo conectar con el servidor", "err");
    } finally {
      setLoadingFactura(false);
    }
  };

  const imprimirFactura = () => {
    const idParaImprimir = facturaIdGuardada || facturaForm.id_factura;

    if (!idParaImprimir) {
      mostrarToast("Primero ingresa o guarda una factura", "err");
      return;
    }

    window.open(
      `${API_URL}/facturas_cancelar/pdf/${idParaImprimir}`,
      "_blank"
    );
  };

  // ===============================
  // RENDER
  // ===============================
  return (
    <div className="ventas-dark-page">
      <div className="ventas-main">
        <div className="ventas-page-head">
          <div>
            <h1 className="ventas-title">💰 Ventas Diarias</h1>
            <p className="ventas-subtitle">
              Registra ventas rápidas o ventas facturadas asociadas a un cliente.
            </p>
          </div>

          <button className="ventas-btn-historial" onClick={abrirModal}>
            📅 Ver historial
          </button>
        </div>

        <div className="ventas-mode-tabs">
          <button
            type="button"
            className={tipoVenta === "rapida" ? "active" : ""}
            onClick={() => setTipoVenta("rapida")}
          >
            🧾 Venta rápida
          </button>

          <button
            type="button"
            className={tipoVenta === "facturada" ? "active" : ""}
            onClick={() => {
              setTipoVenta("facturada");

              if (productosFactura.length === 0) {
                agregarProductoFactura();
              }
            }}
          >
            📄 Venta facturada
          </button>
        </div>

        {tipoVenta === "rapida" && (
          <section className="ventas-form-card">
            <div className="ventas-form-header">
              <div className="ventas-form-icon">🛍️</div>
              <div>
                <h3>Nueva venta rápida</h3>
                <p>Venta directa sin cliente obligatorio</p>
              </div>
            </div>

            <form className="ventas-form-body" onSubmit={registrarVenta}>
              <div className="ventas-form-grid">
                <div className="ventas-form-group ventas-span-2 ventas-search-wrap">
                  <label>Buscar producto</label>
                  <input
                    type="text"
                    value={busqueda}
                    onChange={(e) => buscarProductos(e.target.value)}
                    placeholder="Escribe el nombre del producto..."
                    autoComplete="off"
                  />

                  {resultados.length > 0 && (
                    <ul className="ventas-results">
                      {resultados.map((producto) => (
                        <li
                          key={producto.id_producto}
                          onClick={() => seleccionarProducto(producto)}
                        >
                          {producto.nombre}
                        </li>
                      ))}
                    </ul>
                  )}
                </div>

                {productoSeleccionado && (
                  <div className="ventas-producto-seleccionado ventas-span-2">
                    Producto seleccionado:{" "}
                    <strong>{productoSeleccionado.nombre}</strong>
                  </div>
                )}

                {lotes.length > 0 && (
                  <div className="ventas-lotes-section ventas-span-2">
                    <div className="ventas-lotes-label">Selecciona el lote</div>

                    <div className="ventas-lote-grid">
                      {lotes.map((lote) => {
                        const cantidad = Number(lote.cantidad_actual || 0);
                        const esDeuda = cantidad < 0;
                        const seleccionado =
                          loteSeleccionado &&
                          String(loteSeleccionado.id_lote) ===
                          String(lote.id_lote);

                        return (
                          <button
                            type="button"
                            key={lote.id_lote}
                            className={`ventas-lote-card ${seleccionado ? "seleccionado" : ""
                              }`}
                            onClick={() => seleccionarLote(lote)}
                          >
                            <div className="ventas-lote-top">
                              <div className="ventas-lote-precio">
                                {money(lote.precio_compra || 0)}
                              </div>

                              <span
                                className={`ventas-badge-stock ${esDeuda ? "stock-negativo" : "stock-positivo"
                                  }`}
                              >
                                {esDeuda ? "⚠" : "✓"} {Math.abs(cantidad)} un.
                              </span>
                            </div>

                            <div className="ventas-lote-fecha">
                              {esDeuda ? "Deuda" : "Stock"} · Entrada:{" "}
                              {formatearFechaLote(lote.fecha_ingreso)}
                            </div>
                          </button>
                        );
                      })}
                    </div>
                  </div>
                )}

                <div className="ventas-form-group">
                  <label>Cantidad</label>
                  <input
                    type="number"
                    name="cantidad_venta"
                    value={form.cantidad_venta}
                    onChange={handleChange}
                    step="0.01"
                    placeholder="0"
                  />
                </div>

                <div className="ventas-form-group">
                  <label>Precio de venta por unidad</label>
                  <input
                    type="number"
                    name="precio_venta"
                    value={form.precio_venta}
                    onChange={handleChange}
                    step="0.01"
                    placeholder="$0"
                  />
                </div>

                <div className="ventas-form-group ventas-span-2">
                  <label>Fecha de venta</label>
                  <input
                    type="date"
                    name="fecha_venta"
                    value={form.fecha_venta}
                    onChange={handleChange}
                  />
                </div>

                <div className="ventas-span-2">
                  <button
                    type="submit"
                    className="ventas-btn-submit"
                    disabled={loading}
                  >
                    {loading ? "Registrando..." : "✓ Finalizar venta rápida"}
                  </button>
                </div>
              </div>
            </form>
          </section>
        )}

        {tipoVenta === "facturada" && (
          <section className="ventas-form-card ventas-facturada-card">
            <div className="ventas-form-header">
              <div className="ventas-form-icon">📄</div>
              <div>
                <h3>Venta facturada</h3>
                <p>Venta asociada a cliente, número de factura y varios productos</p>
              </div>
            </div>

            <div className="ventas-form-body">
              <div className="ventas-factura-datos">
                <div className="ventas-form-group">
                  <label>Número de factura</label>
                  <input
                    type="number"
                    name="id_factura"
                    value={facturaForm.id_factura}
                    onChange={handleFacturaForm}
                    placeholder="Ej: 10025"
                  />
                </div>

                <div className="ventas-form-group">
                  <label>Fecha de factura</label>
                  <input
                    type="date"
                    name="fecha_cancelacion"
                    value={facturaForm.fecha_cancelacion}
                    onChange={handleFacturaForm}
                  />
                </div>

                <div className="ventas-form-group ventas-search-wrap">
                  <label>Buscar cliente</label>
                  <input
                    type="text"
                    value={facturaForm.searchCliente}
                    onChange={(e) => buscarClientesFactura(e.target.value)}
                    placeholder="Escribe el nombre del cliente..."
                    autoComplete="off"
                  />

                  {clientesFactura.length > 0 && (
                    <ul className="ventas-results">
                      {clientesFactura.map((cliente) => (
                        <li
                          key={cliente.id_cliente}
                          onClick={() => seleccionarClienteFactura(cliente)}
                        >
                          <strong>{cliente.nombre}</strong>
                          <br />
                          <small>
                            ID {cliente.id_cliente} ·{" "}
                            {cliente.direccion || "Sin dirección"}
                          </small>
                        </li>
                      ))}
                    </ul>
                  )}
                </div>

                <div className="ventas-form-group">
                  <label>ID cliente</label>
                  <input
                    type="number"
                    value={facturaForm.id_cliente}
                    readOnly
                    placeholder="—"
                  />
                </div>
              </div>

              {facturaForm.id_cliente && (
                <div className="ventas-producto-seleccionado">
                  Cliente seleccionado:{" "}
                  <strong>{facturaForm.clienteNombre}</strong>
                  {facturaForm.clienteDireccion
                    ? ` · ${facturaForm.clienteDireccion}`
                    : ""}
                </div>
              )}

              <div className="ventas-factura-toolbar">
                <div>
                  <h3>Productos de la factura</h3>
                  <p>Agrega los productos que van asociados al comprobante.</p>
                </div>

                <button
                  type="button"
                  className="ventas-btn-filter"
                  onClick={agregarProductoFactura}
                >
                  + Añadir producto
                </button>
              </div>

              <div className="ventas-factura-table-wrap">
                <table className="ventas-factura-table">
                  <thead>
                    <tr>
                      <th>Producto</th>
                      <th>ID</th>
                      <th>Lote</th>
                      <th>Cantidad</th>
                      <th>Precio</th>
                      <th>Total</th>
                      <th></th>
                    </tr>
                  </thead>

                  <tbody>
                    {productosFactura.length === 0 ? (
                      <tr>
                        <td colSpan="7" className="ventas-empty-row">
                          No hay productos agregados.
                        </td>
                      </tr>
                    ) : (
                      productosFactura.map((item, index) => {
                        const totalItem =
                          Number(item.cantidad || 0) *
                          Number(item.precio_venta || 0);

                        return (
                          <tr key={item.rowId}>
                            <td>
                              <div className="ventas-search-wrap">
                                <input
                                  type="text"
                                  value={item.busqueda}
                                  onChange={(e) =>
                                    buscarProductoFactura(
                                      item.rowId,
                                      e.target.value
                                    )
                                  }
                                  placeholder="Buscar producto..."
                                  autoComplete="off"
                                />

                                {item.resultados.length > 0 && (
                                  <ul className="ventas-results">
                                    {item.resultados.map((producto) => (
                                      <li
                                        key={producto.id_producto}
                                        onClick={() =>
                                          seleccionarProductoFactura(
                                            item.rowId,
                                            producto
                                          )
                                        }
                                      >
                                        <strong>{producto.nombre}</strong>
                                        <br />
                                        <small>
                                          ID {producto.id_producto} · Stock{" "}
                                          {number(producto.stock || 0)}
                                        </small>
                                      </li>
                                    ))}
                                  </ul>
                                )}
                              </div>
                            </td>

                            <td>
                              <input
                                type="number"
                                value={item.id_producto}
                                readOnly
                              />
                            </td>

                            <td>
                              <select
                                value={item.id_lote}
                                onChange={(e) =>
                                  seleccionarLoteFactura(
                                    item.rowId,
                                    e.target.value
                                  )
                                }
                              >
                                <option value="">
                                  {item.id_producto
                                    ? "Seleccionar lote"
                                    : "Producto primero"}
                                </option>

                                {item.lotes.map((lote) => (
                                  <option
                                    key={lote.id_lote}
                                    value={lote.id_lote}
                                  >
                                    Lote {lote.id_lote} · Stock{" "}
                                    {number(lote.cantidad_actual)} · Costo{" "}
                                    {money(lote.precio_compra || 0)}
                                  </option>
                                ))}
                              </select>

                              {item.loteSeleccionado && (
                                <div className="ventas-lote-helper">
                                  Stock disponible:{" "}
                                  <strong>
                                    {number(
                                      item.loteSeleccionado.cantidad_actual
                                    )}
                                  </strong>{" "}
                                  · Entrada:{" "}
                                  {formatearFechaLote(
                                    item.loteSeleccionado.fecha_ingreso
                                  )}
                                </div>
                              )}
                            </td>

                            <td>
                              <input
                                type="number"
                                step="0.01"
                                value={item.cantidad}
                                onChange={(e) =>
                                  actualizarProductoFactura(item.rowId, {
                                    cantidad: e.target.value,
                                  })
                                }
                                placeholder="0"
                              />
                            </td>

                            <td>
                              <input
                                type="number"
                                step="0.01"
                                value={item.precio_venta}
                                onChange={(e) =>
                                  actualizarProductoFactura(item.rowId, {
                                    precio_venta: e.target.value,
                                  })
                                }
                                placeholder="0"
                              />
                            </td>

                            <td>
                              <input
                                className="ventas-total-readonly"
                                value={money(totalItem)}
                                readOnly
                              />
                            </td>

                            <td>
                              <button
                                type="button"
                                className="ventas-btn-delete"
                                onClick={() =>
                                  quitarProductoFactura(item.rowId)
                                }
                                title={`Quitar fila ${index + 1}`}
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

              <div className="ventas-factura-summary">
                <article className="total">
                  <span>Total factura</span>
                  <strong>{money(totalFactura)}</strong>
                </article>

                <article>
                  <span>Items</span>
                  <strong>{resumenFactura.items}</strong>
                </article>

                <article>
                  <span>Unidades</span>
                  <strong>{number(resumenFactura.unidades)}</strong>
                </article>

                <article>
                  <span>Promedio item</span>
                  <strong>{money(resumenFactura.promedio)}</strong>
                </article>

                <article>
                  <span>Factura</span>
                  <strong>
                    {facturaForm.id_factura
                      ? `#${facturaForm.id_factura}`
                      : "—"}
                  </strong>
                </article>
              </div>

              <div className="ventas-factura-actions">
                <button
                  type="button"
                  className="ventas-btn-filter ventas-btn-filter-secondary"
                  onClick={limpiarFactura}
                >
                  Limpiar
                </button>

                <button
                  type="button"
                  className="ventas-btn-filter ventas-btn-filter-secondary"
                  onClick={imprimirFactura}
                >
                  Imprimir factura
                </button>

                <button
                  type="button"
                  className="ventas-btn-submit"
                  disabled={loadingFactura}
                  onClick={registrarVentaFacturada}
                >
                  {loadingFactura
                    ? "Registrando..."
                    : "✓ Guardar venta facturada"}
                </button>
              </div>
            </div>
          </section>
        )}
      </div>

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
    </div>
  );
}

export default VentasDiarias;