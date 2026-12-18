import { useEffect, useMemo, useRef, useState } from "react";
import { apiFetch } from "../api/client.js";
import DespieceSketchCut from "./DespieceSketchCut.jsx";
import Icono from "./Icono.jsx";
import { descargarPdfAutenticado } from "../utils/descargarPdfAutenticado.js";
import { imprimirDocumento } from "../utils/impresion.js";
import "../styles/pos.css";

/*
  Punto de venta reutilizable (Ventas diarias y Venta a crédito).
  Izquierda: buscador de productos + panel para elegir lote, cantidad y precio. Derecha: ticket con total y cobro.

  props.modos: lista de modos (si hay más de uno se muestran pestañas). Cada modo:
    id, etiqueta, icono, tituloTicket
    productosUrl(q)  -> GET que devuelve [{ id_producto, nombre, stock, cantidad_lotes?, precio_compra? }]
    lotesUrl(id)     -> GET que devuelve [{ id_lote, cantidad_actual, precio_compra, fecha_ingreso, propietario_* }]
    clientesUrl(q)   -> GET de clientes [{ id_cliente, nombre, direccion? }]   (null = sin cliente)
    pideFactura      -> pide número de factura
    permiteNegativo  -> false: no deja vender más de lo que tiene el lote (el servidor lo rechaza)
    textoCobrar      -> texto del botón principal
    registrar({ lineas, fecha, idFactura, cliente }) -> { ok, mensaje, idFactura?, registradas?: [keys] }
    despiece         -> { documentoTipo, titulo, conNumeroEscrito? } o null
    pdfComprobante(id), nombreComprobante(id, conPiezas), nombreOrden(id)   (si hay despiece/factura)
  props.barraExtra: nodos extra para la barra superior (p. ej. botón de historial).
  props.onRegistrada(): se llama después de registrar.

  Teclado: F2 buscar · ↑↓ + Enter elegir · Enter cantidad→precio→agregar · Esc cerrar · F9 o Ctrl+Enter cobrar.
*/

const CLAVE_PRECIOS = "trazo_pos_precios";
const CLAVE_RECIENTES = "trazo_pos_recientes";

function hoyLocal() {
  const f = new Date();
  return `${f.getFullYear()}-${String(f.getMonth() + 1).padStart(2, "0")}-${String(f.getDate()).padStart(2, "0")}`;
}

function leerLocal(clave, porDefecto) {
  try {
    const valor = JSON.parse(localStorage.getItem(clave) || "null");
    return valor ?? porDefecto;
  } catch {
    return porDefecto;
  }
}

function guardarLocal(clave, valor) {
  try { localStorage.setItem(clave, JSON.stringify(valor)); } catch { /* sin almacenamiento: no pasa nada */ }
}

function iniciales(nombre = "") {
  return nombre.split(/\s+/).filter(Boolean).slice(0, 2).map((p) => p[0].toUpperCase()).join("") || "?";
}

const redondear = (n) => Math.round(Number(n || 0) * 100) / 100;

const money = (value) =>
  Number(value || 0).toLocaleString("es-CO", { style: "currency", currency: "COP", maximumFractionDigits: 0 });

const number = (value) =>
  Number(value || 0).toLocaleString("es-CO", { minimumFractionDigits: 0, maximumFractionDigits: 2 });

async function leerJsonSeguro(response) {
  try {
    return await response.json();
  } catch {
    return null;
  }
}

function formatearFechaLote(fecha) {
  if (!fecha) return "Sin fecha";
  const f = new Date(`${String(fecha).slice(0, 10)}T12:00:00`);
  if (Number.isNaN(f.getTime())) return fecha;
  return f.toLocaleDateString("es-CO", { day: "2-digit", month: "short", year: "numeric" });
}

// "miércoles 17 de diciembre de 2026" y cuántos días hay respecto a hoy
function describirFecha(valor) {
  if (!valor) return { larga: "Sin fecha", corta: "Sin fecha", dias: null };
  const f = new Date(`${valor}T12:00:00`);
  const h = new Date(`${hoyLocal()}T12:00:00`);
  const dias = Math.round((f - h) / 86400000);
  const larga = f.toLocaleDateString("es-CO", { weekday: "long", day: "numeric", month: "long", year: "numeric" });
  const corta = f.toLocaleDateString("es-CO", { weekday: "short", day: "numeric", month: "short" });
  return { larga: larga.charAt(0).toUpperCase() + larga.slice(1), corta, dias };
}

function textoDias(dias) {
  if (dias === 0) return "Hoy";
  if (dias === -1) return "Ayer";
  if (dias === 1) return "Mañana";
  return dias < 0 ? `Hace ${-dias} días` : `En ${dias} días`;
}

// ---------- fecha de la venta, bien visible ----------
function FechaVenta({ valor, onCambiar, bloqueada }) {
  const entrada = useRef(null);
  const { larga, dias } = describirFecha(valor);
  const estado = dias === 0 ? "hoy" : dias > 0 ? "futura" : "pasada";

  const abrir = () => {
    if (bloqueada || !entrada.current) return;
    try {
      entrada.current.showPicker();
    } catch {
      entrada.current.focus();
    }
  };

  return (
    <div className={`pos-fecha-card is-${valor ? estado : "vacia"}${bloqueada ? " is-bloqueada" : ""}`}>
      <button type="button" className="pos-fecha-main" onClick={abrir} disabled={bloqueada}
              title="Cambiar la fecha de la venta" aria-label={`Fecha de la venta: ${larga}. Cambiar`}>
        <span className="pos-fecha-ico"><Icono nombre="calendario" /></span>
        <span className="pos-fecha-txt">
          <span className="pos-fecha-lbl">Fecha de la venta</span>
          <strong>{larga}</strong>
        </span>
        {valor && <span className="pos-fecha-badge">{estado === "futura" ? `Futura · ${textoDias(dias)}` : textoDias(dias)}</span>}
      </button>
      {valor && estado !== "hoy" && !bloqueada && (
        <button type="button" className="pos-fecha-hoy" onClick={() => onCambiar(hoyLocal())}>Usar hoy</button>
      )}
      <input ref={entrada} type="date" className="pos-fecha-input" value={valor} tabIndex={-1} aria-hidden="true"
             onChange={(e) => onCambiar(e.target.value)} />
    </div>
  );
}

const FACTURA_VACIA = { id_factura: "", busquedaCliente: "", cliente: null };

export default function PuntoVenta({ modos, barraExtra = null, onRegistrada }) {
  const [modoId, setModoId] = useState(modos[0].id);
  const modo = modos.find((m) => m.id === modoId) || modos[0];

  // ---------- buscador y producto en preparación ----------
  const [busqueda, setBusqueda] = useState("");
  const [resultados, setResultados] = useState([]);
  const [buscando, setBuscando] = useState(false);
  const [resultadoActivo, setResultadoActivo] = useState(-1);
  const [productoActivo, setProductoActivo] = useState(null);
  const [lotes, setLotes] = useState([]);
  const [lotesCargando, setLotesCargando] = useState(false);
  const [loteActivo, setLoteActivo] = useState(null);
  const [cantidad, setCantidad] = useState("1");
  const [precio, setPrecio] = useState("");
  const [recientes, setRecientes] = useState(() => leerLocal(CLAVE_RECIENTES, []));

  // ---------- ticket ----------
  const [carrito, setCarrito] = useState([]);
  const [fechaVenta, setFechaVenta] = useState(hoyLocal);
  const [cobrando, setCobrando] = useState(false);
  const [ultimaVenta, setUltimaVenta] = useState(null);

  // ---------- factura y cliente ----------
  const [factura, setFactura] = useState(FACTURA_VACIA);
  const [facturaIdGuardada, setFacturaIdGuardada] = useState(null);
  const [clientes, setClientes] = useState([]);
  const [clienteActivoIndex, setClienteActivoIndex] = useState(-1);

  const [toast, setToast] = useState(null);

  const despieceRef = useRef(null);
  const temporizadorBusqueda = useRef(null);
  const temporizadorClientes = useRef(null);
  const temporizadorToast = useRef(null);
  const consultaVigente = useRef(0);
  const cobrarRef = useRef(null);

  const mostrarToast = (mensaje, tipo = "ok") => {
    clearTimeout(temporizadorToast.current);
    setToast({ mensaje, tipo });
    temporizadorToast.current = setTimeout(() => setToast(null), tipo === "err" ? 5200 : 3200);
  };

  // Enfoca en la misma pulsación si el campo ya existe (así no se pierden teclas al escribir rápido);
  // si todavía no está en pantalla, espera al siguiente cuadro.
  const enfocar = (selector, seleccionar = true) => {
    const hacer = () => {
      const el = document.querySelector(selector);
      if (!el || el.disabled || typeof el.focus !== "function") return false;
      el.focus();
      if (seleccionar && el.tagName === "INPUT" && el.type !== "date" && typeof el.select === "function") el.select();
      return true;
    };
    if (!hacer()) requestAnimationFrame(hacer);
  };
  const enfocarLuego = (selector) => requestAnimationFrame(() => enfocar(selector));

  useEffect(() => () => {
    clearTimeout(temporizadorBusqueda.current);
    clearTimeout(temporizadorClientes.current);
    clearTimeout(temporizadorToast.current);
  }, []);

  // ===============================
  // BUSCADOR DE PRODUCTOS
  // ===============================
  const buscarProductos = (valor) => {
    setBusqueda(valor);
    clearTimeout(temporizadorBusqueda.current);
    const q = valor.trim();

    if (!q) {
      consultaVigente.current += 1;
      setResultados([]);
      setResultadoActivo(-1);
      setBuscando(false);
      return;
    }

    setBuscando(true);
    temporizadorBusqueda.current = setTimeout(async () => {
      const id = ++consultaVigente.current;
      try {
        const response = await apiFetch(modo.productosUrl(q));
        const data = await leerJsonSeguro(response);
        if (id !== consultaVigente.current) return;
        const lista = response.ok && Array.isArray(data) ? data : [];
        setResultados(lista);
        setResultadoActivo(lista.length ? 0 : -1);
      } catch (error) {
        console.error("Error buscando productos:", error);
        if (id === consultaVigente.current) setResultados([]);
      } finally {
        if (id === consultaVigente.current) setBuscando(false);
      }
    }, 220);
  };

  const enCarrito = (idLote, sinKey = null) =>
    carrito.reduce((t, l) => (String(l.id_lote) === String(idLote) && l.key !== sinKey ? t + Number(l.cantidad || 0) : t), 0);

  const elegirProducto = async (producto) => {
    if (!producto) return;
    setProductoActivo(producto);
    setLotes([]);
    setLoteActivo(null);
    setCantidad("1");
    const precios = leerLocal(CLAVE_PRECIOS, {});
    setPrecio(precios[producto.id_producto] ? String(precios[producto.id_producto]) : "");
    setLotesCargando(true);
    enfocarLuego('[data-pos="cantidad"]');   // se puede escribir la cantidad mientras cargan los lotes

    try {
      const response = await apiFetch(modo.lotesUrl(producto.id_producto));
      const data = await leerJsonSeguro(response);

      if (!response.ok) {
        mostrarToast(data?.message || data?.error || "Error cargando lotes", "err");
        return;
      }

      const lista = Array.isArray(data) ? data : [];
      setLotes(lista);

      if (!lista.length) {
        mostrarToast("Este producto no tiene lotes registrados", "info");
        return;
      }

      // el lote más antiguo que todavía tenga existencias (las listas vienen del más nuevo al más viejo)
      const conStock = lista.filter((lote) => Number(lote.cantidad_actual) > 0);
      setLoteActivo(conStock.length ? conStock[conStock.length - 1] : lista[0]);
    } catch (error) {
      console.error("Error cargando lotes:", error);
      mostrarToast("No se pudieron cargar los lotes", "err");
    } finally {
      setLotesCargando(false);
    }
  };

  const cerrarProducto = () => {
    setProductoActivo(null);
    setLotes([]);
    setLoteActivo(null);
    enfocar('[data-pos="buscar"]');
  };

  const manejarTecladoBuscador = (event) => {
    if (event.key === "ArrowDown" && resultados.length) {
      event.preventDefault();
      setResultadoActivo((i) => Math.min(i + 1, resultados.length - 1));
    } else if (event.key === "ArrowUp" && resultados.length) {
      event.preventDefault();
      setResultadoActivo((i) => Math.max(i - 1, 0));
    } else if (event.key === "Enter") {
      event.preventDefault();
      elegirProducto(resultados[resultadoActivo >= 0 ? resultadoActivo : 0]);
    } else if (event.key === "Escape" && busqueda) {
      event.preventDefault();
      buscarProductos("");
    }
  };

  // lo que queda del lote elegido descontando lo que ya está en el ticket
  const disponibleActivo = loteActivo ? redondear(Number(loteActivo.cantidad_actual || 0) - enCarrito(loteActivo.id_lote)) : 0;
  const cantNum = Number(cantidad || 0);
  const excedeActivo = Boolean(loteActivo) && cantNum > disponibleActivo;
  const bloqueaActivo = excedeActivo && !modo.permiteNegativo;

  const agregarAlTicket = () => {
    if (!productoActivo) return;

    if (!loteActivo) {
      mostrarToast("Selecciona un lote", "err");
      return;
    }

    const cant = Number(cantidad);
    const pre = Number(precio);

    if (!cant || cant <= 0) {
      mostrarToast("La cantidad debe ser mayor a cero", "err");
      enfocar('[data-pos="cantidad"]');
      return;
    }

    if (bloqueaActivo) {
      mostrarToast(`Solo quedan ${number(Math.max(0, disponibleActivo))} un. en el lote ${loteActivo.id_lote}. En venta rápida no se puede vender más de lo que hay.`, "err");
      enfocar('[data-pos="cantidad"]');
      return;
    }

    if (!pre || pre <= 0) {
      mostrarToast("Escribe el precio de venta", "err");
      enfocar('[data-pos="precio"]');
      return;
    }

    guardarLocal(CLAVE_PRECIOS, { ...leerLocal(CLAVE_PRECIOS, {}), [productoActivo.id_producto]: pre });
    const reciente = { id_producto: productoActivo.id_producto, nombre: productoActivo.nombre, stock: productoActivo.stock };
    const nuevosRecientes = [reciente, ...recientes.filter((r) => r.id_producto !== reciente.id_producto)].slice(0, 8);
    setRecientes(nuevosRecientes);
    guardarLocal(CLAVE_RECIENTES, nuevosRecientes);

    setCarrito((prev) => {
      const i = prev.findIndex((l) => String(l.id_lote) === String(loteActivo.id_lote) && Number(l.precio) === pre);
      if (i >= 0) {
        const copia = [...prev];
        copia[i] = { ...copia[i], cantidad: redondear(Number(copia[i].cantidad) + cant) };
        return copia;
      }
      return [
        ...prev,
        {
          key: crypto.randomUUID ? crypto.randomUUID() : `${Date.now()}-${Math.random()}`,
          id_producto: productoActivo.id_producto,
          nombre: productoActivo.nombre,
          id_lote: loteActivo.id_lote,
          costo: Number(loteActivo.precio_compra || 0),
          stockLote: Number(loteActivo.cantidad_actual || 0),
          cantidad: cant,
          precio: pre,
        },
      ];
    });

    setUltimaVenta(null);
    setProductoActivo(null);
    setLotes([]);
    setLoteActivo(null);
    buscarProductos("");
    enfocar('[data-pos="buscar"]');
  };

  // ===============================
  // TICKET
  // ===============================
  const cambiarLinea = (key, cambios) => setCarrito((prev) => prev.map((l) => (l.key === key ? { ...l, ...cambios } : l)));

  const sumarCantidad = (key, delta) =>
    setCarrito((prev) =>
      prev.map((l) => {
        if (l.key !== key) return l;
        const nueva = redondear(Number(l.cantidad || 0) + delta);
        return nueva > 0 ? { ...l, cantidad: nueva } : l;
      })
    );

  const quitarLinea = (key) => setCarrito((prev) => prev.filter((l) => l.key !== key));

  const vaciarTicket = () => {
    if (carrito.length > 1 && !window.confirm("¿Vaciar el ticket?")) return;
    setCarrito([]);
    setUltimaVenta(null);
  };

  const resumen = useMemo(() => {
    const unidades = carrito.reduce((t, l) => t + Number(l.cantidad || 0), 0);
    const total = carrito.reduce((t, l) => t + Number(l.cantidad || 0) * Number(l.precio || 0), 0);
    const costo = carrito.reduce((t, l) => t + Number(l.cantidad || 0) * Number(l.costo || 0), 0);
    return { lineas: carrito.length, unidades, total, margen: total > 0 ? ((total - costo) / total) * 100 : 0 };
  }, [carrito]);

  // por lote: cuánto se pide en total en el ticket frente a lo que hay
  const excesoPorLote = useMemo(() => {
    const pedido = {};
    const stock = {};
    for (const l of carrito) {
      pedido[l.id_lote] = (pedido[l.id_lote] || 0) + Number(l.cantidad || 0);
      stock[l.id_lote] = l.stockLote;
    }
    const exceso = {};
    for (const id of Object.keys(pedido)) if (pedido[id] > stock[id]) exceso[id] = stock[id];
    return exceso;
  }, [carrito]);

  // ===============================
  // CLIENTE
  // ===============================
  const buscarClientes = (valor) => {
    setClienteActivoIndex(-1);
    setFactura((prev) => ({ ...prev, busquedaCliente: valor, cliente: null }));
    clearTimeout(temporizadorClientes.current);

    if (valor.trim().length < 2) {
      setClientes([]);
      return;
    }

    temporizadorClientes.current = setTimeout(async () => {
      try {
        const response = await apiFetch(modo.clientesUrl(valor.trim()));
        const data = await leerJsonSeguro(response);
        const lista = response.ok && Array.isArray(data) ? data : [];
        setClientes(lista);
        setClienteActivoIndex(lista.length ? 0 : -1);
      } catch (error) {
        console.error("Error buscando clientes:", error);
        setClientes([]);
      }
    }, 220);
  };

  const seleccionarCliente = (cliente) => {
    if (!cliente) return;
    setFactura((prev) => ({ ...prev, busquedaCliente: cliente.nombre || "", cliente }));
    setClientes([]);
    setClienteActivoIndex(-1);
    enfocarLuego(carrito.length ? '[data-pos="cobrar"]' : '[data-pos="buscar"]');
  };

  const quitarCliente = () => {
    setFactura((prev) => ({ ...prev, busquedaCliente: "", cliente: null }));
    enfocarLuego('[data-pos="cliente"]');
  };

  const manejarTecladoCliente = (event) => {
    if (!clientes.length) return;
    if (event.key === "ArrowDown") {
      event.preventDefault();
      setClienteActivoIndex((i) => Math.min(i + 1, clientes.length - 1));
    } else if (event.key === "ArrowUp") {
      event.preventDefault();
      setClienteActivoIndex((i) => Math.max(i - 1, 0));
    } else if (event.key === "Enter") {
      event.preventDefault();
      seleccionarCliente(clientes[clienteActivoIndex >= 0 ? clienteActivoIndex : 0]);
    } else if (event.key === "Escape") {
      event.preventDefault();
      setClientes([]);
    }
  };

  // ===============================
  // COBRAR
  // ===============================
  const documentoGuardado = Boolean(facturaIdGuardada) && modo.pideFactura;

  const cobrar = async () => {
    if (cobrando || documentoGuardado) return;

    if (!carrito.length) {
      mostrarToast("El ticket está vacío: agrega productos desde el buscador", "info");
      enfocar('[data-pos="buscar"]');
      return;
    }

    const mala = carrito.findIndex((l) => !(Number(l.cantidad) > 0) || !(Number(l.precio) > 0));
    if (mala >= 0) {
      mostrarToast(`Revisa la cantidad y el precio de la línea ${mala + 1}`, "err");
      return;
    }

    if (!modo.permiteNegativo && Object.keys(excesoPorLote).length) {
      const linea = carrito.find((l) => excesoPorLote[l.id_lote] !== undefined);
      mostrarToast(`${linea.nombre}: el lote ${linea.id_lote} solo tiene ${number(excesoPorLote[linea.id_lote])} un. Baja la cantidad o usa otro lote.`, "err");
      return;
    }

    if (!fechaVenta) {
      mostrarToast("Selecciona la fecha de la venta", "err");
      return;
    }

    if (modo.pideFactura && !Number(factura.id_factura)) {
      mostrarToast("Ingresa el número de factura", "err");
      enfocar('[data-pos="factura"]');
      return;
    }

    if (modo.clientesUrl && !factura.cliente) {
      mostrarToast("Selecciona un cliente desde el buscador", "err");
      enfocar('[data-pos="cliente"]');
      return;
    }

    const { larga, dias } = describirFecha(fechaVenta);
    if (dias !== 0 && !window.confirm(`Esta venta se registrará con fecha ${larga.toUpperCase()} (${textoDias(dias).toLowerCase()}), no con la de hoy.\n\n¿Continuar?`)) {
      return;
    }

    const total = resumen.total;
    const lineas = carrito.length;
    setCobrando(true);

    try {
      const r = await modo.registrar({
        lineas: carrito,
        fecha: fechaVenta,
        idFactura: Number(factura.id_factura) || null,
        cliente: factura.cliente,
      });

      if (!r.ok) {
        if (r.registradas?.length) {
          const hechas = new Set(r.registradas);
          setCarrito((prev) => prev.filter((l) => !hechas.has(l.key)));
        }
        mostrarToast(r.mensaje || "No se pudo registrar la venta", "err");
        return;
      }

      if (modo.pideFactura) {
        const idFinal = r.idFactura || Number(factura.id_factura);
        setFacturaIdGuardada(idFinal);
        setUltimaVenta({ total, lineas, idFactura: idFinal });

        if (modo.despiece && despieceRef.current?.tienePendiente()) {
          try {
            await despieceRef.current.guardar(idFinal);
          } catch (despieceError) {
            mostrarToast(`El documento #${idFinal} quedó guardado, pero el despiece no: ${despieceError.message}`, "err");
            onRegistrada?.();
            return;
          }
        }
      } else {
        setCarrito([]);
        setUltimaVenta({ total, lineas });
        enfocar('[data-pos="buscar"]');
      }

      mostrarToast(r.mensaje || "Venta registrada", "ok");
      onRegistrada?.();
    } catch (error) {
      console.error("Error registrando venta:", error);
      mostrarToast("No se pudo conectar con el servidor", "err");
    } finally {
      setCobrando(false);
    }
  };

  const nuevaVenta = () => {
    despieceRef.current?.reset?.();
    setFacturaIdGuardada(null);
    setFactura(FACTURA_VACIA);
    setClientes([]);
    setCarrito([]);
    setUltimaVenta(null);
    setProductoActivo(null);
    setLotes([]);
    setLoteActivo(null);
    setFechaVenta(hoyLocal());
    buscarProductos("");
    enfocar('[data-pos="buscar"]');
  };

  const cambiarModo = (id) => {
    if (id === modoId) return;
    if (documentoGuardado) nuevaVenta();   // lo ya guardado no debe volver a registrarse en otro modo
    setUltimaVenta(null);
    setResultados([]);
    setBusqueda("");
    setProductoActivo(null);
    setModoId(id);
    const nuevo = modos.find((m) => m.id === id);
    if (nuevo?.pideFactura) enfocarLuego('[data-pos="factura"]');
  };

  // ===============================
  // DOCUMENTOS (PDF)
  // ===============================
  const idDocumento = () => Number(facturaIdGuardada || factura.id_factura || 0);

  const resolverIdDespiece = async (id) => {
    const guardado = Number(despieceRef.current?.obtenerGuardado?.()?.id_despiece || 0);
    if (guardado) return guardado;
    const response = await apiFetch(`/despieces/documento/${modo.despiece.documentoTipo}/${encodeURIComponent(id)}`);
    if (response.status === 404) return 0;
    const data = await response.json().catch(() => null);
    if (!response.ok) throw new Error(data?.message || data?.error || "No se pudo consultar el despiece del documento");
    return Number(data?.despiece?.id_despiece || 0);
  };

  const descargarComprobante = async () => {
    const id = idDocumento();
    if (!id) {
      mostrarToast("Primero ingresa o guarda el número de factura", "err");
      return;
    }
    try {
      const idDespiece = modo.despiece ? await resolverIdDespiece(id) : 0;
      await descargarPdfAutenticado({
        ruta: idDespiece ? `/despieces/${idDespiece}/pdf/cliente` : modo.pdfComprobante(id),
        nombreArchivo: modo.nombreComprobante(id, Boolean(idDespiece)),
      });
      mostrarToast(idDespiece ? "Comprobante con lista de piezas descargado" : "Comprobante descargado (sin despiece asociado)", "ok");
    } catch (error) {
      console.error("Error descargando comprobante:", error);
      mostrarToast(error.message || "No se pudo descargar el comprobante", "err");
    }
  };

  const descargarOrdenCorte = async () => {
    const id = idDocumento();
    if (!id) {
      mostrarToast("Primero ingresa o guarda el número de factura", "err");
      return;
    }
    try {
      const idDespiece = await resolverIdDespiece(id);
      if (!idDespiece) {
        mostrarToast("Este documento todavía no tiene un despiece guardado. Adjunta el PDF y guarda la venta.", "err");
        return;
      }
      await descargarPdfAutenticado({ ruta: `/despieces/${idDespiece}/pdf/produccion`, nombreArchivo: modo.nombreOrden(id) });
      mostrarToast("Orden de corte descargada", "ok");
    } catch (error) {
      console.error("Error descargando orden de corte:", error);
      mostrarToast(error.message || "No se pudo descargar la orden de corte", "err");
    }
  };

  // Imprimir: va a la impresora de la estación de impresión si está activa (Configuración); si no, abre el PDF aquí
  const imprimirComprobante = async () => {
    const id = idDocumento();
    if (!id) { mostrarToast("Primero ingresa o guarda el número de factura", "err"); return; }
    try {
      const idDespiece = modo.despiece ? await resolverIdDespiece(id) : 0;
      await imprimirDocumento({
        ruta: idDespiece ? `/despieces/${idDespiece}/pdf/cliente` : modo.pdfComprobante(id),
        titulo: `${modo.tituloTicket} #${id}`,
        tipo: "comprobante",
      });
    } catch (error) {
      mostrarToast(error.message || "No se pudo imprimir el comprobante", "err");
    }
  };

  const imprimirOrdenCorte = async () => {
    const id = idDocumento();
    if (!id) { mostrarToast("Primero ingresa o guarda el número de factura", "err"); return; }
    try {
      const idDespiece = await resolverIdDespiece(id);
      if (!idDespiece) { mostrarToast("Este documento todavía no tiene un despiece guardado.", "err"); return; }
      await imprimirDocumento({ ruta: `/despieces/${idDespiece}/pdf/produccion`, titulo: `Orden de corte #${id}`, tipo: "despiece" });
    } catch (error) {
      mostrarToast(error.message || "No se pudo imprimir la orden de corte", "err");
    }
  };

  // F2 enfoca el buscador; F9 cobra (Ctrl+Enter lo hace el atajo global con data-atajo="principal")
  useEffect(() => {
    cobrarRef.current = cobrar;
  });

  useEffect(() => {
    const alTeclear = (event) => {
      if (document.querySelector(".ventas-modal-backdrop, .palette-overlay")) return;
      if (event.key === "F2") {
        event.preventDefault();
        const el = document.querySelector('[data-pos="buscar"]');
        if (el && !el.disabled) { el.focus(); el.select(); }
      } else if (event.key === "F9") {
        event.preventDefault();
        cobrarRef.current?.();
      }
    };
    window.addEventListener("keydown", alTeclear);
    return () => window.removeEventListener("keydown", alTeclear);
  }, []);

  // ===============================
  // RENDER
  // ===============================
  const preNum = Number(precio || 0);
  const costoActivo = Number(loteActivo?.precio_compra || 0);
  const margenActivo = preNum > 0 && costoActivo > 0 ? ((preNum - costoActivo) / preNum) * 100 : null;
  const fechaInfo = describirFecha(fechaVenta);
  const hayExceso = Object.keys(excesoPorLote).length > 0;

  return (
    <div className="pos-app">
      <div className="pos-bar">
        {modos.length > 1 && (
          <div className="pos-modos" role="tablist" aria-label="Tipo de venta">
            {modos.map((m) => (
              <button key={m.id} type="button" role="tab" aria-selected={m.id === modoId}
                      className={m.id === modoId ? "is-on" : ""} onClick={() => cambiarModo(m.id)}>
                <Icono nombre={m.icono} /> {m.etiqueta}
              </button>
            ))}
          </div>
        )}

        <FechaVenta valor={fechaVenta} onCambiar={setFechaVenta} bloqueada={documentoGuardado} />

        <div className="pos-atajos" aria-hidden="true">
          <span><kbd className="kbd">F2</kbd> buscar</span>
          <span><kbd className="kbd">Enter</kbd> agregar</span>
          <span><kbd className="kbd">F9</kbd> cobrar</span>
        </div>

        {barraExtra}
      </div>

      <div className="pos-grid">
        <section className="pos-catalogo" aria-label="Productos">
          <div className={`pos-buscador${documentoGuardado ? " is-off" : ""}`}>
            <Icono nombre="buscar" />
            <input
              type="search"
              data-pos="buscar"
              value={busqueda}
              onChange={(e) => buscarProductos(e.target.value)}
              onKeyDown={manejarTecladoBuscador}
              placeholder="Buscar producto por nombre o código…"
              autoComplete="off"
              autoFocus
              disabled={documentoGuardado}
              role="combobox"
              aria-expanded={resultados.length > 0}
              aria-controls="pos-resultados"
            />
            {buscando ? <span className="pos-spinner" aria-label="Buscando" /> : <kbd className="kbd">F2</kbd>}
          </div>

          {productoActivo ? (
            <div className="pos-config" onKeyDown={(e) => { if (e.key === "Escape") { e.preventDefault(); cerrarProducto(); } }}>
              <div className="pos-config-head">
                <span className="pos-avatar pos-avatar-lg">{iniciales(productoActivo.nombre)}</span>
                <div className="pos-config-titulo">
                  <span className="pos-kicker">Código {productoActivo.id_producto}</span>
                  <h3>{productoActivo.nombre}</h3>
                  <small>
                    Stock total {number(productoActivo.stock || 0)} un. · {lotes.length || productoActivo.cantidad_lotes || 0} lote(s)
                  </small>
                </div>
                <button type="button" className="pos-icon-btn" onClick={cerrarProducto} aria-label="Cerrar producto" title="Cerrar (Esc)">
                  <Icono nombre="cerrar" />
                </button>
              </div>

              <div className="pos-seccion">
                <span className="pos-etiqueta">Lote</span>
                <div className="pos-lotes" role="radiogroup" aria-label="Lote">
                  {lotesCargando && <div className="pos-lote is-cargando" />}
                  {!lotesCargando && lotes.length === 0 && <p className="pos-muted">Este producto no tiene lotes registrados.</p>}
                  {lotes.map((lote) => {
                    const stock = Number(lote.cantidad_actual || 0);
                    const sel = loteActivo && String(loteActivo.id_lote) === String(lote.id_lote);
                    const usado = enCarrito(lote.id_lote);
                    return (
                      <button type="button" role="radio" aria-checked={Boolean(sel)} key={lote.id_lote}
                              className={`pos-lote${sel ? " is-sel" : ""}${stock <= 0 ? " is-neg" : ""}`}
                              onClick={() => { setLoteActivo(lote); enfocar('[data-pos="cantidad"]'); }}>
                        <span className="pos-lote-top">
                          <strong>Lote {lote.id_lote}</strong>
                          <span className="pos-stock">{number(stock)} un.</span>
                        </span>
                        <span className="pos-lote-meta">Costo {money(lote.precio_compra || 0)}</span>
                        <span className="pos-lote-meta">Entró {formatearFechaLote(lote.fecha_ingreso)}</span>
                        {usado > 0 && <span className="pos-lote-meta pos-lote-usado">{number(usado)} ya en el ticket</span>}
                        {lote.propietario_tipo === "INVERSIONISTA" && <span className="pos-lote-dueno">{lote.propietario_nombre}</span>}
                        {sel && <span className="pos-lote-check"><Icono nombre="check" /></span>}
                      </button>
                    );
                  })}
                </div>
              </div>

              <div className="pos-config-campos">
                <div className="pos-campo">
                  <span className="pos-etiqueta">Cantidad</span>
                  <div className={`pos-stepper pos-stepper-lg${bloqueaActivo ? " is-mal" : ""}`}>
                    <button type="button" aria-label="Menos" onClick={() => setCantidad((c) => String(Math.max(1, redondear(Number(c || 0) - 1))))}>
                      <Icono nombre="menos" />
                    </button>
                    <input
                      type="number"
                      step="0.01"
                      min="0"
                      inputMode="decimal"
                      data-pos="cantidad"
                      value={cantidad}
                      onChange={(e) => setCantidad(e.target.value)}
                      onFocus={(e) => e.target.select()}
                      onKeyDown={(e) => { if (e.key === "Enter") { e.preventDefault(); enfocar('[data-pos="precio"]'); } }}
                    />
                    <button type="button" aria-label="Más" onClick={() => setCantidad((c) => String(redondear(Number(c || 0) + 1)))}>
                      <Icono nombre="mas" />
                    </button>
                  </div>
                  {loteActivo && (
                    <small className={`pos-ayuda${excedeActivo ? " is-mal" : ""}`}>
                      Disponible en el lote: {number(Math.max(disponibleActivo, 0))} un.
                    </small>
                  )}
                </div>

                <label className="pos-campo">
                  <span className="pos-etiqueta">Precio unitario</span>
                  <div className="pos-dinero">
                    <span>$</span>
                    <input
                      type="number"
                      step="0.01"
                      min="0"
                      inputMode="decimal"
                      data-pos="precio"
                      value={precio}
                      placeholder="0"
                      onChange={(e) => setPrecio(e.target.value)}
                      onFocus={(e) => e.target.select()}
                      onKeyDown={(e) => { if (e.key === "Enter") { e.preventDefault(); agregarAlTicket(); } }}
                    />
                  </div>
                  <small className={`pos-ayuda${margenActivo !== null && margenActivo < 0 ? " is-mal" : ""}`}>
                    Costo {money(costoActivo)}
                    {margenActivo !== null && ` · Margen ${margenActivo.toFixed(0)} %`}
                  </small>
                </label>

                <div className="pos-config-total">
                  <span className="pos-etiqueta">Subtotal</span>
                  <strong>{money(cantNum * preNum)}</strong>
                </div>
              </div>

              {excedeActivo && (
                <p className={`pos-aviso${modo.permiteNegativo ? " is-suave" : ""}`}>
                  {modo.permiteNegativo
                    ? `Pides ${number(cantNum)} y en el lote quedan ${number(Math.max(disponibleActivo, 0))}: se puede registrar, pero el inventario del lote quedará en negativo.`
                    : `Pides ${number(cantNum)} y en el lote quedan ${number(Math.max(disponibleActivo, 0))}. En venta rápida no se puede vender más de lo que hay: baja la cantidad o elige otro lote.`}
                </p>
              )}

              <button type="button" className="pos-agregar" onClick={agregarAlTicket} disabled={!loteActivo || bloqueaActivo}>
                <Icono nombre="mas" /> Agregar al ticket <kbd className="kbd">Enter</kbd>
              </button>
            </div>
          ) : busqueda.trim() ? (
            resultados.length > 0 ? (
              <ul className="pos-resultados" id="pos-resultados" role="listbox" aria-label="Productos encontrados">
                {resultados.map((producto, index) => {
                  const stock = Number(producto.stock || 0);
                  return (
                    <li key={producto.id_producto} role="option" aria-selected={index === resultadoActivo}
                        className={index === resultadoActivo ? "is-activo" : ""}
                        onMouseEnter={() => setResultadoActivo(index)}
                        onClick={() => elegirProducto(producto)}>
                      <span className="pos-avatar">{iniciales(producto.nombre)}</span>
                      <span className="pos-res-info">
                        <strong>{producto.nombre}</strong>
                        <small>
                          Código {producto.id_producto}
                          {producto.cantidad_lotes !== undefined && ` · ${producto.cantidad_lotes} lote(s)`}
                          {producto.precio_compra ? ` · Costo ${money(producto.precio_compra)}` : ""}
                        </small>
                      </span>
                      <span className={`pos-stock${stock <= 0 ? " is-neg" : ""}`}>{number(stock)} un.</span>
                      <Icono nombre="chevron" className="pos-res-flecha" />
                    </li>
                  );
                })}
              </ul>
            ) : (
              !buscando && (
                <div className="pos-vacio">
                  <Icono nombre="buscar" />
                  <strong>Sin resultados para “{busqueda.trim()}”</strong>
                  <span>Prueba con otra parte del nombre o con el código del producto.</span>
                </div>
              )
            )
          ) : (
            <div className="pos-inicio">
              {recientes.length > 0 && (
                <div className="pos-seccion">
                  <span className="pos-etiqueta">Usados recientemente</span>
                  <div className="pos-recientes">
                    {recientes.map((r) => (
                      <button type="button" key={r.id_producto} className="pos-reciente" onClick={() => elegirProducto(r)} disabled={documentoGuardado}>
                        <span className="pos-avatar">{iniciales(r.nombre)}</span>
                        <span>{r.nombre}</span>
                      </button>
                    ))}
                  </div>
                </div>
              )}
              <div className="pos-vacio">
                <Icono nombre="caja" />
                <strong>Busca un producto para empezar</strong>
                <span>Escribe parte del nombre o el código. Con ↑ ↓ eliges y con Enter lo abres.</span>
              </div>
            </div>
          )}

          {modo.despiece && (
            <details className="pos-despiece">
              <summary>
                <Icono nombre="tijeras" />
                <span>
                  <strong>Despiece de corte</strong>
                  <small>Opcional: adjunta el PDF de la lista para generar la orden de corte con este documento</small>
                </span>
                <Icono nombre="chevron" className="pos-despiece-flecha" />
              </summary>
              <DespieceSketchCut
                key={modo.id}
                ref={despieceRef}
                documentoTipo={modo.despiece.documentoTipo}
                documentoId={modo.despiece.conNumeroEscrito ? (facturaIdGuardada || factura.id_factura) : facturaIdGuardada}
                clienteNombre={factura.cliente?.nombre || factura.busquedaCliente}
                titulo={modo.despiece.titulo}
              />
            </details>
          )}
        </section>

        <aside className={`pos-ticket${documentoGuardado ? " is-guardado" : ""}`} aria-label="Ticket de venta">
          <header className="pos-ticket-head">
            <span className="pos-ticket-icono"><Icono nombre={modo.icono} /></span>
            <div className="pos-ticket-titulo">
              <span className="pos-kicker">{modo.etiqueta}</span>
              <strong>{modo.pideFactura && factura.id_factura ? `${modo.tituloTicket} #${factura.id_factura}` : modo.tituloTicket}</strong>
            </div>
            {carrito.length > 0 && !documentoGuardado && (
              <button type="button" className="pos-icon-btn" onClick={vaciarTicket} aria-label="Vaciar ticket" title="Vaciar ticket">
                <Icono nombre="basura" />
              </button>
            )}
          </header>

          {(modo.pideFactura || modo.clientesUrl) && (
            <div className="pos-factura-datos">
              {modo.pideFactura && (
                <label className="pos-campo pos-campo-num">
                  <span className="pos-etiqueta">N.º factura</span>
                  <input type="number" data-pos="factura" value={factura.id_factura} placeholder="10025" disabled={documentoGuardado}
                         onChange={(e) => setFactura((prev) => ({ ...prev, id_factura: e.target.value }))}
                         onKeyDown={(e) => { if (e.key === "Enter") { e.preventDefault(); enfocar(factura.cliente ? '[data-pos="buscar"]' : '[data-pos="cliente"]'); } }} />
                </label>
              )}

              {modo.clientesUrl && (
                <div className="pos-campo pos-cliente">
                  <span className="pos-etiqueta">Cliente</span>
                  {factura.cliente ? (
                    <div className="pos-cliente-chip">
                      <span className="pos-avatar"><Icono nombre="usuario" /></span>
                      <span className="pos-res-info">
                        <strong>{factura.cliente.nombre}</strong>
                        <small>ID {factura.cliente.id_cliente}{factura.cliente.direccion ? ` · ${factura.cliente.direccion}` : ""}</small>
                      </span>
                      {!documentoGuardado && (
                        <button type="button" className="pos-icon-btn" onClick={quitarCliente} aria-label="Cambiar cliente" title="Cambiar cliente">
                          <Icono nombre="cerrar" />
                        </button>
                      )}
                    </div>
                  ) : (
                    <div className="pos-cliente-buscar">
                      <input type="text" data-pos="cliente" value={factura.busquedaCliente} placeholder="Buscar cliente…" autoComplete="off"
                             onChange={(e) => buscarClientes(e.target.value)} onKeyDown={manejarTecladoCliente}
                             role="combobox" aria-expanded={clientes.length > 0} />
                      {clientes.length > 0 && (
                        <ul className="pos-clientes" role="listbox">
                          {clientes.map((cliente, index) => (
                            <li key={cliente.id_cliente} role="option" aria-selected={index === clienteActivoIndex}
                                className={index === clienteActivoIndex ? "is-activo" : ""}
                                onMouseEnter={() => setClienteActivoIndex(index)}
                                onMouseDown={(e) => { e.preventDefault(); seleccionarCliente(cliente); }}>
                              <strong>{cliente.nombre}</strong>
                              <small>ID {cliente.id_cliente} · {cliente.direccion || "Sin dirección"}</small>
                            </li>
                          ))}
                        </ul>
                      )}
                    </div>
                  )}
                </div>
              )}
            </div>
          )}

          <div className="pos-lineas">
            {carrito.length === 0 ? (
              <div className="pos-vacio pos-vacio-ticket">
                <Icono nombre="ticket" />
                {ultimaVenta && !modo.pideFactura ? (
                  <>
                    <strong>Venta registrada · {money(ultimaVenta.total)}</strong>
                    <span>{ultimaVenta.lineas} línea(s). El ticket quedó listo para la siguiente venta.</span>
                  </>
                ) : (
                  <>
                    <strong>El ticket está vacío</strong>
                    <span>Busca un producto, elige el lote y agrégalo con Enter.</span>
                  </>
                )}
              </div>
            ) : (
              <ul>
                {carrito.map((linea) => {
                  const excede = excesoPorLote[linea.id_lote] !== undefined;
                  return (
                    <li key={linea.key} className={`pos-linea${excede && !modo.permiteNegativo ? " is-mal" : ""}`}>
                      <div className="pos-linea-info">
                        <strong title={linea.nombre}>{linea.nombre}</strong>
                        <small>
                          Lote {linea.id_lote}
                          {excede && (
                            <span className="pos-linea-aviso">
                              {" "}· {modo.permiteNegativo ? "quedará en negativo" : "supera el stock"} ({number(linea.stockLote)} disp.)
                            </span>
                          )}
                        </small>
                      </div>
                      <div className="pos-linea-precio">
                        <span>$</span>
                        <input type="number" step="0.01" min="0" value={linea.precio} aria-label={`Precio de ${linea.nombre}`} disabled={documentoGuardado}
                               onChange={(e) => cambiarLinea(linea.key, { precio: e.target.value })} onFocus={(e) => e.target.select()} />
                      </div>
                      <div className="pos-stepper">
                        <button type="button" aria-label="Menos" disabled={documentoGuardado} onClick={() => sumarCantidad(linea.key, -1)}><Icono nombre="menos" /></button>
                        <input type="number" step="0.01" min="0" value={linea.cantidad} aria-label={`Cantidad de ${linea.nombre}`} disabled={documentoGuardado}
                               onChange={(e) => cambiarLinea(linea.key, { cantidad: e.target.value })} onFocus={(e) => e.target.select()} />
                        <button type="button" aria-label="Más" disabled={documentoGuardado} onClick={() => sumarCantidad(linea.key, 1)}><Icono nombre="mas" /></button>
                      </div>
                      <strong className="pos-linea-total">{money(Number(linea.cantidad || 0) * Number(linea.precio || 0))}</strong>
                      {!documentoGuardado && (
                        <button type="button" className="pos-icon-btn pos-linea-quitar" onClick={() => quitarLinea(linea.key)} aria-label={`Quitar ${linea.nombre}`}>
                          <Icono nombre="cerrar" />
                        </button>
                      )}
                    </li>
                  );
                })}
              </ul>
            )}
          </div>

          <footer className="pos-totales">
            <div className="pos-total-filas">
              <span>{resumen.lineas} línea(s) · {number(resumen.unidades)} un.</span>
              {resumen.total > 0 && <span className={resumen.margen < 0 ? "is-mal" : ""}>Margen {resumen.margen.toFixed(0)} %</span>}
            </div>
            <div className="pos-total">
              <span>Total</span>
              <strong>{money(resumen.total)}</strong>
            </div>
            <div className={`pos-total-fecha is-${fechaInfo.dias === 0 ? "hoy" : fechaInfo.dias > 0 ? "futura" : "otra"}`}>
              <Icono nombre="calendario" />
              <span>Se registra con fecha <strong>{fechaInfo.corta}</strong>{fechaInfo.dias !== 0 && fechaInfo.dias !== null ? ` · ${textoDias(fechaInfo.dias).toLowerCase()}` : " · hoy"}</span>
            </div>

            {documentoGuardado ? (
              <div className="pos-exito">
                <div className="pos-exito-msg">
                  <span className="pos-exito-icono"><Icono nombre="check" /></span>
                  <span><strong>{modo.tituloTicket} #{facturaIdGuardada} guardada</strong><small>Descarga los documentos o empieza otra venta.</small></span>
                </div>
                <div className="pos-exito-acciones">
                  <button type="button" className="pos-btn pos-btn-imprimir" onClick={imprimirComprobante}><Icono nombre="impresora" /> Imprimir</button>
                  <button type="button" className="pos-btn" onClick={descargarComprobante}><Icono nombre="descarga" /> Comprobante{modo.despiece ? " + piezas" : ""}</button>
                  {modo.despiece && <button type="button" className="pos-btn" onClick={imprimirOrdenCorte}><Icono nombre="impresora" /> Imprimir orden</button>}
                  {modo.despiece && <button type="button" className="pos-btn" onClick={descargarOrdenCorte}><Icono nombre="tijeras" /> Orden de corte</button>}
                </div>
                <button type="button" className="pos-cobrar" onClick={nuevaVenta} data-atajo="principal">
                  <Icono nombre="mas" /> Nueva venta
                </button>
              </div>
            ) : (
              <button type="button" className={`pos-cobrar${hayExceso && !modo.permiteNegativo ? " is-bloqueado" : ""}`} data-pos="cobrar" data-atajo="principal"
                      onClick={cobrar} disabled={cobrando || carrito.length === 0}>
                {cobrando ? (
                  <span className="pos-cobrar-texto"><span className="pos-spinner" /> Registrando…</span>
                ) : (
                  <>
                    <span className="pos-cobrar-texto">
                      <Icono nombre={modo.pideFactura ? "documento" : "check"} />
                      {modo.textoCobrar}
                    </span>
                    <span className="pos-cobrar-monto">{money(resumen.total)} <kbd className="kbd">F9</kbd></span>
                  </>
                )}
              </button>
            )}
          </footer>
        </aside>
      </div>

      {toast && (
        <div className="ventas-toast-wrap" role="status" aria-live="polite">
          <div className={`ventas-toast ventas-toast-${toast.tipo}`}>
            <span>{toast.tipo === "ok" ? "✓" : toast.tipo === "err" ? "✕" : "ℹ"}</span>
            <span>{toast.mensaje}</span>
          </div>
        </div>
      )}
    </div>
  );
}
