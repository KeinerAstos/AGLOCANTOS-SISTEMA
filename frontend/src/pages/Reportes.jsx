import { useEffect, useMemo, useState } from "react";
import { apiFetch } from "../api/client.js";
import { BarrasAgrupadas, BarrasHorizontales, LineaSimple } from "../components/Graficas.jsx";
import Icono from "../components/Icono.jsx";
import "../styles/reportes.css";

// Reportes analíticos. Gráficas propias (components/Graficas.jsx) con la paleta validada:
// Ventas = azul (s1), Ganancia = aqua (s3, igual que en Facturas canceladas); tipos de venta en orden fijo s1/s2/s3.
const ALCANCES = [
  { value: "vendido", label: "Total vendido", help: "Todo lo vendido, cobrado o pendiente" },
  { value: "cobrado", label: "Cobrado", help: "Dinero efectivamente recibido" },
  { value: "pendiente", label: "Crédito pendiente", help: "Cartera que sigue abierta" },
];
const SERIES = [{ k: "ventas", nombre: "Ventas", color: "s1" }, { k: "ganancia", nombre: "Ganancia", color: "s3" }];
const MESES = ["ene", "feb", "mar", "abr", "may", "jun", "jul", "ago", "sep", "oct", "nov", "dic"];

const num = (v) => Number(v || 0);
const money = (v) => num(v).toLocaleString("es-CO", { style: "currency", currency: "COP", maximumFractionDigits: 0 });
const number = (v, d = 1) => num(v).toLocaleString("es-CO", { maximumFractionDigits: d });
const percent = (v) => `${num(v).toLocaleString("es-CO", { minimumFractionDigits: 1, maximumFractionDigits: 1 })} %`;
const moneyCorto = (v) => {
  const n = num(v); const a = Math.abs(n); const s = n < 0 ? "-" : "";
  if (a >= 1e9) return `${s}$${(a / 1e9).toLocaleString("es-CO", { maximumFractionDigits: 1 })} mil M`;
  if (a >= 1e6) return `${s}$${(a / 1e6).toLocaleString("es-CO", { maximumFractionDigits: 1 })} M`;
  if (a >= 1e3) return `${s}$${Math.round(a / 1e3)} mil`;
  return `${s}$${a}`;
};
// cada tipo de venta conserva su color en toda la página (gráfica y tabla), sin importar el orden de los datos
const COLOR_TIPO = { VENTA_RAPIDA: "s1", VENTA_FACTURADA: "s2", FIANZA: "s3" };

function mesActual() {
  const now = new Date();
  return `${now.getFullYear()}-${String(now.getMonth() + 1).padStart(2, "0")}`;
}
function formatDate(value, options = {}) {
  if (!value) return "—";
  const date = new Date(`${String(value).slice(0, 10)}T00:00:00`);
  return date.toLocaleDateString("es-CO", { day: "numeric", month: "long", year: "numeric", ...options });
}
function formatMonth(value) {
  if (!value) return "";
  const [y, m] = value.split("-").map(Number);
  const t = new Date(y, m - 1, 1).toLocaleDateString("es-CO", { month: "long", year: "numeric" });
  return t.charAt(0).toUpperCase() + t.slice(1);
}
// ciclo comercial 21–20 a partir de su mes base ("2026-12-01" → "dic 26" / "21 dic 2026 – 20 ene 2027")
function etiquetasCiclo(mesBase) {
  const [y, m] = String(mesBase).slice(0, 7).split("-").map(Number);
  const sig = m === 12 ? [y + 1, 1] : [y, m + 1];
  return { corta: `${MESES[m - 1]} ${String(y).slice(2)}`, larga: `21 ${MESES[m - 1]} ${y} – 20 ${MESES[sig[1] - 1]} ${sig[0]}` };
}
function nivelMargen(v) {
  const m = num(v);
  if (m >= 25) return ["excelente", "Excelente"];
  if (m >= 12) return ["aceptable", "Aceptable"];
  if (m >= 0) return ["bajo", "Bajo"];
  return ["perdida", "Pérdida"];
}

function Delta({ actual, anterior, puntos = false }) {
  const a = num(actual); const b = num(anterior);
  if (!b) return <small className="rp-delta neutro">Sin periodo anterior</small>;
  const d = puntos ? a - b : ((a - b) / Math.abs(b)) * 100;
  const sube = d >= 0;
  return (
    <small className={`rp-delta ${sube ? "sube" : "baja"}`} title="Contra el ciclo anterior">
      <span aria-hidden="true">{sube ? "▲" : "▼"}</span> {number(Math.abs(d), 1)}{puntos ? " pts" : " %"}
    </small>
  );
}

function Margen({ valor }) {
  const [clase, texto] = nivelMargen(valor);
  return <span className={`rp-margen ${clase}`} title={texto}>{percent(valor)}</span>;
}

export default function Reportes() {
  const [resumen, setResumen] = useState(null);
  const [evolucion, setEvolucion] = useState([]);
  const [ventasTipo, setVentasTipo] = useState([]);
  const [productosRentables, setProductosRentables] = useState([]);
  const [productosVendidos, setProductosVendidos] = useState([]);

  const [mes, setMes] = useState(mesActual());
  const [periodoMes, setPeriodoMes] = useState("calendario");
  const [alcanceMes, setAlcanceMes] = useState("vendido");
  const [ventasMes, setVentasMes] = useState(null);
  const [fechaSeleccionada, setFechaSeleccionada] = useState("");
  const [detalleDia, setDetalleDia] = useState(null);
  const [tipoDetalle, setTipoDetalle] = useState("");
  const [busqueda, setBusqueda] = useState("");
  const [busquedaAplicada, setBusquedaAplicada] = useState("");
  const [paginaDetalle, setPaginaDetalle] = useState(1);
  const [verTodosPeriodos, setVerTodosPeriodos] = useState(false);

  const [loading, setLoading] = useState(false);
  const [loadingMes, setLoadingMes] = useState(false);
  const [loadingDetalle, setLoadingDetalle] = useState(false);
  const [error, setError] = useState("");
  const [errorMes, setErrorMes] = useState("");
  const [actualizado, setActualizado] = useState(null);

  const leerRespuesta = async (response, fallback) => {
    let data;
    try { data = await response.json(); } catch { data = null; }
    if (!response.ok) throw new Error(data?.message || data?.error || fallback);
    return data;
  };

  const cargarReportes = async () => {
    setLoading(true);
    setError("");
    try {
      const respuestas = await Promise.all([
        apiFetch("/reportes/resumen-avanzado?alcance=vendido"),
        apiFetch("/reportes/evolucion?alcance=vendido"),
        apiFetch("/reportes/ventas-tipo?alcance=vendido"),
        apiFetch("/reportes/productos-rentables?limit=8&alcance=vendido"),
        apiFetch("/reportes/productos-mas-vendidos?limit=12&alcance=vendido"),
      ]);
      const [r, e, t, pr, pv] = await Promise.all([
        leerRespuesta(respuestas[0], "Error cargando resumen"),
        leerRespuesta(respuestas[1], "Error cargando evolución"),
        leerRespuesta(respuestas[2], "Error cargando ventas por tipo"),
        leerRespuesta(respuestas[3], "Error cargando productos rentables"),
        leerRespuesta(respuestas[4], "Error cargando productos vendidos"),
      ]);
      setResumen(r || {});
      setEvolucion(Array.isArray(e) ? e : []);
      setVentasTipo(Array.isArray(t) ? t : []);
      setProductosRentables(Array.isArray(pr) ? pr : []);
      setProductosVendidos(Array.isArray(pv) ? pv : []);
      setActualizado(new Date());
    } catch (err) {
      console.error("Error cargando reportes:", err);
      setError(err.message || "No se pudieron cargar los reportes.");
    } finally {
      setLoading(false);
    }
  };

  const cargarVentasMes = async () => {
    setLoadingMes(true);
    setErrorMes("");
    try {
      const params = new URLSearchParams({ mes, periodo: periodoMes, alcance: alcanceMes });
      const data = await leerRespuesta(await apiFetch(`/reportes/ventas-mes?${params}`), "Error cargando ventas del mes");
      setVentasMes(data);
      const conMovimiento = (data?.dias || []).filter((d) => num(d.ventas) !== 0 || num(d.documentos) > 0);
      const ultima = conMovimiento.at(-1)?.fecha || data?.dias?.[0]?.fecha || "";
      setFechaSeleccionada((actual) => (data?.dias?.some((d) => d.fecha === actual) ? actual : ultima));
    } catch (err) {
      console.error("Error cargando ventas del mes:", err);
      setErrorMes(err.message || "No se pudo cargar el análisis mensual.");
      setVentasMes(null);
      setDetalleDia(null);
    } finally {
      setLoadingMes(false);
    }
  };

  const cargarDetalleDia = async () => {
    if (!fechaSeleccionada) return;
    setLoadingDetalle(true);
    try {
      const params = new URLSearchParams({ fecha: fechaSeleccionada, alcance: alcanceMes, page: String(paginaDetalle), limit: "25" });
      if (tipoDetalle) params.set("tipo", tipoDetalle);
      if (busquedaAplicada) params.set("q", busquedaAplicada);
      setDetalleDia(await leerRespuesta(await apiFetch(`/reportes/ventas-dia?${params}`), "Error cargando detalle del día"));
    } catch (err) {
      console.error("Error cargando detalle del día:", err);
      setErrorMes(err.message || "No se pudo cargar el detalle del día.");
      setDetalleDia(null);
    } finally {
      setLoadingDetalle(false);
    }
  };

  // traer datos al abrir y cuando cambian los filtros (las funciones marcan "cargando" antes de pedir)
  useEffect(() => { cargarReportes(); }, []); // eslint-disable-line react-hooks/exhaustive-deps, react-hooks/set-state-in-effect
  useEffect(() => { cargarVentasMes(); }, [mes, periodoMes, alcanceMes]); // eslint-disable-line react-hooks/exhaustive-deps, react-hooks/set-state-in-effect
  useEffect(() => { cargarDetalleDia(); }, [fechaSeleccionada, alcanceMes, tipoDetalle, busquedaAplicada, paginaDetalle]); // eslint-disable-line react-hooks/exhaustive-deps, react-hooks/set-state-in-effect

  // al cambiar de mes, periodo o alcance el detalle vuelve a empezar (sin filtros, página 1)
  const reiniciarDetalle = () => { setPaginaDetalle(1); setTipoDetalle(""); setBusqueda(""); setBusquedaAplicada(""); };
  const elegirMes = (valor) => { reiniciarDetalle(); setMes(valor); };

  // ── datos para las gráficas ──
  const periodos = useMemo(() => evolucion.map((p) => {
    const e = etiquetasCiclo(p.mes_base);
    return { ...p, clave: p.mes_base, etiqueta: e.corta, etiquetaLarga: e.larga, ventas: num(p.ventas), ganancia: num(p.ganancia), margen: num(p.margen) };
  }), [evolucion]);
  const ultimos12 = periodos.slice(-12);
  const actual = periodos.at(-1);
  const anterior = periodos.at(-2);
  const totalVentasEvolucion = periodos.reduce((t, p) => t + p.ventas, 0);

  const dias = useMemo(() => (ventasMes?.dias || []).map((d) => ({
    ...d, clave: d.fecha, etiqueta: String(d.dia),
    etiquetaLarga: (() => { const t = formatDate(d.fecha, { weekday: "long", year: undefined }); return t.charAt(0).toUpperCase() + t.slice(1); })(),
    ventas: num(d.ventas), ganancia: num(d.ganancia),
  })), [ventasMes]);

  const tipos = ventasTipo.map((t) => ({ clave: t.tipo_venta, nombre: t.tipo_label, color: COLOR_TIPO[t.tipo_venta], valor: num(t.ventas), margen: t.margen, documentos: t.documentos, ganancia: t.ganancia }));
  const maxRentable = Math.max(1, ...productosRentables.map((p) => Math.abs(num(p.ganancia))));
  const maxUnidades = Math.max(1, ...productosVendidos.map((p) => num(p.unidades)));

  const cambiarMes = (delta) => {
    const [y, m] = mes.split("-").map(Number);
    const d = new Date(y, m - 1 + delta, 1);
    elegirMes(`${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, "0")}`);
  };

  const resumenMes = ventasMes?.resumen || {};
  const comparativo = ventasMes?.comparativo || {};
  const resumenDia = detalleDia?.resumen || {};
  const itemsDetalle = detalleDia?.items || [];
  const pagination = detalleDia?.pagination || { page: 1, total: 0, total_pages: 1 };
  const filasPeriodo = verTodosPeriodos ? [...periodos].reverse() : [...periodos].reverse().slice(0, 12);

  return (
    <section className="rp">
      <header className="rp-cabeza">
        <div>
          <span className="rp-ceja">ANÁLISIS</span>
          <h2>Reportes</h2>
          <p>Ventas, utilidad y productos, con el detalle de cada día. Ciclo comercial del 21 al 20; las flechas comparan el ciclo actual con el anterior.</p>
        </div>
        <div className="rp-cabeza-acciones">
          {actualizado ? <small>Actualizado {actualizado.toLocaleTimeString("es-CO", { hour: "2-digit", minute: "2-digit" })}</small> : null}
          <button type="button" className="rp-btn" onClick={() => { cargarReportes(); cargarVentasMes(); }} disabled={loading || loadingMes}>
            <Icono nombre="reloj" tam={16} /> {loading || loadingMes ? "Actualizando…" : "Actualizar"}
          </button>
        </div>
      </header>

      {error ? <div className="rp-alerta">{error}</div> : null}

      {/* indicadores de todo el historial, con el cambio del ciclo actual contra el anterior */}
      <div className="rp-kpis">
        <article className="principal">
          <span>Ventas realizadas</span>
          <strong>{money(resumen?.ventas_total)}</strong>
          <Delta actual={actual?.ventas} anterior={anterior?.ventas} />
        </article>
        <article>
          <span>Ganancia</span>
          <strong className={num(resumen?.ganancia_total) < 0 ? "neg" : "pos"}>{money(resumen?.ganancia_total)}</strong>
          <Delta actual={actual?.ganancia} anterior={anterior?.ganancia} />
        </article>
        <article>
          <span>Margen comercial</span>
          <strong>{percent(resumen?.margen_total)}</strong>
          <Delta actual={actual?.margen} anterior={anterior?.margen} puntos />
        </article>
        <article>
          <span>Ticket promedio</span>
          <strong>{money(resumen?.ticket_promedio)}</strong>
          <Delta actual={actual?.ticket_promedio} anterior={anterior?.ticket_promedio} />
        </article>
        <article>
          <span>Unidades vendidas</span>
          <strong>{number(resumen?.unidades_total, 0)}</strong>
          <small className="rp-nota">{number(resumen?.productos_vendidos, 0)} productos distintos</small>
        </article>
        <article>
          <span>Documentos</span>
          <strong>{number(resumen?.documentos_total, 0)}</strong>
          <small className="rp-nota">Ventas y facturas únicas</small>
        </article>
      </div>

      <div className="rp-fila-graficas">
        <div className="rp-panel rp-span-2">
          <BarrasAgrupadas
            titulo="Ventas y ganancia por ciclo"
            subtitulo={ultimos12.length ? `Últimos ${ultimos12.length} ciclos · ${ultimos12[0].etiquetaLarga.split(" – ")[0]} a ${ultimos12.at(-1).etiquetaLarga.split(" – ")[1]}` : ""}
            datos={ultimos12} series={SERIES} formato={money} formatoEje={moneyCorto} cargando={loading}
            extraTooltip={[{ nombre: "Margen", valor: (d) => percent(d.margen) }, { nombre: "Documentos", valor: (d) => number(d.documentos, 0) }]}
          />
        </div>
        <div className="rp-columna">
          <div className="rp-panel">
            <LineaSimple titulo="Margen por ciclo" subtitulo="Ganancia sobre ventas" datos={ultimos12} k="margen" nombre="Margen" formato={percent} formatoEje={(v) => `${v}%`} color="s1" />
          </div>
          <div className="rp-panel">
            <BarrasHorizontales titulo="Ventas por tipo" subtitulo="Participación en el total vendido" datos={tipos} formato={money}
                                detalle={(d) => <>{number(d.documentos, 0)} documentos · margen <Margen valor={d.margen} /></>} />
          </div>
        </div>
      </div>

      {/* ── ventas del mes ── */}
      <article className="rp-panel rp-mes">
        <div className="rp-mes-cabeza">
          <div>
            <span className="rp-ceja">VENTAS DEL MES</span>
            <h3>{formatMonth(mes)}</h3>
            <p>{ventasMes?.rango ? `${formatDate(ventasMes.rango.inicio)} — ${formatDate(ventasMes.rango.fin)}` : "Cargando rango…"}</p>
          </div>
          <div className="rp-mes-nav">
            <button type="button" onClick={() => cambiarMes(-1)} aria-label="Mes anterior"><Icono nombre="chevron" tam={16} className="gira-izq" /></button>
            <input type="month" value={mes} onChange={(e) => e.target.value && elegirMes(e.target.value)} aria-label="Mes del reporte" />
            <button type="button" onClick={() => cambiarMes(1)} aria-label="Mes siguiente"><Icono nombre="chevron" tam={16} className="gira-der" /></button>
            <select value={periodoMes} onChange={(e) => { reiniciarDetalle(); setPeriodoMes(e.target.value); }} aria-label="Tipo de periodo">
              <option value="calendario">Mes calendario</option>
              <option value="ciclo">Ciclo 21–20</option>
            </select>
          </div>
        </div>

        <div className="rp-alcances" role="tablist" aria-label="Qué ventas contar">
          {ALCANCES.map((a) => (
            <button type="button" role="tab" aria-selected={alcanceMes === a.value} key={a.value}
                    className={alcanceMes === a.value ? "activo" : ""} onClick={() => { reiniciarDetalle(); setAlcanceMes(a.value); }}>
              <span>{a.label}</span>
              <strong>{money(comparativo?.[a.value]?.ventas_total)}</strong>
              <small>{a.help}</small>
            </button>
          ))}
        </div>

        {errorMes ? <div className="rp-alerta">{errorMes}</div> : null}

        <div className="rp-mes-kpis">
          <div><span>Ventas</span><strong>{money(resumenMes.ventas_total)}</strong></div>
          <div><span>Costo</span><strong>{money(resumenMes.costo_total)}</strong></div>
          <div><span>Ganancia</span><strong className={num(resumenMes.ganancia_total) < 0 ? "neg" : "pos"}>{money(resumenMes.ganancia_total)}</strong></div>
          <div><span>Margen</span><strong><Margen valor={resumenMes.margen_total} /></strong></div>
          <div><span>Unidades</span><strong>{number(resumenMes.unidades_total, 0)}</strong></div>
          <div><span>Documentos</span><strong>{number(resumenMes.documentos_total, 0)}</strong></div>
        </div>

        <BarrasAgrupadas
          titulo="Ventas por día"
          subtitulo="Toca un día para ver su detalle abajo"
          datos={dias} series={SERIES} formato={money} formatoEje={moneyCorto} cargando={loadingMes} alto={220}
          activo={fechaSeleccionada} onElegir={(d) => { setPaginaDetalle(1); setFechaSeleccionada(d.fecha); }}
          extraTooltip={[{ nombre: "Documentos", valor: (d) => number(d.documentos, 0) }, { nombre: "Unidades", valor: (d) => number(d.unidades, 0) }]}
        />

        <div className="rp-dia">
          <div className="rp-dia-cabeza">
            <div>
              <span className="rp-ceja">DÍA SELECCIONADO</span>
              <h4>{formatDate(fechaSeleccionada, { weekday: "long" })}</h4>
              <p><b>{money(resumenDia.ventas_total)}</b> · {number(resumenDia.documentos_total, 0)} documentos · {number(resumenDia.unidades_total, 0)} unidades · ganancia <b className={num(resumenDia.ganancia_total) < 0 ? "neg" : "pos"}>{money(resumenDia.ganancia_total)}</b></p>
            </div>
            <div className="rp-dia-filtros">
              <select value={tipoDetalle} onChange={(e) => { setTipoDetalle(e.target.value); setPaginaDetalle(1); }} aria-label="Tipo de venta">
                <option value="">Todos los tipos</option>
                <option value="VENTA_RAPIDA">Venta rápida</option>
                <option value="VENTA_FACTURADA">Venta facturada</option>
                <option value="FIANZA">Crédito pendiente</option>
              </select>
              <form onSubmit={(e) => { e.preventDefault(); setPaginaDetalle(1); setBusquedaAplicada(busqueda.trim()); }} className="rp-buscar">
                <Icono nombre="buscar" tam={16} />
                <input type="search" value={busqueda} onChange={(e) => setBusqueda(e.target.value)} placeholder="Producto, cliente, documento o lote" />
                {busquedaAplicada ? <button type="button" onClick={() => { setBusqueda(""); setBusquedaAplicada(""); setPaginaDetalle(1); }}>Limpiar</button> : null}
              </form>
            </div>
          </div>

          <div className="rp-tabla-wrap">
            <table className="rp-tabla">
              <thead>
                <tr>
                  <th>Tipo</th><th>Documento</th><th>Producto</th><th>Cliente</th><th className="num">Lote</th><th className="num">Cant.</th>
                  <th className="num">Precio unit.</th><th className="num">Total</th><th className="num">Costo</th><th className="num">Ganancia</th><th className="num">Margen</th><th>Estado</th>
                </tr>
              </thead>
              <tbody>
                {loadingDetalle ? (
                  <tr><td colSpan="12" className="rp-vacio">Cargando detalle…</td></tr>
                ) : itemsDetalle.length === 0 ? (
                  <tr><td colSpan="12" className="rp-vacio">No hay movimientos para los filtros seleccionados.</td></tr>
                ) : itemsDetalle.map((it) => (
                  <tr key={`${it.tipo_venta}-${it.id_linea}`}>
                    <td><span className={`rp-tipo ${String(it.tipo_venta).toLowerCase()}`}>{it.tipo_label}</span></td>
                    <td className="mono">{it.documento}</td>
                    <td><strong>{it.producto}</strong></td>
                    <td className="suave">{it.cliente || "Consumidor final"}</td>
                    <td className="num suave">{it.id_lote}</td>
                    <td className="num">{number(it.cantidad)}</td>
                    <td className="num">{money(it.precio_venta)}</td>
                    <td className="num fuerte">{money(it.precio_total)}</td>
                    <td className="num suave">{money(it.compra_total)}</td>
                    <td className={`num ${num(it.ganancia) < 0 ? "neg" : "pos"}`}>{money(it.ganancia)}</td>
                    <td className="num"><Margen valor={it.margen} /></td>
                    <td><span className={`rp-pago ${String(it.estado_pago).toLowerCase()}`}>{it.estado_pago}</span></td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>

          <div className="rp-paginacion">
            <span>{number(pagination.total, 0)} registros · página {pagination.page} de {pagination.total_pages}</span>
            <div>
              <button type="button" disabled={pagination.page <= 1 || loadingDetalle} onClick={() => setPaginaDetalle((p) => Math.max(p - 1, 1))}>Anterior</button>
              <button type="button" disabled={pagination.page >= pagination.total_pages || loadingDetalle} onClick={() => setPaginaDetalle((p) => p + 1)}>Siguiente</button>
            </div>
          </div>
        </div>
      </article>

      {/* ── productos ── */}
      <div className="rp-fila-productos">
        <article className="rp-panel">
          <div className="g-cabeza"><div><h3>Productos más rentables</h3><p>Por ganancia en todo el historial</p></div></div>
          {productosRentables.length === 0 ? <p className="g-vacio">Sin productos para mostrar.</p> : (
            <ol className="rp-ranking">
              {productosRentables.map((p, i) => (
                <li key={p.id_producto}>
                  <span className="rp-pos">{i + 1}</span>
                  <div className="rp-ranking-texto">
                    <div><strong>{p.producto}</strong><b className={num(p.ganancia) < 0 ? "neg" : ""}>{money(p.ganancia)}</b></div>
                    <div className="rp-pista"><span className="g-s3" style={{ width: `${Math.max(1.5, (Math.abs(num(p.ganancia)) / maxRentable) * 100)}%` }} /></div>
                    <small>{number(p.unidades, 0)} unidades · ventas {money(p.ventas)} · margen <Margen valor={p.margen} /></small>
                  </div>
                </li>
              ))}
            </ol>
          )}
        </article>

        <article className="rp-panel">
          <div className="g-cabeza"><div><h3>Mayor rotación</h3><p>Los más vendidos por unidades</p></div></div>
          <div className="rp-tabla-wrap">
            <table className="rp-tabla">
              <thead><tr><th>Producto</th><th>Unidades</th><th className="num">Ventas</th><th className="num">Ganancia</th><th className="num">Margen</th></tr></thead>
              <tbody>
                {productosVendidos.length === 0 ? <tr><td colSpan="5" className="rp-vacio">No hay productos para mostrar.</td></tr> : productosVendidos.map((p) => (
                  <tr key={p.id_producto}>
                    <td><strong>{p.producto}</strong></td>
                    <td><div className="rp-celda-barra"><span>{number(p.unidades, 0)}</span><i><b className="g-s1" style={{ width: `${(num(p.unidades) / maxUnidades) * 100}%` }} /></i></div></td>
                    <td className="num">{money(p.ventas)}</td>
                    <td className={`num ${num(p.ganancia) < 0 ? "neg" : "pos"}`}>{money(p.ganancia)}</td>
                    <td className="num"><Margen valor={p.margen} /></td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        </article>
      </div>

      {/* ── tabla por ciclo ── */}
      <article className="rp-panel">
        <div className="g-cabeza">
          <div><h3>Resultados por ciclo</h3><p>{periodos.length} ciclos comerciales (21 al 20) · el más reciente primero</p></div>
          {periodos.length > 12 ? <button type="button" className="g-link" onClick={() => setVerTodosPeriodos((v) => !v)}>{verTodosPeriodos ? "Ver los últimos 12" : `Ver los ${periodos.length}`}</button> : null}
        </div>
        <div className="rp-tabla-wrap">
          <table className="rp-tabla">
            <thead>
              <tr><th>Ciclo</th><th className="num">Ventas</th><th className="num">Costo</th><th className="num">Ganancia</th><th className="num">Margen</th><th className="num">Ticket</th><th className="num">Unidades</th><th>Peso en el total</th></tr>
            </thead>
            <tbody>
              {filasPeriodo.length === 0 ? <tr><td colSpan="8" className="rp-vacio">No hay datos disponibles.</td></tr> : filasPeriodo.map((p) => {
                const peso = totalVentasEvolucion > 0 ? (p.ventas / totalVentasEvolucion) * 100 : 0;
                const esActual = p.clave === actual?.clave;
                return (
                  <tr key={p.clave} className={esActual ? "actual" : ""}>
                    <td><strong>{p.etiquetaLarga}</strong>{esActual ? <span className="rp-chip">Actual</span> : null}</td>
                    <td className="num fuerte">{money(p.ventas)}</td>
                    <td className="num suave">{money(p.costo)}</td>
                    <td className={`num ${p.ganancia < 0 ? "neg" : "pos"}`}>{money(p.ganancia)}</td>
                    <td className="num"><Margen valor={p.margen} /></td>
                    <td className="num">{money(p.ticket_promedio)}</td>
                    <td className="num">{number(p.unidades, 0)}</td>
                    <td><div className="rp-celda-barra"><span>{peso.toFixed(1)} %</span><i><b className="g-s1" style={{ width: `${Math.min(100, peso)}%` }} /></i></div></td>
                  </tr>
                );
              })}
            </tbody>
          </table>
        </div>
      </article>
    </section>
  );
}
