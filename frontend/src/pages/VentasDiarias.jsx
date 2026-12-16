
import { useEffect, useMemo, useRef, useState } from "react";
import { apiFetch } from "../api/client.js";
import DespieceSketchCut from "../components/DespieceSketchCut.jsx";
import { descargarPdfAutenticado } from "../utils/descargarPdfAutenticado.js";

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

  const ventaRapidaRef = useRef(null);
  const facturaCabeceraRef = useRef(null);
  const facturaGridRef = useRef(null);
  const despieceFacturaRef = useRef(null);

  const [resultadoRapidoActivo, setResultadoRapidoActivo] = useState(-1);
  const [clienteActivoIndex, setClienteActivoIndex] = useState(-1);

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

  const formatearFechaLocal = (fecha = new Date()) => {
    const anio = fecha.getFullYear();
    const mes = String(fecha.getMonth() + 1).padStart(2, "0");
    const dia = String(fecha.getDate()).padStart(2, "0");

    return `${anio}-${mes}-${dia}`;
  };

  const fechaActual = () => formatearFechaLocal(new Date());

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

  const enfocarElemento = (selector, seleccionarTexto = true) => {
    requestAnimationFrame(() => {
      const elemento = document.querySelector(selector);

      if (!elemento || typeof elemento.focus !== "function") return;

      elemento.focus();

      if (
        seleccionarTexto &&
        elemento.tagName === "INPUT" &&
        elemento.type !== "date" &&
        typeof elemento.select === "function"
      ) {
        elemento.select();
      }
    });
  };

  const moverEnColeccion = (event, elementos, indiceActual) => {
    const teclas = ["Enter", "ArrowRight", "ArrowLeft", "ArrowUp", "ArrowDown"];

    if (!teclas.includes(event.key)) return false;

    const controles = Array.from(elementos || []).filter(
      (elemento) => !elemento.disabled && elemento.offsetParent !== null
    );

    if (controles.length === 0) return false;

    let siguienteIndice = indiceActual;

    if (event.key === "Enter" || event.key === "ArrowRight") {
      siguienteIndice = Math.min(indiceActual + 1, controles.length - 1);
    } else if (event.key === "ArrowLeft") {
      siguienteIndice = Math.max(indiceActual - 1, 0);
    } else if (event.key === "ArrowDown") {
      siguienteIndice = Math.min(indiceActual + 1, controles.length - 1);
    } else if (event.key === "ArrowUp") {
      siguienteIndice = Math.max(indiceActual - 1, 0);
    }

    if (siguienteIndice === indiceActual) return false;

    event.preventDefault();
    controles[siguienteIndice]?.focus();

    if (
      controles[siguienteIndice]?.tagName === "INPUT" &&
      controles[siguienteIndice]?.type !== "date" &&
      typeof controles[siguienteIndice]?.select === "function"
    ) {
      controles[siguienteIndice].select();
    }

    return true;
  };

  const manejarTecladoCabeceraFactura = (event) => {
    if (clientesFactura.length > 0 && event.currentTarget.dataset.campo === "cliente") {
      if (event.key === "ArrowDown") {
        event.preventDefault();
        setClienteActivoIndex((actual) =>
          Math.min(actual + 1, clientesFactura.length - 1)
        );
        return;
      }

      if (event.key === "ArrowUp") {
        event.preventDefault();
        setClienteActivoIndex((actual) => Math.max(actual - 1, 0));
        return;
      }

      if (event.key === "Enter") {
        event.preventDefault();
        const indice = clienteActivoIndex >= 0 ? clienteActivoIndex : 0;
        seleccionarClienteFactura(clientesFactura[indice]);
        return;
      }

      if (event.key === "Escape") {
        event.preventDefault();
        setClientesFactura([]);
        setClienteActivoIndex(-1);
        return;
      }
    }

    const controles = facturaCabeceraRef.current?.querySelectorAll(
      "[data-factura-cabecera]"
    );
    const indice = Array.from(controles || []).indexOf(event.currentTarget);

    if (indice >= 0) {
      const movio = moverEnColeccion(event, controles, indice);

      if (
        !movio &&
        event.key === "Enter" &&
        event.currentTarget.dataset.campo === "cliente"
      ) {
        event.preventDefault();

        if (productosFactura.length === 0) {
          agregarProductoFactura();
        } else {
          enfocarElemento(
            `[data-grid-row="0"][data-grid-col="0"]`
          );
        }
      }
    }
  };

  const manejarTecladoGridFactura = (event, item, rowIndex, colIndex) => {
    if (colIndex === 0 && item.resultados.length > 0) {
      if (event.key === "ArrowDown") {
        event.preventDefault();
        actualizarProductoFactura(item.rowId, {
          resultadoActivo: Math.min(
            Number(item.resultadoActivo ?? -1) + 1,
            item.resultados.length - 1
          ),
        });
        return;
      }

      if (event.key === "ArrowUp") {
        event.preventDefault();
        actualizarProductoFactura(item.rowId, {
          resultadoActivo: Math.max(
            Number(item.resultadoActivo ?? 0) - 1,
            0
          ),
        });
        return;
      }

      if (event.key === "Enter") {
        event.preventDefault();
        const indice =
          Number(item.resultadoActivo) >= 0
            ? Number(item.resultadoActivo)
            : 0;
        seleccionarProductoFactura(item.rowId, item.resultados[indice]);
        return;
      }

      if (event.key === "Escape") {
        event.preventDefault();
        actualizarProductoFactura(item.rowId, {
          resultados: [],
          resultadoActivo: -1,
        });
        return;
      }
    }

    const teclas = ["Enter", "ArrowRight", "ArrowLeft", "ArrowUp", "ArrowDown"];

    if (!teclas.includes(event.key)) return;

    let siguienteFila = rowIndex;
    let siguienteColumna = colIndex;

    if (event.key === "Enter" || event.key === "ArrowRight") {
      siguienteColumna += 1;

      if (siguienteColumna > 3) {
        siguienteColumna = 0;
        siguienteFila += 1;
      }
    } else if (event.key === "ArrowLeft") {
      siguienteColumna -= 1;

      if (siguienteColumna < 0) {
        siguienteColumna = 3;
        siguienteFila -= 1;
      }
    } else if (event.key === "ArrowDown") {
      siguienteFila += 1;
    } else if (event.key === "ArrowUp") {
      siguienteFila -= 1;
    }

    if (siguienteFila < 0) return;

    if (siguienteFila >= productosFactura.length) {
      if (event.key === "Enter" || event.key === "ArrowRight") {
        event.preventDefault();
        agregarProductoFactura();
      }
      return;
    }

    const selector = `[data-grid-row="${siguienteFila}"][data-grid-col="${siguienteColumna}"]`;
    const siguiente = facturaGridRef.current?.querySelector(selector);

    if (!siguiente || siguiente.disabled) return;

    event.preventDefault();
    siguiente.focus();

    if (
      siguiente.tagName === "INPUT" &&
      siguiente.type !== "date" &&
      typeof siguiente.select === "function"
    ) {
      siguiente.select();
    }
  };

  const manejarTecladoVentaRapida = (event) => {
    if (resultados.length > 0 && event.currentTarget.dataset.rapida === "producto") {
      if (event.key === "ArrowDown") {
        event.preventDefault();
        setResultadoRapidoActivo((actual) =>
          Math.min(actual + 1, resultados.length - 1)
        );
        return;
      }

      if (event.key === "ArrowUp") {
        event.preventDefault();
        setResultadoRapidoActivo((actual) => Math.max(actual - 1, 0));
        return;
      }

      if (event.key === "Enter") {
        event.preventDefault();
        const indice =
          resultadoRapidoActivo >= 0 ? resultadoRapidoActivo : 0;
        seleccionarProducto(resultados[indice]);
        return;
      }

      if (event.key === "Escape") {
        event.preventDefault();
        setResultados([]);
        setResultadoRapidoActivo(-1);
        return;
      }
    }

    const controles = ventaRapidaRef.current?.querySelectorAll(
      "[data-rapida]"
    );
    const indice = Array.from(controles || []).indexOf(event.currentTarget);

    if (indice >= 0) {
      moverEnColeccion(event, controles, indice);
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
    setResultadoRapidoActivo(-1);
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
      setResultadoRapidoActivo(data.length > 0 ? 0 : -1);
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
        mostrarToast("Este producto no tiene lotes registrados", "info");
        return;
      }

      setLotes(data);

      if (data.length === 1) {
        setLoteSeleccionado(data[0]);
        mostrarToast(
          `Lote ${data[0].id_lote} asignado automáticamente`,
          "info"
        );
        enfocarElemento('[data-rapida="cantidad"]');
      } else {
        setLoteSeleccionado(null);
      }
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
    despieceFacturaRef.current?.reset();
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
    setClienteActivoIndex(-1);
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
      setClienteActivoIndex(data.length > 0 ? 0 : -1);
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
    setClienteActivoIndex(-1);

    if (productosFactura.length === 0) {
      agregarProductoFactura();
    } else {
      enfocarElemento('[data-grid-row="0"][data-grid-col="0"]');
    }
  };

  const agregarProductoFactura = () => {
    const id = crypto.randomUUID
      ? crypto.randomUUID()
      : `${Date.now()}-${Math.random()}`;

    setProductosFactura((prev) => {
      const nuevaFila = {
        rowId: id,
        busqueda: "",
        resultados: [],
        resultadoActivo: -1,
        id_producto: "",
        nombre: "",
        lotes: [],
        id_lote: "",
        cantidad: "",
        precio_venta: "",
        loteSeleccionado: null,
      };

      const siguienteIndice = prev.length;

      setTimeout(() => {
        enfocarElemento(
          `[data-grid-row="${siguienteIndice}"][data-grid-col="0"]`
        );
      }, 0);

      return [...prev, nuevaFila];
    });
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
      resultadoActivo: -1,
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
        resultadoActivo: data.length > 0 ? 0 : -1,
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
      resultadoActivo: -1,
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

      const lotesDisponibles = data;

      if (lotesDisponibles.length === 1) {
        actualizarProductoFactura(rowId, {
          lotes: lotesDisponibles,
          id_lote: String(lotesDisponibles[0].id_lote),
          loteSeleccionado: lotesDisponibles[0],
        });

        mostrarToast(
          `Lote ${lotesDisponibles[0].id_lote} asignado automáticamente`,
          "info"
        );

        enfocarElemento(
          `[data-row-id="${rowId}"][data-grid-col="2"]`
        );
      } else {
        actualizarProductoFactura(rowId, {
          lotes: lotesDisponibles,
          id_lote: "",
          loteSeleccionado: null,
        });

        if (lotesDisponibles.length === 0) {
          mostrarToast("Este producto no tiene lotes registrados", "info");
        } else {
          enfocarElemento(
            `[data-row-id="${rowId}"][data-grid-col="1"]`,
            false
          );
        }
      }
    } catch (error) {
      console.error("Error cargando lotes factura:", error);
      mostrarToast("No se pudieron cargar los lotes", "err");
    }
  };

  const seleccionarLoteFactura = (rowId, idLote) => {
    const itemActual = productosFactura.find((item) => item.rowId === rowId);
    const loteSeleccionado = itemActual?.lotes?.find(
      (lote) => String(lote.id_lote) === String(idLote)
    );

    setProductosFactura((prev) =>
      prev.map((item) => {
        if (item.rowId !== rowId) return item;

        return {
          ...item,
          id_lote: idLote,
          loteSeleccionado: loteSeleccionado || null,
        };
      })
    );

    const saldo = Number(loteSeleccionado?.cantidad_actual || 0);
    if (loteSeleccionado && saldo <= 0) {
      mostrarToast(
        `Lote ${loteSeleccionado.id_lote} con saldo ${number(saldo)}. La factura se puede registrar y el inventario continuara en negativo.`,
        "info"
      );
    }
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
        const idFacturaFinal = data.id_factura || payload.id_factura;
        setFacturaIdGuardada(idFacturaFinal);

        if (despieceFacturaRef.current?.tienePendiente()) {
          try {
            await despieceFacturaRef.current.guardar(idFacturaFinal);
          } catch (despieceError) {
            mostrarToast(
              `La factura #${idFacturaFinal} quedó guardada, pero el despiece no: ${despieceError.message}`,
              "err"
            );
            return;
          }
        }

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

  const resolverIdDespieceFactura = async (idFactura) => {
    const guardado = despieceFacturaRef.current?.obtenerGuardado?.();
    const idGuardado = Number(guardado?.id_despiece || 0);

    if (idGuardado) {
      return idGuardado;
    }

    const response = await apiFetch(
      `/despieces/documento/FACTURA_VENTA/${encodeURIComponent(idFactura)}`
    );

    if (response.status === 404) {
      return 0;
    }

    const data = await response.json().catch(() => null);

    if (!response.ok) {
      throw new Error(
        data?.message ||
        data?.error ||
        "No se pudo consultar el despiece asociado a la factura"
      );
    }

    return Number(data?.despiece?.id_despiece || 0);
  };

  const descargarFactura = async () => {
    const idParaDescargar = Number(
      facturaIdGuardada || facturaForm.id_factura || 0
    );

    if (!idParaDescargar) {
      mostrarToast("Primero ingresa o guarda una factura", "err");
      return;
    }

    try {
      const idDespiece = await resolverIdDespieceFactura(idParaDescargar);
      const ruta = idDespiece
        ? `/despieces/${idDespiece}/pdf/cliente`
        : `/facturas_cancelar/pdf/${encodeURIComponent(idParaDescargar)}`;

      await descargarPdfAutenticado({
        ruta,
        nombreArchivo: idDespiece
          ? `factura_${idParaDescargar}_con_piezas.pdf`
          : `factura_${idParaDescargar}.pdf`,
      });

      mostrarToast(
        idDespiece
          ? "Factura con lista de piezas descargada"
          : "Factura descargada. Esta factura todavía no tiene despiece asociado.",
        "ok"
      );
    } catch (error) {
      console.error("Error descargando factura:", error);
      mostrarToast(
        error.message || "No se pudo descargar la factura",
        "err"
      );
    }
  };

  const descargarOrdenCorte = async () => {
    const idParaDescargar = Number(
      facturaIdGuardada || facturaForm.id_factura || 0
    );

    if (!idParaDescargar) {
      mostrarToast("Primero ingresa o guarda una factura", "err");
      return;
    }

    try {
      const idDespiece = await resolverIdDespieceFactura(idParaDescargar);

      if (!idDespiece) {
        mostrarToast(
          "La factura todavía no tiene un despiece guardado. Adjunta el PDF y guarda la venta.",
          "err"
        );
        return;
      }

      await descargarPdfAutenticado({
        ruta: `/despieces/${idDespiece}/pdf/produccion`,
        nombreArchivo: `orden_corte_factura_${idParaDescargar}.pdf`,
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

            <form ref={ventaRapidaRef} className="ventas-form-body" onSubmit={registrarVenta}>
              <div className="ventas-form-grid">
                <div className="ventas-form-group ventas-span-2 ventas-search-wrap">
                  <label>Buscar producto</label>
                  <input
                    type="text"
                    value={busqueda}
                    onChange={(e) => buscarProductos(e.target.value)}
                    placeholder="Escribe el nombre del producto..."
                    autoComplete="off"
                    data-rapida="producto"
                    onKeyDown={manejarTecladoVentaRapida}
                  />

                  {resultados.length > 0 && (
                    <ul className="ventas-results">
                      {resultados.map((producto, index) => (
                        <li
                          key={producto.id_producto}
                          className={
                            index === resultadoRapidoActivo
                              ? "is-keyboard-active"
                              : ""
                          }
                          onMouseEnter={() => setResultadoRapidoActivo(index)}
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
                    <div className="ventas-lotes-label">
                      {lotes.length === 1
                        ? "Lote asignado automáticamente"
                        : "Selecciona el lote"}
                    </div>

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

                            <span className="investment-owner-badge">
                              {lote.propietario_tipo === "INVERSIONISTA"
                                ? `Propiedad: ${lote.propietario_nombre} · ${lote.inversion_codigo || "Inversion"}`
                                : "Propiedad: Empresa"}
                            </span>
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
                    data-rapida="cantidad"
                    onKeyDown={manejarTecladoVentaRapida}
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
                    data-rapida="precio"
                    onKeyDown={manejarTecladoVentaRapida}
                  />
                </div>

                <div className="ventas-form-group ventas-span-2">
                  <label>Fecha de venta</label>
                  <input
                    type="date"
                    name="fecha_venta"
                    value={form.fecha_venta}
                    onChange={handleChange}
                    data-rapida="fecha"
                    onKeyDown={manejarTecladoVentaRapida}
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
              <div ref={facturaCabeceraRef} className="ventas-factura-datos">
                <div className="ventas-form-group">
                  <label>Número de factura</label>
                  <input
                    type="number"
                    name="id_factura"
                    value={facturaForm.id_factura}
                    onChange={handleFacturaForm}
                    placeholder="Ej: 10025"
                    data-factura-cabecera
                    data-campo="factura"
                    onKeyDown={manejarTecladoCabeceraFactura}
                  />
                </div>

                <div className="ventas-form-group">
                  <label>Fecha de factura</label>
                  <input
                    type="date"
                    name="fecha_cancelacion"
                    value={facturaForm.fecha_cancelacion}
                    onChange={handleFacturaForm}
                    data-factura-cabecera
                    data-campo="fecha"
                    onKeyDown={manejarTecladoCabeceraFactura}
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
                    data-factura-cabecera
                    data-campo="cliente"
                    onKeyDown={manejarTecladoCabeceraFactura}
                  />

                  {clientesFactura.length > 0 && (
                    <ul className="ventas-results">
                      {clientesFactura.map((cliente, index) => (
                        <li
                          key={cliente.id_cliente}
                          className={
                            index === clienteActivoIndex
                              ? "is-keyboard-active"
                              : ""
                          }
                          onMouseEnter={() => setClienteActivoIndex(index)}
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

              <div className="ventas-keyboard-help" role="note">
                <span>⌨ Enter o →: siguiente campo</span>
                <span>←: campo anterior</span>
                <span>↑ / ↓: opciones o filas</span>
                <span>Esc: cerrar resultados</span>
              </div>

              <div ref={facturaGridRef} className="ventas-factura-table-wrap">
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
                                  data-row-id={item.rowId}
                                  data-grid-row={index}
                                  data-grid-col={0}
                                  onKeyDown={(event) =>
                                    manejarTecladoGridFactura(
                                      event,
                                      item,
                                      index,
                                      0
                                    )
                                  }
                                />

                                {item.resultados.length > 0 && (
                                  <ul className="ventas-results">
                                    {item.resultados.map(
                                      (producto, resultadoIndex) => (
                                        <li
                                          key={`${producto.id_producto}-${resultadoIndex}`}
                                          className={
                                            resultadoIndex === item.resultadoActivo
                                              ? "is-keyboard-active"
                                              : ""
                                          }
                                          onMouseEnter={() =>
                                            actualizarProductoFactura(item.rowId, {
                                              resultadoActivo: resultadoIndex,
                                            })
                                          }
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
                                data-row-id={item.rowId}
                                data-grid-row={index}
                                data-grid-col={1}
                                onKeyDown={(event) =>
                                  manejarTecladoGridFactura(
                                    event,
                                    item,
                                    index,
                                    1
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
                                    Lote {lote.id_lote} · {lote.propietario_tipo === "INVERSIONISTA" ? lote.propietario_nombre : "Empresa"} · Stock{" "}
                                    {number(lote.cantidad_actual)} · Costo{" "}
                                    {money(lote.precio_compra || 0)}
                                  </option>
                                ))}
                              </select>

                              {item.lotes.length === 1 && item.id_lote && (
                                <div className="ventas-auto-lote">
                                  ✓ Lote asignado automáticamente
                                </div>
                              )}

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
                                data-row-id={item.rowId}
                                data-grid-row={index}
                                data-grid-col={2}
                                onKeyDown={(event) =>
                                  manejarTecladoGridFactura(
                                    event,
                                    item,
                                    index,
                                    2
                                  )
                                }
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
                                data-row-id={item.rowId}
                                data-grid-row={index}
                                data-grid-col={3}
                                onKeyDown={(event) =>
                                  manejarTecladoGridFactura(
                                    event,
                                    item,
                                    index,
                                    3
                                  )
                                }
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

              <div className="ventas-despiece-section">
                <DespieceSketchCut
                                ref={despieceFacturaRef}
                                documentoTipo="FACTURA_VENTA"
                                documentoId={facturaIdGuardada}
                                clienteNombre={facturaForm.clienteNombre || facturaForm.searchCliente}
                                titulo="Despiece para venta facturada"
                              />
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
                  className="ventas-action-btn ventas-action-btn-ghost"
                  onClick={limpiarFactura}
                >
                  Limpiar
                </button>

                <button
                  type="button"
                  className="ventas-action-btn ventas-action-btn-secondary"
                  onClick={descargarFactura}
                >
                  Descargar factura + piezas
                </button>

                <button
                  type="button"
                  className="ventas-action-btn ventas-action-btn-primary"
                  onClick={descargarOrdenCorte}
                >
                  Descargar despiece de corte
                </button>

                <button
                  type="button"
                  className="ventas-action-btn ventas-action-btn-save"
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

