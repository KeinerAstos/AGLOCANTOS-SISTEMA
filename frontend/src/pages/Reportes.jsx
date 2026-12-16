import { useEffect, useMemo, useRef, useState } from "react";
import Chart from "chart.js/auto";
import { apiFetch } from "../api/client.js";

const ALCANCES = [
  { value: "vendido", label: "Total vendido", help: "Todo lo vendido, cobrado o pendiente" },
  { value: "cobrado", label: "Cobrado", help: "Dinero efectivamente recibido" },
  { value: "pendiente", label: "Crédito pendiente", help: "Cartera que sigue abierta" },
];

function mesActual() {
  const now = new Date();
  return `${now.getFullYear()}-${String(now.getMonth() + 1).padStart(2, "0")}`;
}

function Reportes() {
  const ventasChartRef = useRef(null);
  const tipoChartRef = useRef(null);
  const mesChartRef = useRef(null);

  const ventasChart = useRef(null);
  const tipoChart = useRef(null);
  const mesChart = useRef(null);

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

  const [loading, setLoading] = useState(false);
  const [loadingMes, setLoadingMes] = useState(false);
  const [loadingDetalle, setLoadingDetalle] = useState(false);
  const [error, setError] = useState("");
  const [errorMes, setErrorMes] = useState("");

  const money = (value) =>
    Number(value || 0).toLocaleString("es-CO", {
      style: "currency",
      currency: "COP",
      maximumFractionDigits: 0,
    });

  const number = (value) =>
    Number(value || 0).toLocaleString("es-CO", {
      maximumFractionDigits: 1,
    });

  const percent = (value) => `${Number(value || 0).toFixed(1)}%`;

  const compactMoney = (value) => {
    const n = Number(value || 0);
    if (Math.abs(n) >= 1000000000) return `$${(n / 1000000000).toFixed(1)}B`;
    if (Math.abs(n) >= 1000000) return `$${(n / 1000000).toFixed(1)}M`;
    if (Math.abs(n) >= 1000) return `$${(n / 1000).toFixed(0)}K`;
    return `$${n}`;
  };

  const formatDate = (value, options = {}) => {
    if (!value) return "—";
    const date = new Date(`${String(value).slice(0, 10)}T00:00:00`);
    return date.toLocaleDateString("es-CO", {
      day: "2-digit",
      month: "long",
      year: "numeric",
      ...options,
    });
  };

  const formatMonth = (value) => {
    if (!value) return "";
    const [year, month] = value.split("-").map(Number);
    return new Date(year, month - 1, 1).toLocaleDateString("es-CO", {
      month: "long",
      year: "numeric",
    });
  };

  const margenClass = (value) => {
    const margen = Number(value || 0);
    if (margen >= 25) return "excelente";
    if (margen >= 12) return "aceptable";
    if (margen >= 0) return "bajo";
    return "perdida";
  };

  const estadoMargen = (value) => {
    const margen = Number(value || 0);
    if (margen >= 25) return "Excelente";
    if (margen >= 12) return "Aceptable";
    if (margen >= 0) return "Bajo";
    return "Pérdida";
  };

  const calcularTrend = (actual, anterior, esMargen = false) => {
    const a = Number(actual || 0);
    const b = Number(anterior || 0);

    if (!b) {
      return {
        label: esMargen ? "— pts" : "— %",
        className: "neutral",
      };
    }

    const diff = ((a - b) / Math.abs(b)) * 100;

    return {
      label: esMargen
        ? `${diff >= 0 ? "+" : ""}${diff.toFixed(1)} pts`
        : `${diff >= 0 ? "↑" : "↓"} ${Math.abs(diff).toFixed(1)}%`,
      className: diff >= 0 ? "up" : "down",
    };
  };

  const leerRespuesta = async (response, fallback) => {
    let data;
    try {
      data = await response.json();
    } catch {
      data = null;
    }

    if (!response.ok) {
      throw new Error(data?.message || data?.error || fallback);
    }

    return data;
  };

  const cargarReportes = async () => {
    setLoading(true);
    setError("");

    try {
      const [
        resumenRes,
        evolucionRes,
        tipoRes,
        rentablesRes,
        vendidosRes,
      ] = await Promise.all([
        apiFetch("/reportes/resumen-avanzado?alcance=vendido"),
        apiFetch("/reportes/evolucion?alcance=vendido"),
        apiFetch("/reportes/ventas-tipo?alcance=vendido"),
        apiFetch("/reportes/productos-rentables?limit=8&alcance=vendido"),
        apiFetch("/reportes/productos-mas-vendidos?limit=12&alcance=vendido"),
      ]);

      const [
        resumenData,
        evolucionData,
        tipoData,
        rentablesData,
        vendidosData,
      ] = await Promise.all([
        leerRespuesta(resumenRes, "Error cargando resumen"),
        leerRespuesta(evolucionRes, "Error cargando evolución"),
        leerRespuesta(tipoRes, "Error cargando ventas por tipo"),
        leerRespuesta(rentablesRes, "Error cargando productos rentables"),
        leerRespuesta(vendidosRes, "Error cargando productos vendidos"),
      ]);

      setResumen(resumenData || {});
      setEvolucion(Array.isArray(evolucionData) ? evolucionData : []);
      setVentasTipo(Array.isArray(tipoData) ? tipoData : []);
      setProductosRentables(Array.isArray(rentablesData) ? rentablesData : []);
      setProductosVendidos(Array.isArray(vendidosData) ? vendidosData : []);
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
      const params = new URLSearchParams({
        mes,
        periodo: periodoMes,
        alcance: alcanceMes,
      });

      const response = await apiFetch(`/reportes/ventas-mes?${params.toString()}`);
      const data = await leerRespuesta(response, "Error cargando ventas del mes");
      setVentasMes(data);

      const diasConMovimiento = (data?.dias || []).filter(
        (item) => Number(item.ventas || 0) !== 0 || Number(item.documentos || 0) > 0
      );
      const ultimaFecha = diasConMovimiento.at(-1)?.fecha || data?.dias?.[0]?.fecha || "";

      setFechaSeleccionada((actual) => {
        const existe = data?.dias?.some((item) => item.fecha === actual);
        return existe ? actual : ultimaFecha;
      });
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
    setErrorMes("");

    try {
      const params = new URLSearchParams({
        fecha: fechaSeleccionada,
        alcance: alcanceMes,
        page: String(paginaDetalle),
        limit: "25",
      });

      if (tipoDetalle) params.set("tipo", tipoDetalle);
      if (busquedaAplicada) params.set("q", busquedaAplicada);

      const response = await apiFetch(`/reportes/ventas-dia?${params.toString()}`);
      const data = await leerRespuesta(response, "Error cargando detalle del día");
      setDetalleDia(data);
    } catch (err) {
      console.error("Error cargando detalle del día:", err);
      setErrorMes(err.message || "No se pudo cargar el detalle del día.");
      setDetalleDia(null);
    } finally {
      setLoadingDetalle(false);
    }
  };

  useEffect(() => {
    cargarReportes();
  }, []);

  useEffect(() => {
    setPaginaDetalle(1);
    setTipoDetalle("");
    setBusqueda("");
    setBusquedaAplicada("");
    cargarVentasMes();
  }, [mes, periodoMes, alcanceMes]);

  useEffect(() => {
    cargarDetalleDia();
  }, [fechaSeleccionada, alcanceMes, tipoDetalle, busquedaAplicada, paginaDetalle]);

  useEffect(() => {
    return () => {
      ventasChart.current?.destroy();
      tipoChart.current?.destroy();
      mesChart.current?.destroy();
    };
  }, []);

  const periodoActual = evolucion.length ? evolucion[evolucion.length - 1] : null;
  const periodoAnterior = evolucion.length >= 2 ? evolucion[evolucion.length - 2] : null;

  const trendVentas = calcularTrend(periodoActual?.ventas, periodoAnterior?.ventas);
  const trendGanancia = calcularTrend(periodoActual?.ganancia, periodoAnterior?.ganancia);
  const trendMargen = calcularTrend(periodoActual?.margen, periodoAnterior?.margen, true);
  const trendTicket = calcularTrend(periodoActual?.ticket_promedio, periodoAnterior?.ticket_promedio);

  const totalVentasEvolucion = useMemo(
    () => evolucion.reduce((acc, item) => acc + Number(item.ventas || 0), 0),
    [evolucion]
  );

  const evolucionGrafica = useMemo(() => evolucion.slice(-12), [evolucion]);

  useEffect(() => {
    if (!evolucionGrafica.length || !ventasChartRef.current) return;

    ventasChart.current?.destroy();

    const labels = evolucionGrafica.map((item) => item.periodo);
    const ventas = evolucionGrafica.map((item) => Number(item.ventas || 0));
    const ganancias = evolucionGrafica.map((item) => Number(item.ganancia || 0));
    const margenes = evolucionGrafica.map((item) => Number(item.margen || 0));

    ventasChart.current = new Chart(ventasChartRef.current, {
      type: "bar",
      data: {
        labels,
        datasets: [
          {
            label: "Ventas",
            data: ventas,
            backgroundColor: "rgba(240,165,0,0.72)",
            borderColor: "#f0a500",
            borderWidth: 1.5,
            borderRadius: 6,
            yAxisID: "y",
          },
          {
            label: "Ganancia",
            data: ganancias,
            backgroundColor: "rgba(62,207,142,0.68)",
            borderColor: "#3ecf8e",
            borderWidth: 1.5,
            borderRadius: 6,
            yAxisID: "y",
          },
          {
            label: "Margen %",
            data: margenes,
            type: "line",
            borderColor: "#e05252",
            backgroundColor: "rgba(224,82,82,0.08)",
            pointBackgroundColor: "#e05252",
            pointRadius: 4,
            borderWidth: 2,
            tension: 0.38,
            yAxisID: "y2",
          },
        ],
      },
      options: {
        responsive: true,
        maintainAspectRatio: false,
        interaction: { mode: "index", intersect: false },
        plugins: {
          legend: { display: false },
          tooltip: {
            backgroundColor: "#161d27",
            borderColor: "#1e2a38",
            borderWidth: 1,
            titleColor: "#e8edf3",
            bodyColor: "#8fa3bb",
            padding: 12,
            callbacks: {
              label: (ctx) =>
                ctx.dataset.yAxisID === "y2"
                  ? ` Margen: ${percent(ctx.raw)}`
                  : ` ${ctx.dataset.label}: ${money(ctx.raw)}`,
            },
          },
        },
        scales: {
          x: {
            ticks: { color: "#5a6a7e", font: { size: 10 }, maxRotation: 35 },
            grid: { color: "rgba(255,255,255,0.04)" },
            border: { color: "#1e2a38" },
          },
          y: {
            position: "left",
            ticks: { color: "#5a6a7e", callback: (v) => compactMoney(v) },
            grid: { color: "rgba(255,255,255,0.04)" },
            border: { color: "#1e2a38" },
          },
          y2: {
            position: "right",
            ticks: { color: "#e05252", callback: (v) => `${v}%` },
            grid: { display: false },
            border: { color: "#1e2a38" },
          },
        },
      },
    });
  }, [evolucionGrafica]);

  useEffect(() => {
    if (!ventasTipo.length || !tipoChartRef.current) return;

    tipoChart.current?.destroy();

    tipoChart.current = new Chart(tipoChartRef.current, {
      type: "doughnut",
      data: {
        labels: ventasTipo.map((item) => item.tipo_label),
        datasets: [
          {
            data: ventasTipo.map((item) => Number(item.ventas || 0)),
            backgroundColor: [
              "rgba(240,165,0,0.85)",
              "rgba(62,207,142,0.78)",
              "rgba(224,82,82,0.78)",
            ],
            borderColor: "#0f1419",
            borderWidth: 3,
          },
        ],
      },
      options: {
        responsive: true,
        maintainAspectRatio: false,
        cutout: "68%",
        plugins: {
          legend: {
            position: "bottom",
            labels: { color: "#8fa3bb", padding: 18 },
          },
          tooltip: {
            backgroundColor: "#161d27",
            borderColor: "#1e2a38",
            borderWidth: 1,
            titleColor: "#e8edf3",
            bodyColor: "#8fa3bb",
            callbacks: {
              label: (ctx) => ` ${ctx.label}: ${money(ctx.raw)}`,
            },
          },
        },
      },
    });
  }, [ventasTipo]);

  useEffect(() => {
    const dias = ventasMes?.dias || [];
    if (!dias.length || !mesChartRef.current) return;

    mesChart.current?.destroy();

    mesChart.current = new Chart(mesChartRef.current, {
      type: "bar",
      data: {
        labels: dias.map((item) => String(item.dia)),
        datasets: [
          {
            label: ventasMes?.filtros?.alcance_label || "Ventas",
            data: dias.map((item) => Number(item.ventas || 0)),
            backgroundColor: dias.map((item) =>
              item.fecha === fechaSeleccionada
                ? "rgba(62,207,142,0.88)"
                : "rgba(240,165,0,0.72)"
            ),
            borderColor: dias.map((item) =>
              item.fecha === fechaSeleccionada ? "#3ecf8e" : "#f0a500"
            ),
            borderWidth: 1.5,
            borderRadius: 6,
            minBarLength: 2,
          },
        ],
      },
      options: {
        responsive: true,
        maintainAspectRatio: false,
        onClick: (_event, elements) => {
          const index = elements?.[0]?.index;
          if (index === undefined) return;
          setPaginaDetalle(1);
          setFechaSeleccionada(dias[index].fecha);
        },
        plugins: {
          legend: { display: false },
          tooltip: {
            backgroundColor: "#161d27",
            borderColor: "#1e2a38",
            borderWidth: 1,
            titleColor: "#e8edf3",
            bodyColor: "#8fa3bb",
            padding: 12,
            callbacks: {
              title: (items) => {
                const item = dias[items?.[0]?.dataIndex];
                return formatDate(item?.fecha, { year: undefined });
              },
              label: (ctx) => {
                const item = dias[ctx.dataIndex];
                return [
                  ` Ventas: ${money(item.ventas)}`,
                  ` Ganancia: ${money(item.ganancia)}`,
                  ` Documentos: ${number(item.documentos)}`,
                  ` Unidades: ${number(item.unidades)}`,
                ];
              },
            },
          },
        },
        scales: {
          x: {
            title: { display: true, text: "Día del periodo", color: "#5a6a7e" },
            ticks: { color: "#8fa3bb", autoSkip: false, maxRotation: 0 },
            grid: { display: false },
            border: { color: "#1e2a38" },
          },
          y: {
            beginAtZero: true,
            ticks: { color: "#5a6a7e", callback: (v) => compactMoney(v) },
            grid: { color: "rgba(255,255,255,0.04)" },
            border: { color: "#1e2a38" },
          },
        },
      },
    });
  }, [ventasMes, fechaSeleccionada, loadingMes]);

  const cambiarMes = (delta) => {
    const [year, month] = mes.split("-").map(Number);
    const date = new Date(year, month - 1 + delta, 1);
    setMes(`${date.getFullYear()}-${String(date.getMonth() + 1).padStart(2, "0")}`);
  };

  const seleccionarAlcance = (alcance) => {
    setAlcanceMes(alcance);
    setPaginaDetalle(1);
  };

  const aplicarBusqueda = (event) => {
    event.preventDefault();
    setPaginaDetalle(1);
    setBusquedaAplicada(busqueda.trim());
  };

  const limpiarBusqueda = () => {
    setBusqueda("");
    setBusquedaAplicada("");
    setPaginaDetalle(1);
  };

  const resumenMes = ventasMes?.resumen || {};
  const comparativo = ventasMes?.comparativo || {};
  const resumenDia = detalleDia?.resumen || {};
  const itemsDetalle = detalleDia?.items || [];
  const pagination = detalleDia?.pagination || {
    page: 1,
    total: 0,
    total_pages: 1,
  };

  return (
    <section className="reportes-page">
      <div className="reportes-head">
        <div>
          <h2>Reportes analíticos</h2>
          <p>
            Análisis comercial de ventas, recaudo, cartera, costos, utilidad y
            productos con trazabilidad hasta el detalle diario.
          </p>
        </div>

        <button
          type="button"
          className="reportes-btn-primary"
          onClick={() => {
            cargarReportes();
            cargarVentasMes();
          }}
          disabled={loading || loadingMes}
        >
          {loading || loadingMes ? "Actualizando..." : "Actualizar reportes"}
        </button>
      </div>

      {error && <div className="alert">{error}</div>}

      <div className="reportes-kpis">
        <article>
          <span>Ventas realizadas</span>
          <strong>{money(resumen?.ventas_total)}</strong>
          <small className={`trend ${trendVentas.className}`}>{trendVentas.label}</small>
        </article>

        <article>
          <span>Ganancia proyectada</span>
          <strong>{money(resumen?.ganancia_total)}</strong>
          <small className={`trend ${trendGanancia.className}`}>{trendGanancia.label}</small>
        </article>

        <article>
          <span>Margen comercial</span>
          <strong>{percent(resumen?.margen_total)}</strong>
          <small className={`trend ${trendMargen.className}`}>{trendMargen.label}</small>
        </article>

        <article>
          <span>Ticket promedio</span>
          <strong>{money(resumen?.ticket_promedio)}</strong>
          <small className={`trend ${trendTicket.className}`}>{trendTicket.label}</small>
        </article>

        <article>
          <span>Unidades vendidas</span>
          <strong>{number(resumen?.unidades_total)}</strong>
          <small>Rotación total</small>
        </article>

        <article>
          <span>Documentos</span>
          <strong>{number(resumen?.documentos_total)}</strong>
          <small>Ventas y facturas únicas</small>
        </article>
      </div>

      <div className="reportes-grid-main">
        <article className="reportes-panel reportes-chart-large">
          <div className="reportes-panel-head">
            <div>
              <h3>Ventas vs ganancia por periodo</h3>
              <p>Últimos 12 ciclos comerciales, con margen porcentual.</p>
            </div>
          </div>

          <div className="reportes-legend">
            <span><i className="dot accent"></i>Ventas</span>
            <span><i className="dot green"></i>Ganancia</span>
            <span><i className="dot red"></i>Margen %</span>
          </div>

          <div className="reportes-chart-wrap">
            <canvas ref={ventasChartRef}></canvas>
          </div>
        </article>

        <article className="reportes-panel">
          <div className="reportes-panel-head">
            <div>
              <h3>Ventas por tipo</h3>
              <p>Participación de ventas rápidas, facturadas y crédito vigente.</p>
            </div>
          </div>

          <div className="reportes-chart-wrap small">
            <canvas ref={tipoChartRef}></canvas>
          </div>
        </article>
      </div>

      <article className="reportes-panel reportes-month-panel">
        <div className="reportes-panel-head reportes-month-head">
          <div>
            <h3>Ventas del mes</h3>
            <p>
              Consulta por día y abre el detalle de productos, facturas, clientes,
              costos, utilidad y estado de pago.
            </p>
          </div>

          <div className="reportes-month-nav">
            <button type="button" onClick={() => cambiarMes(-1)} aria-label="Mes anterior">‹</button>
            <input
              type="month"
              value={mes}
              onChange={(event) => setMes(event.target.value)}
              aria-label="Mes del reporte"
            />
            <button type="button" onClick={() => cambiarMes(1)} aria-label="Mes siguiente">›</button>
            <select
              value={periodoMes}
              onChange={(event) => setPeriodoMes(event.target.value)}
              aria-label="Tipo de periodo"
            >
              <option value="calendario">Mes calendario</option>
              <option value="ciclo">Ciclo 21–20</option>
            </select>
          </div>
        </div>

        <div className="reportes-month-body">
          <div className="reportes-scope-tabs">
            {ALCANCES.map((item) => (
              <button
                type="button"
                key={item.value}
                className={alcanceMes === item.value ? "active" : ""}
                onClick={() => seleccionarAlcance(item.value)}
              >
                <span>{item.label}</span>
                <strong>{money(comparativo?.[item.value]?.ventas_total)}</strong>
                <small>{item.help}</small>
              </button>
            ))}
          </div>

          {errorMes && <div className="alert">{errorMes}</div>}

          <div className="reportes-month-title-row">
            <div>
              <span className="reportes-eyebrow">Periodo seleccionado</span>
              <h4>{formatMonth(mes)}</h4>
              <p>
                {ventasMes?.rango
                  ? `${formatDate(ventasMes.rango.inicio)} — ${formatDate(ventasMes.rango.fin)}`
                  : "Cargando rango..."}
              </p>
            </div>
            <span className="reportes-scope-badge">
              {ventasMes?.filtros?.alcance_label || "Total vendido"}
            </span>
          </div>

          <div className="reportes-month-kpis">
            <article>
              <span>Ventas</span>
              <strong>{money(resumenMes.ventas_total)}</strong>
            </article>
            <article>
              <span>Costo</span>
              <strong>{money(resumenMes.costo_total)}</strong>
            </article>
            <article>
              <span>Ganancia</span>
              <strong className={Number(resumenMes.ganancia_total) >= 0 ? "pos" : "neg"}>
                {money(resumenMes.ganancia_total)}
              </strong>
            </article>
            <article>
              <span>Margen</span>
              <strong>{percent(resumenMes.margen_total)}</strong>
            </article>
            <article>
              <span>Unidades</span>
              <strong>{number(resumenMes.unidades_total)}</strong>
            </article>
            <article>
              <span>Documentos</span>
              <strong>{number(resumenMes.documentos_total)}</strong>
            </article>
          </div>

          <div className="reportes-daily-chart">
            {loadingMes ? (
              <div className="reportes-loading">Cargando ventas del periodo...</div>
            ) : (
              <canvas ref={mesChartRef}></canvas>
            )}
          </div>

          <div className="reportes-day-detail">
            <div className="reportes-day-detail-head">
              <div>
                <span className="reportes-eyebrow">Día seleccionado</span>
                <h4>{formatDate(fechaSeleccionada)}</h4>
                <p>
                  {money(resumenDia.ventas_total)} · {number(resumenDia.documentos_total)} documentos · {number(resumenDia.unidades_total)} unidades
                </p>
              </div>

              <div className="reportes-day-filters">
                <select
                  value={tipoDetalle}
                  onChange={(event) => {
                    setTipoDetalle(event.target.value);
                    setPaginaDetalle(1);
                  }}
                >
                  <option value="">Todos los tipos</option>
                  <option value="VENTA_RAPIDA">Venta rápida</option>
                  <option value="VENTA_FACTURADA">Venta facturada</option>
                  <option value="FIANZA">Crédito pendiente</option>
                </select>

                <form onSubmit={aplicarBusqueda} className="reportes-day-search">
                  <input
                    type="search"
                    value={busqueda}
                    onChange={(event) => setBusqueda(event.target.value)}
                    placeholder="Producto, cliente, documento o lote"
                  />
                  <button type="submit">Buscar</button>
                  {busquedaAplicada && (
                    <button type="button" className="secondary" onClick={limpiarBusqueda}>
                      Limpiar
                    </button>
                  )}
                </form>
              </div>
            </div>

            <div className="reportes-table-wrap">
              <table className="reportes-table reportes-day-table">
                <thead>
                  <tr>
                    <th>Tipo</th>
                    <th>Documento</th>
                    <th>Producto</th>
                    <th>Cliente</th>
                    <th>Lote</th>
                    <th>Cantidad</th>
                    <th>Precio unit.</th>
                    <th>Total</th>
                    <th>Costo</th>
                    <th>Ganancia</th>
                    <th>Margen</th>
                    <th>Estado</th>
                  </tr>
                </thead>
                <tbody>
                  {loadingDetalle ? (
                    <tr><td colSpan="12">Cargando detalle...</td></tr>
                  ) : itemsDetalle.length === 0 ? (
                    <tr><td colSpan="12">No hay movimientos para los filtros seleccionados.</td></tr>
                  ) : (
                    itemsDetalle.map((item) => (
                      <tr key={`${item.tipo_venta}-${item.id_linea}`}>
                        <td><span className={`tipo-venta-badge ${String(item.tipo_venta).toLowerCase()}`}>{item.tipo_label}</span></td>
                        <td><strong>{item.documento}</strong></td>
                        <td><strong>{item.producto}</strong></td>
                        <td>{item.cliente || "Consumidor final"}</td>
                        <td>{item.id_lote}</td>
                        <td>{number(item.cantidad)}</td>
                        <td>{money(item.precio_venta)}</td>
                        <td>{money(item.precio_total)}</td>
                        <td>{money(item.compra_total)}</td>
                        <td className={Number(item.ganancia) >= 0 ? "pos" : "neg"}>{money(item.ganancia)}</td>
                        <td><span className={`margen-badge ${margenClass(item.margen)}`}>{percent(item.margen)}</span></td>
                        <td><span className={`pago-badge ${String(item.estado_pago).toLowerCase()}`}>{item.estado_pago}</span></td>
                      </tr>
                    ))
                  )}
                </tbody>
              </table>
            </div>

            <div className="reportes-pagination">
              <span>
                {number(pagination.total)} registros · página {pagination.page} de {pagination.total_pages}
              </span>
              <div>
                <button
                  type="button"
                  disabled={pagination.page <= 1 || loadingDetalle}
                  onClick={() => setPaginaDetalle((actual) => Math.max(actual - 1, 1))}
                >
                  Anterior
                </button>
                <button
                  type="button"
                  disabled={pagination.page >= pagination.total_pages || loadingDetalle}
                  onClick={() => setPaginaDetalle((actual) => actual + 1)}
                >
                  Siguiente
                </button>
              </div>
            </div>
          </div>
        </div>
      </article>

      <article className="reportes-panel reportes-products-panel">
        <div className="reportes-panel-head">
          <div>
            <h3>Productos más rentables</h3>
            <p>Ordenados por ganancia generada en todo el historial comercial.</p>
          </div>
        </div>

        <div className="reportes-list reportes-list-grid">
          {productosRentables.length === 0 ? (
            <p className="reportes-empty">Sin productos para mostrar.</p>
          ) : (
            productosRentables.map((item, index) => (
              <div className="reportes-product-item" key={item.id_producto}>
                <div>
                  <strong>{index + 1}. {item.producto}</strong>
                  <span>{number(item.unidades)} unidades · margen {percent(item.margen)}</span>
                </div>
                <b>{money(item.ganancia)}</b>
              </div>
            ))
          )}
        </div>
      </article>

      <article className="reportes-panel reportes-period-table">
        <div className="reportes-panel-head">
          <div>
            <h3>Tabla analítica por periodo</h3>
            <p>{evolucion.length} periodos válidos analizados bajo el corte comercial 21–20.</p>
          </div>
        </div>

        <div className="reportes-table-wrap">
          <table className="reportes-table">
            <thead>
              <tr>
                <th>Periodo</th>
                <th>Ventas</th>
                <th>Costo</th>
                <th>Ganancia</th>
                <th>Margen</th>
                <th>Ticket</th>
                <th>Unidades</th>
                <th>Peso</th>
                <th>Estado</th>
              </tr>
            </thead>
            <tbody>
              {evolucion.length === 0 ? (
                <tr><td colSpan="9">No hay datos disponibles.</td></tr>
              ) : (
                evolucion.map((item, index) => {
                  const peso = totalVentasEvolucion > 0
                    ? (Number(item.ventas || 0) / totalVentasEvolucion) * 100
                    : 0;
                  const claseMargen = margenClass(item.margen);
                  const esActual = index === evolucion.length - 1;

                  return (
                    <tr key={item.mes_base} className={esActual ? "actual" : ""}>
                      <td>
                        <strong>{item.periodo}</strong>
                        {esActual && <span className="actual-badge">Actual</span>}
                      </td>
                      <td>{money(item.ventas)}</td>
                      <td>{money(item.costo)}</td>
                      <td className={Number(item.ganancia) >= 0 ? "pos" : "neg"}>{money(item.ganancia)}</td>
                      <td><span className={`margen-badge ${claseMargen}`}>{percent(item.margen)}</span></td>
                      <td>{money(item.ticket_promedio)}</td>
                      <td>{number(item.unidades)}</td>
                      <td>
                        <div className="reportes-progress">
                          <span>{peso.toFixed(1)}%</span>
                          <div><i style={{ width: `${Math.min(peso, 100)}%` }}></i></div>
                        </div>
                      </td>
                      <td><span className={`estado-badge ${claseMargen}`}>{estadoMargen(item.margen)}</span></td>
                    </tr>
                  );
                })
              )}
            </tbody>
          </table>
        </div>
      </article>

      <article className="reportes-panel reportes-top-sold">
        <div className="reportes-panel-head">
          <div>
            <h3>Productos con mayor rotación</h3>
            <p>Productos más vendidos por cantidad de unidades.</p>
          </div>
        </div>

        <div className="reportes-table-wrap">
          <table className="reportes-table">
            <thead>
              <tr>
                <th>Producto</th>
                <th>Unidades</th>
                <th>Ventas</th>
                <th>Ganancia</th>
                <th>Margen</th>
              </tr>
            </thead>
            <tbody>
              {productosVendidos.length === 0 ? (
                <tr><td colSpan="5">No hay productos para mostrar.</td></tr>
              ) : (
                productosVendidos.map((item) => (
                  <tr key={item.id_producto}>
                    <td><strong>{item.producto}</strong></td>
                    <td>{number(item.unidades)}</td>
                    <td>{money(item.ventas)}</td>
                    <td className={Number(item.ganancia) >= 0 ? "pos" : "neg"}>{money(item.ganancia)}</td>
                    <td><span className={`margen-badge ${margenClass(item.margen)}`}>{percent(item.margen)}</span></td>
                  </tr>
                ))
              )}
            </tbody>
          </table>
        </div>
      </article>
    </section>
  );
}

export default Reportes;