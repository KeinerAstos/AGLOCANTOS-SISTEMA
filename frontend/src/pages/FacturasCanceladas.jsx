import { useEffect, useMemo, useRef, useState } from "react";
import { apiJson } from "../api/client.js";
import Icono from "../components/Icono.jsx";
import { descargarPdfAutenticado } from "../utils/descargarPdfAutenticado.js";
import { imprimirDocumento } from "../utils/impresion.js";
import { whatsappUrl } from "../utils/catalogoWhatsapp.js";
import "../styles/facturas-canceladas.css";

/*
  Facturas canceladas (pagadas): historial con periodos rápidos, comparación con el periodo anterior,
  gráfica mensual (clic en un mes = filtrar), búsqueda en vivo, detalle lateral (PDF, WhatsApp, anterior/siguiente),
  exportación CSV y ranking de clientes con podio. Datos: /facturas_historial/* (tabla facturas_c, desde 2024).
*/

const MESES = ["Enero", "Febrero", "Marzo", "Abril", "Mayo", "Junio", "Julio", "Agosto", "Septiembre", "Octubre", "Noviembre", "Diciembre"];
const MESES_CORTOS = ["Ene", "Feb", "Mar", "Abr", "May", "Jun", "Jul", "Ago", "Sep", "Oct", "Nov", "Dic"];
const VACIO = { facturas: 0, clientes: 0, unidades: 0, total_facturado: 0, ganancia: 0, ticket_promedio: 0 };
const POR_PAGINA = 15;

const money = (v) => new Intl.NumberFormat("es-CO", { style: "currency", currency: "COP", maximumFractionDigits: 0 }).format(Number(v || 0));
const number = (v, d = 2) => new Intl.NumberFormat("es-CO", { maximumFractionDigits: d }).format(Number(v || 0));
const pct = (v) => `${number(v, 1)} %`;

function moneyCorto(v) {
  const n = Number(v || 0);
  if (Math.abs(n) >= 1e6) return `$${number(n / 1e6, 1)} M`;
  if (Math.abs(n) >= 1e3) return `$${number(n / 1e3, 0)} mil`;
  return money(n);
}

function fecha(v) {
  if (!v) return "—";
  const [a, m, d] = String(v).slice(0, 10).split("-");
  return a && m && d ? `${d}/${m}/${a}` : v;
}

function qs(params) {
  const s = new URLSearchParams();
  Object.entries(params).forEach(([k, v]) => { if (v !== undefined && v !== null && v !== "") s.set(k, String(v)); });
  return s.toString();
}

function claseMargen(m) {
  if (m >= 30) return "is-alto";
  if (m >= 15) return "is-medio";
  return "is-bajo";
}

// periodos rápidos -> { year, month } ("todos" = sin filtro)
function periodos() {
  const hoy = new Date();
  const a = hoy.getFullYear();
  const m = hoy.getMonth() + 1;
  const prevM = m === 1 ? 12 : m - 1;
  const prevA = m === 1 ? a - 1 : a;
  return [
    { id: "mes", texto: "Este mes", year: String(a), month: String(m) },
    { id: "mes-anterior", texto: "Mes anterior", year: String(prevA), month: String(prevM) },
    { id: "anio", texto: "Este año", year: String(a), month: "todos" },
    { id: "anio-anterior", texto: "Año anterior", year: String(a - 1), month: "todos" },
    { id: "todo", texto: "Todo", year: "todos", month: "todos" },
  ];
}

// periodo anterior equivalente, para comparar los indicadores
function periodoAnterior(year, month) {
  if (year === "todos") return null;
  const a = Number(year);
  if (month === "todos") return { year: String(a - 1), month: "todos", texto: `vs ${a - 1}` };
  const m = Number(month);
  return m === 1
    ? { year: String(a - 1), month: "12", texto: `vs dic ${a - 1}` }
    : { year: String(a), month: String(m - 1), texto: `vs ${MESES_CORTOS[m - 2].toLowerCase()}` };
}

function Delta({ actual, previo, texto }) {
  if (previo === null || previo === undefined) return null;
  if (!previo) return actual ? <span className="fc-delta is-nuevo">Nuevo {texto}</span> : null;
  const cambio = ((actual - previo) / Math.abs(previo)) * 100;
  const sube = cambio >= 0;
  return (
    <span className={`fc-delta ${sube ? "is-sube" : "is-baja"}`} title={`Periodo anterior: ${number(previo)}`}>
      <span aria-hidden="true">{sube ? "▲" : "▼"}</span> {number(Math.abs(cambio), 0)} % {texto}
    </span>
  );
}

// ---------- gráfica mensual (barras: total; barra interior: ganancia) ----------
function GraficaMensual({ datos, mesActivo, onElegir, cargando }) {
  const [hover, setHover] = useState(null);
  const [verTabla, setVerTabla] = useState(false);
  const W = 760, H = 220, IZQ = 56, ABAJO = 26, ARRIBA = 12;
  const max = Math.max(1, ...datos.map((d) => d.total));
  const paso = (() => {                                    // 3-4 líneas guía con valores redondos
    const bruto = max / 3;
    const mag = 10 ** Math.floor(Math.log10(bruto));
    return [1, 2, 2.5, 5, 10].map((k) => k * mag).find((v) => v >= bruto) || bruto;
  })();
  const tope = Math.ceil(max / paso) * paso;
  const alto = H - ABAJO - ARRIBA;
  const y = (v) => ARRIBA + alto - (v / tope) * alto;
  const ancho = (W - IZQ) / Math.max(1, datos.length);
  const barra = Math.min(34, ancho * 0.56);
  const guias = [];
  for (let v = 0; v <= tope + 1; v += paso) guias.push(v);
  const total = datos.reduce((t, d) => t + d.total, 0);

  return (
    <div className="fc-grafica">
      <div className="fc-grafica-cabeza">
        <div>
          <h3>Ventas por mes</h3>
          <p>{datos.length ? `${datos[0].etiquetaLarga} – ${datos[datos.length - 1].etiquetaLarga} · ${money(total)}` : "Sin datos"}</p>
        </div>
        <div className="fc-leyenda" aria-label="Leyenda">
          <span><i className="fc-s1" /> Total facturado</span>
          <span><i className="fc-s2" /> Ganancia</span>
          <button type="button" className="fc-link" onClick={() => setVerTabla((v) => !v)} aria-pressed={verTabla}>
            {verTabla ? "Ver gráfica" : "Ver tabla"}
          </button>
        </div>
      </div>

      {verTabla ? (
        <div className="fc-tabla-wrap fc-tabla-mini">
          <table className="fc-tabla">
            <thead><tr><th>Mes</th><th>Facturas</th><th>Total</th><th>Ganancia</th><th>Margen</th></tr></thead>
            <tbody>
              {datos.map((d) => (
                <tr key={d.clave}><td>{d.etiquetaLarga}</td><td>{number(d.facturas, 0)}</td><td className="is-num">{money(d.total)}</td><td className="is-num">{money(d.ganancia)}</td><td>{d.total ? pct((d.ganancia / d.total) * 100) : "—"}</td></tr>
              ))}
            </tbody>
          </table>
        </div>
      ) : (
        <div className={`fc-lienzo${cargando ? " is-cargando" : ""}`} onMouseLeave={() => setHover(null)}>
          <svg viewBox={`0 0 ${W} ${H}`} role="img" aria-label={`Ventas por mes. Total del periodo ${money(total)}.`} preserveAspectRatio="none">
            {guias.map((v) => (
              <g key={v}>
                <line x1={IZQ} x2={W} y1={y(v)} y2={y(v)} className="fc-guia" />
                <text x={IZQ - 8} y={y(v) + 4} className="fc-eje" textAnchor="end">{moneyCorto(v)}</text>
              </g>
            ))}
            {datos.map((d, i) => {
              const cx = IZQ + ancho * i + ancho / 2;
              const activo = mesActivo && mesActivo === d.clave;
              const atenuar = (mesActivo && !activo) || (hover !== null && hover !== i);
              const hTotal = Math.max(d.total > 0 ? 2 : 0, y(0) - y(d.total));
              const hGan = Math.max(0, Math.min(hTotal, y(0) - y(Math.max(0, d.ganancia))));
              const anchoGan = Math.max(6, barra * 0.46);
              return (
                <g key={d.clave} className={`fc-mes${atenuar ? " is-atenuado" : ""}${activo ? " is-activo" : ""}`}>
                  {hTotal > 0 && <path className="fc-s1" d={barraRedonda(cx - barra / 2, y(0) - hTotal, barra, hTotal)} />}
                  {hGan > 0 && <path className="fc-s2 fc-borde" d={barraRedonda(cx - anchoGan / 2, y(0) - hGan, anchoGan, hGan)} />}
                  <text x={cx} y={H - 8} textAnchor="middle" className={`fc-eje${activo ? " is-fuerte" : ""}`}>{d.etiqueta}</text>
                  {/* zona de clic y hover más grande que la barra */}
                  <rect x={IZQ + ancho * i} y={ARRIBA} width={ancho} height={alto + ABAJO} className="fc-zona"
                        onMouseEnter={() => setHover(i)} onClick={() => onElegir(d)}
                        tabIndex={0} role="button" aria-label={`${d.etiquetaLarga}: ${money(d.total)}. Filtrar este mes`}
                        onKeyDown={(e) => { if (e.key === "Enter" || e.key === " ") { e.preventDefault(); onElegir(d); } }}
                        onFocus={() => setHover(i)} onBlur={() => setHover(null)} />
                </g>
              );
            })}
          </svg>
          {hover !== null && datos[hover] && (
            <div className="fc-tooltip" style={{ left: `${((IZQ + ancho * hover + ancho / 2) / W) * 100}%` }}>
              <strong>{datos[hover].etiquetaLarga}</strong>
              <span><i className="fc-s1" /> Total <b>{money(datos[hover].total)}</b></span>
              <span><i className="fc-s2" /> Ganancia <b>{money(datos[hover].ganancia)}</b></span>
              <small>{number(datos[hover].facturas, 0)} facturas · clic para filtrar</small>
            </div>
          )}
        </div>
      )}
    </div>
  );
}

// barra con esquinas superiores redondeadas (4 px) apoyada en la base
function barraRedonda(x, yTop, w, h) {
  const r = Math.min(4, w / 2, h);
  return `M${x},${yTop + h} V${yTop + r} Q${x},${yTop} ${x + r},${yTop} H${x + w - r} Q${x + w},${yTop} ${x + w},${yTop + r} V${yTop + h} Z`;
}

// ---------- panel lateral ----------
function Panel({ abierto, onCerrar, children, etiqueta }) {
  useEffect(() => {
    if (!abierto) return undefined;
    const alTeclear = (e) => { if (e.key === "Escape") onCerrar(); };
    window.addEventListener("keydown", alTeclear);
    return () => window.removeEventListener("keydown", alTeclear);
  }, [abierto, onCerrar]);
  if (!abierto) return null;
  return (
    <div className="fc-panel-fondo" onMouseDown={onCerrar}>
      <aside className="fc-panel" role="dialog" aria-modal="true" aria-label={etiqueta} onMouseDown={(e) => e.stopPropagation()}>
        {children}
      </aside>
    </div>
  );
}

function FacturasCanceladas() {
  const [tab, setTab] = useState("facturas");
  const [anios, setAnios] = useState([]);
  const [year, setYear] = useState(String(new Date().getFullYear()));
  const [month, setMonth] = useState("todos");
  const [campoFecha, setCampoFecha] = useState("cancelacion");
  const [orden, setOrden] = useState("fecha_desc");
  const [masFiltros, setMasFiltros] = useState(false);
  const [busqueda, setBusqueda] = useState("");
  const [q, setQ] = useState("");
  const [page, setPage] = useState(1);

  const [resumen, setResumen] = useState(VACIO);
  const [resumenPrevio, setResumenPrevio] = useState(null);
  const [facturas, setFacturas] = useState([]);
  const [paginacion, setPaginacion] = useState({ page: 1, total: 0, total_pages: 1 });
  const [mensual, setMensual] = useState([]);
  const [error, setError] = useState("");
  const [claveCargada, setClaveCargada] = useState(null);
  const [claveMensual, setClaveMensual] = useState(null);

  const [detalle, setDetalle] = useState(null);        // { cargando } | factura
  const [exportando, setExportando] = useState(false);

  const [topYear, setTopYear] = useState("todos");
  const [topBusqueda, setTopBusqueda] = useState("");
  const [topQ, setTopQ] = useState("");
  const [clientes, setClientes] = useState([]);
  const [topMeta, setTopMeta] = useState({ total_clientes: 0, total_comprado: 0 });
  const [claveClientes, setClaveClientes] = useState(null);
  const [cliente, setCliente] = useState(null);

  const PERIODOS = useMemo(() => periodos(), []);
  const periodoActivo = PERIODOS.find((p) => p.year === year && p.month === month)?.id || "";
  const anterior = periodoAnterior(year, month);
  const filtros = { year, month, date_field: campoFecha, sort: orden, q };
  const clave = JSON.stringify({ ...filtros, page });
  const cargando = claveCargada !== clave;
  const claveTop = JSON.stringify({ topYear, topQ });
  const cargandoClientes = claveClientes !== claveTop;

  // años disponibles
  useEffect(() => {
    let activo = true;
    apiJson("/facturas_historial/anios").then((r) => { if (activo) setAnios(r.data || []); }).catch(() => {});
    return () => { activo = false; };
  }, []);

  // búsqueda en vivo (espera a que se deje de escribir)
  const primeraVez = useRef(true);
  useEffect(() => {
    if (primeraVez.current) { primeraVez.current = false; return undefined; }
    const t = setTimeout(() => { setQ(busqueda.trim()); setPage(1); }, 320);
    return () => clearTimeout(t);
  }, [busqueda]);

  const topPrimera = useRef(true);
  useEffect(() => {
    if (topPrimera.current) { topPrimera.current = false; return undefined; }
    const t = setTimeout(() => setTopQ(topBusqueda.trim()), 320);
    return () => clearTimeout(t);
  }, [topBusqueda]);

  // resumen + lista (+ resumen del periodo anterior para comparar)
  useEffect(() => {
    if (tab !== "facturas") return undefined;
    let activo = true;
    const params = { ...filtros, page, limit: POR_PAGINA };
    (async () => {
      try {
        const [r, l, p] = await Promise.all([
          apiJson(`/facturas_historial/resumen?${qs(params)}`),
          apiJson(`/facturas_historial/facturas?${qs(params)}`),
          anterior ? apiJson(`/facturas_historial/resumen?${qs({ ...params, year: anterior.year, month: anterior.month })}`) : Promise.resolve(null),
        ]);
        if (!activo) return;
        setError("");
        setResumen(r.data || VACIO);
        setFacturas(l.data || []);
        setPaginacion(l.pagination || { page: 1, total: 0, total_pages: 1 });
        setResumenPrevio(p?.data || null);
      } catch (e) {
        if (!activo) return;
        setError(e.message || "No fue posible cargar las facturas.");
        setResumen(VACIO);
        setFacturas([]);
      } finally {
        if (activo) setClaveCargada(clave);
      }
    })();
    return () => { activo = false; };
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [tab, clave]);

  // gráfica mensual (no depende del mes ni de la página)
  const claveGrafica = JSON.stringify({ year, campoFecha, q });
  useEffect(() => {
    if (tab !== "facturas") return undefined;
    let activo = true;
    (async () => {
      try {
        const r = await apiJson(`/facturas_historial/mensual?${qs({ year, date_field: campoFecha, q })}`);
        if (activo) setMensual(r.data || []);
      } catch {
        if (activo) setMensual([]);
      } finally {
        if (activo) setClaveMensual(claveGrafica);
      }
    })();
    return () => { activo = false; };
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [tab, claveGrafica]);

  // ranking de clientes
  useEffect(() => {
    if (tab !== "clientes") return undefined;
    let activo = true;
    (async () => {
      try {
        const r = await apiJson(`/facturas_historial/clientes-top?${qs({ year: topYear, q: topQ, limit: 30 })}`);
        if (!activo) return;
        setClientes(r.data || []);
        setTopMeta(r.meta || { total_clientes: 0, total_comprado: 0 });
      } catch (e) {
        if (activo) { setClientes([]); setError(e.message || "No fue posible cargar los clientes."); }
      } finally {
        if (activo) setClaveClientes(claveTop);
      }
    })();
    return () => { activo = false; };
  }, [tab, claveTop, topYear, topQ]);

  // meses completos (los que no tienen ventas salen en cero)
  const datosGrafica = useMemo(() => {
    const porMes = new Map(mensual.map((d) => [d.mes, d]));
    const lista = [];
    const hoy = new Date();
    const base = year !== "todos" ? new Date(Number(year), 0, 1) : new Date(hoy.getFullYear(), hoy.getMonth() - 11, 1);
    for (let i = 0; i < 12; i += 1) {
      const f = new Date(base.getFullYear(), base.getMonth() + i, 1);
      const clave = `${f.getFullYear()}-${String(f.getMonth() + 1).padStart(2, "0")}`;
      const d = porMes.get(clave) || { facturas: 0, total: 0, ganancia: 0 };
      lista.push({
        ...d,
        clave,
        anio: f.getFullYear(),
        mes: f.getMonth() + 1,
        etiqueta: MESES_CORTOS[f.getMonth()],
        etiquetaLarga: `${MESES[f.getMonth()]} ${f.getFullYear()}`,
      });
    }
    return lista;
  }, [mensual, year]);

  const mesActivo = month !== "todos" && year !== "todos" ? `${year}-${String(month).padStart(2, "0")}` : null;

  const elegirPeriodo = (p) => { setYear(p.year); setMonth(p.month); setPage(1); };
  const elegirMes = (d) => {
    if (mesActivo === d.clave) { setMonth("todos"); setYear(String(d.anio)); }
    else { setYear(String(d.anio)); setMonth(String(d.mes)); }
    setPage(1);
  };
  const limpiar = () => {
    setYear("todos"); setMonth("todos"); setCampoFecha("cancelacion"); setOrden("fecha_desc"); setBusqueda(""); setQ(""); setPage(1);
  };

  // ---------- detalle ----------
  const abrirFactura = async (f) => {
    setDetalle({ cargando: true, id_factura: f.id_factura, id_cliente: f.id_cliente });
    try {
      const r = await apiJson(`/facturas_historial/facturas/${f.id_factura}?${qs({ id_cliente: f.id_cliente })}`);
      setDetalle(r.data);
    } catch (e) {
      setDetalle(null);
      setError(e.message || "No fue posible consultar la factura.");
    }
  };
  const indiceDetalle = detalle ? facturas.findIndex((f) => f.id_factura === detalle.id_factura && f.id_cliente === detalle.id_cliente) : -1;
  const moverDetalle = (delta) => {
    const sig = facturas[indiceDetalle + delta];
    if (sig) abrirFactura(sig);
  };

  useEffect(() => {
    if (!detalle || detalle.cargando) return undefined;
    const alTeclear = (e) => {
      if (["INPUT", "TEXTAREA", "SELECT"].includes(e.target?.tagName)) return;
      if (e.key === "ArrowDown" || e.key === "ArrowRight") { e.preventDefault(); moverDetalle(1); }
      if (e.key === "ArrowUp" || e.key === "ArrowLeft") { e.preventDefault(); moverDetalle(-1); }
    };
    window.addEventListener("keydown", alTeclear);
    return () => window.removeEventListener("keydown", alTeclear);
  });

  const descargarPdf = async (f) => {
    try {
      await descargarPdfAutenticado({ ruta: `/facturas_cancelar/pdf/${encodeURIComponent(f.id_factura)}`, nombreArchivo: `factura_${f.id_factura}.pdf` });
    } catch (e) {
      setError(e.message || "No se pudo descargar el PDF.");
    }
  };

  const waCliente = (f) => whatsappUrl(
    f.telefono,
    `Hola ${f.cliente}, te compartimos el resumen de tu factura #${f.id_factura}, pagada el ${fecha(f.fecha_cancelacion)}, por ${money(f.total_factura)}. ¡Gracias por tu compra!`
  );

  // ---------- exportar CSV (todas las páginas del filtro actual) ----------
  const exportarCsv = async () => {
    setExportando(true);
    try {
      const filas = [];
      let pagina = 1;
      let totalPaginas = 1;
      do {
        const r = await apiJson(`/facturas_historial/facturas?${qs({ ...filtros, page: pagina, limit: 100 })}`);
        filas.push(...(r.data || []));
        totalPaginas = r.pagination?.total_pages || 1;
        pagina += 1;
      } while (pagina <= totalPaginas && pagina <= 200);
      const celda = (v) => `"${String(v ?? "").replace(/"/g, '""')}"`;
      const cabecera = ["Factura", "ID cliente", "Cliente", "Teléfono", "Fecha venta", "Fecha pago", "Ítems", "Unidades", "Total", "Costo", "Ganancia", "Margen %"];
      const lineas = filas.map((f) => [f.id_factura, f.id_cliente, f.cliente, f.telefono, f.fecha_venta, f.fecha_cancelacion, f.lineas, f.unidades,
        Math.round(f.total_factura), Math.round(f.costo_factura), Math.round(f.ganancia), number(f.margen, 1)].map(celda).join(";"));
      const blob = new Blob([`\ufeff${cabecera.map(celda).join(";")}\n${lineas.join("\n")}`], { type: "text/csv;charset=utf-8" });
      const url = URL.createObjectURL(blob);
      const a = document.createElement("a");
      a.href = url;
      a.download = `facturas_canceladas_${year}${month !== "todos" ? `-${String(month).padStart(2, "0")}` : ""}.csv`;
      document.body.appendChild(a);
      a.click();
      a.remove();
      URL.revokeObjectURL(url);
    } catch (e) {
      setError(e.message || "No se pudo exportar.");
    } finally {
      setExportando(false);
    }
  };

  const abrirCliente = async (c) => {
    setCliente({ cargando: true, cliente: c.cliente });
    try {
      const r = await apiJson(`/facturas_historial/clientes/${c.id_cliente}?${qs({ year: topYear })}`);
      setCliente(r.data);
    } catch (e) {
      setCliente(null);
      setError(e.message || "No fue posible consultar el cliente.");
    }
  };

  const maxCliente = Math.max(1, ...clientes.map((c) => Number(c.total_comprado || 0)));
  const p = resumenPrevio;
  const tituloPeriodo = year === "todos" ? "Desde 2024" : month === "todos" ? `Año ${year}` : `${MESES[Number(month) - 1]} ${year}`;

  return (
    <div className="fc">
      <div className="fc-pestanas" role="tablist">
        <button type="button" role="tab" aria-selected={tab === "facturas"} className={tab === "facturas" ? "is-on" : ""} onClick={() => setTab("facturas")}>
          <Icono nombre="recibo" /> Historial de facturas
        </button>
        <button type="button" role="tab" aria-selected={tab === "clientes"} className={tab === "clientes" ? "is-on" : ""} onClick={() => setTab("clientes")}>
          <Icono nombre="usuarios" /> Clientes que más compran
        </button>
      </div>

      {error ? <div className="fc-alerta" role="alert">{error}<button type="button" onClick={() => setError("")} aria-label="Cerrar aviso"><Icono nombre="cerrar" /></button></div> : null}

      {tab === "facturas" ? (
        <>
          <div className="fc-barra">
            <div className="fc-chips" role="group" aria-label="Periodo">
              {PERIODOS.map((per) => (
                <button key={per.id} type="button" className={periodoActivo === per.id ? "is-on" : ""} aria-pressed={periodoActivo === per.id} onClick={() => elegirPeriodo(per)}>
                  {per.texto}
                </button>
              ))}
              {!periodoActivo && <span className="fc-chip-custom">{tituloPeriodo}</span>}
            </div>
            <div className="fc-buscar">
              <Icono nombre="buscar" />
              <input type="search" value={busqueda} onChange={(e) => setBusqueda(e.target.value)} placeholder="Factura, cliente, ID o teléfono" aria-label="Buscar facturas" />
            </div>
            <button type="button" className={`fc-btn${masFiltros ? " is-on" : ""}`} onClick={() => setMasFiltros((v) => !v)} aria-expanded={masFiltros}>Más filtros</button>
            <button type="button" className="fc-btn" onClick={exportarCsv} disabled={exportando || !paginacion.total}>
              <Icono nombre="descarga" /> {exportando ? "Exportando…" : "Exportar CSV"}
            </button>
          </div>

          {masFiltros && (
            <div className="fc-filtros">
              <label><span>Año</span>
                <select value={year} onChange={(e) => { setYear(e.target.value); setPage(1); }}>
                  <option value="todos">Todos desde 2024</option>
                  {anios.map((a) => <option key={a} value={a}>{a}</option>)}
                </select>
              </label>
              <label><span>Mes</span>
                <select value={month} onChange={(e) => { setMonth(e.target.value); setPage(1); }} disabled={year === "todos"}>
                  <option value="todos">Todos los meses</option>
                  {MESES.map((m, i) => <option key={m} value={String(i + 1)}>{m}</option>)}
                </select>
              </label>
              <label><span>Filtrar por</span>
                <select value={campoFecha} onChange={(e) => { setCampoFecha(e.target.value); setPage(1); }}>
                  <option value="cancelacion">Fecha de pago</option>
                  <option value="venta">Fecha de venta</option>
                </select>
              </label>
              <label><span>Orden</span>
                <select value={orden} onChange={(e) => { setOrden(e.target.value); setPage(1); }}>
                  <option value="fecha_desc">Más recientes</option>
                  <option value="fecha_asc">Más antiguas</option>
                  <option value="total_desc">Mayor valor</option>
                  <option value="total_asc">Menor valor</option>
                  <option value="cliente_asc">Cliente A–Z</option>
                </select>
              </label>
              <button type="button" className="fc-link" onClick={limpiar}>Limpiar filtros</button>
            </div>
          )}

          <section className="fc-kpis" aria-label={`Indicadores · ${tituloPeriodo}`}>
            <article className="is-principal">
              <span>Total facturado</span>
              <strong>{money(resumen.total_facturado)}</strong>
              <Delta actual={resumen.total_facturado} previo={p?.total_facturado} texto={anterior?.texto} />
            </article>
            <article>
              <span>Facturas</span>
              <strong>{number(resumen.facturas, 0)}</strong>
              <Delta actual={resumen.facturas} previo={p?.facturas} texto={anterior?.texto} />
            </article>
            <article>
              <span>Ticket promedio</span>
              <strong>{money(resumen.ticket_promedio)}</strong>
              <Delta actual={resumen.ticket_promedio} previo={p?.ticket_promedio} texto={anterior?.texto} />
            </article>
            <article>
              <span>Clientes</span>
              <strong>{number(resumen.clientes, 0)}</strong>
              <small>{number(resumen.unidades)} unidades</small>
            </article>
            <article className="is-ganancia">
              <span>Ganancia estimada</span>
              <strong>{money(resumen.ganancia)}</strong>
              <small>{resumen.total_facturado ? `${pct((resumen.ganancia / resumen.total_facturado) * 100)} de margen` : "Con el costo del lote"}</small>
            </article>
          </section>

          <GraficaMensual datos={datosGrafica} mesActivo={mesActivo} onElegir={elegirMes} cargando={claveMensual !== claveGrafica} />

          <section className="fc-lista">
            <div className="fc-lista-cabeza">
              <h3>{tituloPeriodo}</h3>
              <span>{cargando ? "Cargando…" : `${number(paginacion.total, 0)} facturas${q ? ` para “${q}”` : ""}`}</span>
            </div>
            <div className="fc-tabla-wrap">
              <table className="fc-tabla fc-tabla-facturas">
                <thead>
                  <tr><th>Factura</th><th>Cliente</th><th>Venta</th><th>Pago</th><th>Ítems</th><th className="is-num">Total</th><th className="is-num">Ganancia</th><th aria-label="Abrir" /></tr>
                </thead>
                <tbody>
                  {cargando && !facturas.length ? (
                    Array.from({ length: 6 }).map((_, i) => <tr key={i} className="fc-esqueleto"><td colSpan="8"><span /></td></tr>)
                  ) : facturas.length === 0 ? (
                    <tr><td colSpan="8" className="fc-vacio">No encontramos facturas con esos filtros.</td></tr>
                  ) : (
                    facturas.map((f) => {
                      const sel = detalle && detalle.id_factura === f.id_factura && detalle.id_cliente === f.id_cliente;
                      return (
                        <tr key={`${f.id_cliente}-${f.id_factura}`} className={`${sel ? "is-sel" : ""}${cargando ? " is-viejo" : ""}`} onClick={() => abrirFactura(f)}
                            tabIndex={0} onKeyDown={(e) => { if (e.key === "Enter") abrirFactura(f); }}>
                          <td><strong>#{f.id_factura}</strong></td>
                          <td><strong>{f.cliente}</strong><small>{f.telefono || "Sin teléfono"}</small></td>
                          <td>{fecha(f.fecha_venta)}</td>
                          <td>{fecha(f.fecha_cancelacion)}</td>
                          <td>{number(f.lineas, 0)}<small>{number(f.unidades)} un.</small></td>
                          <td className="is-num"><strong>{money(f.total_factura)}</strong></td>
                          <td className="is-num">{money(f.ganancia)}<span className={`fc-margen ${claseMargen(f.margen)}`}>{pct(f.margen)}</span></td>
                          <td className="fc-flecha"><Icono nombre="chevron" /></td>
                        </tr>
                      );
                    })
                  )}
                </tbody>
              </table>
            </div>
            <footer className="fc-paginas">
              <span>Página {paginacion.page} de {paginacion.total_pages}</span>
              <div>
                <button type="button" className="fc-btn" disabled={page <= 1 || cargando} onClick={() => setPage((v) => Math.max(1, v - 1))}>Anterior</button>
                <button type="button" className="fc-btn" disabled={page >= paginacion.total_pages || cargando} onClick={() => setPage((v) => v + 1)}>Siguiente</button>
              </div>
            </footer>
          </section>
        </>
      ) : (
        <>
          <div className="fc-barra">
            <div className="fc-chips" role="group" aria-label="Periodo del ranking">
              <button type="button" className={topYear === "todos" ? "is-on" : ""} onClick={() => setTopYear("todos")}>Todos los años</button>
              {anios.map((a) => <button key={a} type="button" className={topYear === String(a) ? "is-on" : ""} onClick={() => setTopYear(String(a))}>{a}</button>)}
            </div>
            <div className="fc-buscar">
              <Icono nombre="buscar" />
              <input type="search" value={topBusqueda} onChange={(e) => setTopBusqueda(e.target.value)} placeholder="Nombre, ID o teléfono" aria-label="Buscar cliente" />
            </div>
          </div>

          <section className="fc-kpis fc-kpis-3">
            <article><span>Clientes con compras</span><strong>{number(topMeta.total_clientes, 0)}</strong></article>
            <article className="is-principal"><span>Compra acumulada</span><strong>{money(topMeta.total_comprado)}</strong></article>
            <article><span>Top 3 concentra</span><strong>{topMeta.total_comprado ? pct((clientes.slice(0, 3).reduce((t, c) => t + Number(c.total_comprado || 0), 0) / topMeta.total_comprado) * 100) : "—"}</strong><small>del total comprado</small></article>
          </section>

          {cargandoClientes && !clientes.length ? <div className="fc-vacio">Calculando ranking…</div> : clientes.length === 0 ? <div className="fc-vacio">No hay clientes para mostrar.</div> : (
            <>
              <section className="fc-podio" aria-label="Tres clientes que más compran">
                {[1, 0, 2].map((i) => clientes[i] && (
                  <button type="button" key={clientes[i].id_cliente} className={`fc-podio-${i + 1}`} onClick={() => abrirCliente(clientes[i])}>
                    <span className="fc-podio-puesto">{i + 1}</span>
                    <span className="fc-podio-avatar">{clientes[i].cliente.split(/\s+/).slice(0, 2).map((x) => x[0]).join("").toUpperCase()}</span>
                    <strong>{clientes[i].cliente}</strong>
                    <b>{money(clientes[i].total_comprado)}</b>
                    <small>{number(clientes[i].facturas, 0)} facturas · ticket {moneyCorto(clientes[i].ticket_promedio)}</small>
                  </button>
                ))}
              </section>

              <section className="fc-lista">
                <div className="fc-ranking">
                  {clientes.map((c) => (
                    <button type="button" key={c.id_cliente} className="fc-rank" onClick={() => abrirCliente(c)}>
                      <span className="fc-rank-num">{c.posicion}</span>
                      <span className="fc-rank-nombre"><strong>{c.cliente}</strong><small>{number(c.facturas, 0)} facturas · última {fecha(c.ultima_compra)}</small></span>
                      <span className="fc-rank-barra"><i style={{ width: `${Math.max(3, (Number(c.total_comprado || 0) / maxCliente) * 100)}%` }} /></span>
                      <span className="fc-rank-valor"><strong>{money(c.total_comprado)}</strong><small>ticket {moneyCorto(c.ticket_promedio)}</small></span>
                    </button>
                  ))}
                </div>
              </section>
            </>
          )}
        </>
      )}

      {/* detalle de factura */}
      <Panel abierto={Boolean(detalle)} onCerrar={() => setDetalle(null)} etiqueta={`Factura ${detalle?.id_factura || ""}`}>
        {detalle?.cargando ? <div className="fc-panel-cargando">Cargando factura #{detalle.id_factura}…</div> : detalle ? (
          <>
            <header className="fc-panel-cabeza">
              <div>
                <span className="fc-kicker">Factura pagada</span>
                <h3>#{detalle.id_factura}</h3>
                <p>{detalle.cliente} · ID {detalle.id_cliente}</p>
              </div>
              <div className="fc-panel-nav">
                <button type="button" onClick={() => moverDetalle(-1)} disabled={indiceDetalle <= 0} aria-label="Factura anterior" title="Anterior (↑)"><Icono nombre="chevron" style={{ transform: "rotate(-90deg)" }} /></button>
                <button type="button" onClick={() => moverDetalle(1)} disabled={indiceDetalle < 0 || indiceDetalle >= facturas.length - 1} aria-label="Factura siguiente" title="Siguiente (↓)"><Icono nombre="chevron" style={{ transform: "rotate(90deg)" }} /></button>
                <button type="button" onClick={() => setDetalle(null)} aria-label="Cerrar" title="Cerrar (Esc)"><Icono nombre="cerrar" /></button>
              </div>
            </header>

            <div className="fc-panel-kpis">
              <article><span>Total</span><strong>{money(detalle.total_factura)}</strong></article>
              <article><span>Ganancia</span><strong>{money(detalle.ganancia)}</strong></article>
              <article><span>Venta</span><strong>{fecha(detalle.fecha_venta)}</strong></article>
              <article><span>Pago</span><strong>{fecha(detalle.fecha_cancelacion)}</strong></article>
            </div>

            <div className="fc-panel-cliente">
              <Icono nombre="usuario" />
              <span>{detalle.telefono || "Sin teléfono"}</span>
              <span>{detalle.direccion || "Sin dirección"}</span>
            </div>

            <div className="fc-panel-acciones">
              <button type="button" className="fc-btn is-primario" onClick={() => imprimirDocumento({ ruta: `/facturas_cancelar/pdf/${encodeURIComponent(detalle.id_factura)}`, titulo: `Factura #${detalle.id_factura}`, tipo: "factura" }).catch((e) => setError(e.message))}><Icono nombre="impresora" /> Imprimir</button>
              <button type="button" className="fc-btn" onClick={() => descargarPdf(detalle)}><Icono nombre="descarga" /> Descargar PDF</button>
              {waCliente(detalle)
                ? <a className="fc-btn is-wa" href={waCliente(detalle)} target="_blank" rel="noreferrer">Enviar por WhatsApp</a>
                : <span className="fc-btn is-off" title="El cliente no tiene teléfono registrado">Sin WhatsApp</span>}
            </div>

            <h4 className="fc-panel-sub">Productos ({detalle.productos?.length || 0})</h4>
            <ul className="fc-productos">
              {detalle.productos?.map((item) => (
                <li key={item.id_codigo}>
                  <div><strong>{item.producto}</strong><small>Lote {item.id_lote ?? "—"} · {number(item.cantidad)} × {money(item.precio_venta)}</small></div>
                  <div className="is-num"><strong>{money(item.total_linea)}</strong><small className={Number(item.ganancia_linea) < 0 ? "is-mal" : ""}>gana {money(item.ganancia_linea)}</small></div>
                </li>
              ))}
            </ul>
            <p className="fc-panel-ayuda">↑ ↓ para pasar entre facturas · Esc para cerrar</p>
          </>
        ) : null}
      </Panel>

      {/* detalle de cliente */}
      <Panel abierto={Boolean(cliente)} onCerrar={() => setCliente(null)} etiqueta={`Cliente ${cliente?.cliente || ""}`}>
        {cliente?.cargando ? <div className="fc-panel-cargando">Cargando {cliente.cliente}…</div> : cliente ? (
          <>
            <header className="fc-panel-cabeza">
              <div>
                <span className="fc-kicker">Historial del cliente</span>
                <h3>{cliente.cliente}</h3>
                <p>ID {cliente.id_cliente} · {cliente.telefono || "Sin teléfono"}</p>
              </div>
              <div className="fc-panel-nav">
                <button type="button" onClick={() => setCliente(null)} aria-label="Cerrar"><Icono nombre="cerrar" /></button>
              </div>
            </header>
            <div className="fc-panel-kpis">
              <article><span>Total comprado</span><strong>{money(cliente.total_comprado)}</strong></article>
              <article><span>Facturas</span><strong>{number(cliente.facturas, 0)}</strong></article>
              <article><span>Ticket promedio</span><strong>{money(cliente.ticket_promedio)}</strong></article>
              <article><span>Cliente desde</span><strong>{fecha(cliente.primera_compra)}</strong></article>
            </div>
            {cliente.por_anio?.length ? (
              <>
                <h4 className="fc-panel-sub">Por año</h4>
                <div className="fc-anios">
                  {cliente.por_anio.map((a) => <article key={a.anio}><span>{a.anio}</span><strong>{money(a.total)}</strong><small>{number(a.facturas, 0)} facturas</small></article>)}
                </div>
              </>
            ) : null}
            <h4 className="fc-panel-sub">Facturas recientes</h4>
            <ul className="fc-productos">
              {cliente.facturas_recientes?.map((f) => (
                <li key={`${f.id_cliente}-${f.id_factura}`} className="is-clic" onClick={() => { setCliente(null); setTab("facturas"); abrirFactura(f); }}>
                  <div><strong>#{f.id_factura}</strong><small>Pagada {fecha(f.fecha_cancelacion)} · {number(f.lineas, 0)} ítems</small></div>
                  <div className="is-num"><strong>{money(f.total_factura)}</strong><small>abrir →</small></div>
                </li>
              ))}
            </ul>
          </>
        ) : null}
      </Panel>
    </div>
  );
}

export default FacturasCanceladas;
