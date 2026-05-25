import { useEffect, useMemo, useRef, useState } from "react";
import Chart from "chart.js/auto";
import { apiFetch } from "../api/client.js";

function Reportes() {
  const ventasChartRef = useRef(null);
  const margenChartRef = useRef(null);
  const tipoChartRef = useRef(null);

  const ventasChart = useRef(null);
  const margenChart = useRef(null);
  const tipoChart = useRef(null);

  const [resumen, setResumen] = useState(null);
  const [evolucion, setEvolucion] = useState([]);
  const [ventasTipo, setVentasTipo] = useState([]);
  const [productosRentables, setProductosRentables] = useState([]);
  const [productosVendidos, setProductosVendidos] = useState([]);

  const [loading, setLoading] = useState(false);
  const [error, setError] = useState("");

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

    if (n >= 1000000) return `$${(n / 1000000).toFixed(1)}M`;
    if (n >= 1000) return `$${(n / 1000).toFixed(0)}K`;

    return `$${n}`;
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
        apiFetch(`/reportes/resumen-avanzado`),
        apiFetch(`/reportes/ventas-tipo`),
        apiFetch(`/reportes/productos-rentables?limit=8`),
        apiFetch(`/reportes/productos-mas-vendidos?limit=8`),
        apiFetch(`/reportes/evolucion`)
      ]);

      const [
        resumenData,
        evolucionData,
        tipoData,
        rentablesData,
        vendidosData,
      ] = await Promise.all([
        resumenRes.json(),
        evolucionRes.json(),
        tipoRes.json(),
        rentablesRes.json(),
        vendidosRes.json(),
      ]);

      if (!resumenRes.ok) throw new Error(resumenData.message || "Error cargando resumen");
      if (!evolucionRes.ok) throw new Error(evolucionData.message || "Error cargando evolución");
      if (!tipoRes.ok) throw new Error(tipoData.message || "Error cargando ventas por tipo");
      if (!rentablesRes.ok) throw new Error(rentablesData.message || "Error cargando productos rentables");
      if (!vendidosRes.ok) throw new Error(vendidosData.message || "Error cargando productos vendidos");

      setResumen(resumenData);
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

  useEffect(() => {
    cargarReportes();
  }, []);

  const periodoActual = evolucion.length ? evolucion[evolucion.length - 1] : null;
  const periodoAnterior = evolucion.length >= 2 ? evolucion[evolucion.length - 2] : null;

  const trendVentas = calcularTrend(periodoActual?.ventas, periodoAnterior?.ventas);
  const trendGanancia = calcularTrend(periodoActual?.ganancia, periodoAnterior?.ganancia);
  const trendMargen = calcularTrend(periodoActual?.margen, periodoAnterior?.margen, true);
  const trendTicket = calcularTrend(periodoActual?.ticket_promedio, periodoAnterior?.ticket_promedio);

  const totalVentasEvolucion = useMemo(() => {
    return evolucion.reduce((acc, item) => acc + Number(item.ventas || 0), 0);
  }, [evolucion]);

  useEffect(() => {
    if (!evolucion.length) return;

    const labels = evolucion.map((item) => item.periodo);
    const ventas = evolucion.map((item) => Number(item.ventas || 0));
    const ganancias = evolucion.map((item) => Number(item.ganancia || 0));
    const margenes = evolucion.map((item) => Number(item.margen || 0).toFixed(1));

    if (ventasChart.current) ventasChart.current.destroy();
    if (margenChart.current) margenChart.current.destroy();

    if (ventasChartRef.current) {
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
          interaction: {
            mode: "index",
            intersect: false,
          },
          plugins: {
            legend: {
              display: false,
            },
            tooltip: {
              backgroundColor: "#161d27",
              borderColor: "#1e2a38",
              borderWidth: 1,
              titleColor: "#e8edf3",
              bodyColor: "#8fa3bb",
              padding: 12,
              callbacks: {
                label: (ctx) => {
                  if (ctx.dataset.yAxisID === "y2") {
                    return ` Margen: ${ctx.raw}%`;
                  }

                  return ` ${ctx.dataset.label}: ${money(ctx.raw)}`;
                },
              },
            },
          },
          scales: {
            x: {
              ticks: {
                color: "#5a6a7e",
                font: { size: 11 },
                maxRotation: 40,
              },
              grid: {
                color: "rgba(255,255,255,0.04)",
              },
              border: {
                color: "#1e2a38",
              },
            },
            y: {
              position: "left",
              ticks: {
                color: "#5a6a7e",
                callback: (v) => compactMoney(v),
              },
              grid: {
                color: "rgba(255,255,255,0.04)",
              },
              border: {
                color: "#1e2a38",
              },
            },
            y2: {
              position: "right",
              ticks: {
                color: "#e05252",
                callback: (v) => `${v}%`,
              },
              grid: {
                display: false,
              },
              border: {
                color: "#1e2a38",
              },
            },
          },
        },
      });
    }

    if (margenChartRef.current) {
      margenChart.current = new Chart(margenChartRef.current, {
        type: "line",
        data: {
          labels,
          datasets: [
            {
              label: "Margen %",
              data: margenes,
              borderColor: "#f0a500",
              backgroundColor: (ctx) => {
                const canvas = ctx.chart.ctx;
                const grad = canvas.createLinearGradient(0, 0, 0, 260);
                grad.addColorStop(0, "rgba(240,165,0,0.28)");
                grad.addColorStop(1, "rgba(240,165,0,0)");
                return grad;
              },
              borderWidth: 2.5,
              pointBackgroundColor: "#f0a500",
              pointRadius: 5,
              fill: true,
              tension: 0.42,
            },
          ],
        },
        options: {
          responsive: true,
          maintainAspectRatio: false,
          plugins: {
            legend: {
              display: false,
            },
            tooltip: {
              backgroundColor: "#161d27",
              borderColor: "#1e2a38",
              borderWidth: 1,
              titleColor: "#e8edf3",
              bodyColor: "#f0a500",
              callbacks: {
                label: (ctx) => ` Margen: ${ctx.raw}%`,
              },
            },
          },
          scales: {
            x: {
              ticks: {
                color: "#5a6a7e",
                font: { size: 11 },
                maxRotation: 40,
              },
              grid: {
                color: "rgba(255,255,255,0.04)",
              },
            },
            y: {
              ticks: {
                color: "#5a6a7e",
                callback: (v) => `${v}%`,
              },
              grid: {
                color: "rgba(255,255,255,0.04)",
              },
            },
          },
        },
      });
    }
  }, [evolucion]);

  useEffect(() => {
    if (!ventasTipo.length) return;

    if (tipoChart.current) tipoChart.current.destroy();

    if (tipoChartRef.current) {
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
              labels: {
                color: "#8fa3bb",
                padding: 18,
              },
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
    }
  }, [ventasTipo]);

  return (
    <section className="reportes-page">
      <div className="reportes-head">
        <div>
          <h2>Reportes analíticos</h2>
          <p>
            Análisis de ventas, costos, utilidad, margen, tipos de venta y productos
            más relevantes del negocio.
          </p>
        </div>

        <button
          type="button"
          className="reportes-btn-primary"
          onClick={cargarReportes}
          disabled={loading}
        >
          {loading ? "Actualizando..." : "Actualizar reportes"}
        </button>
      </div>

      {error && <div className="alert">{error}</div>}

      <div className="reportes-kpis">
        <article>
          <span>Ventas totales</span>
          <strong>{money(resumen?.ventas_total)}</strong>
          <small className={`trend ${trendVentas.className}`}>{trendVentas.label}</small>
        </article>

        <article>
          <span>Ganancia libre</span>
          <strong>{money(resumen?.ganancia_total)}</strong>
          <small className={`trend ${trendGanancia.className}`}>
            {trendGanancia.label}
          </small>
        </article>

        <article>
          <span>Margen general</span>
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
          <small>Ventas, facturas y fianzas</small>
        </article>
      </div>

      <div className="reportes-grid-main">
        <article className="reportes-panel reportes-chart-large">
          <div className="reportes-panel-head">
            <div>
              <h3>Ventas vs ganancia por periodo</h3>
              <p>Comparación entre ingresos, utilidad y margen porcentual.</p>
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
              <p>Participación de cada forma de venta.</p>
            </div>
          </div>

          <div className="reportes-chart-wrap small">
            <canvas ref={tipoChartRef}></canvas>
          </div>
        </article>
      </div>

      <div className="reportes-grid-secondary">
        <article className="reportes-panel">
          <div className="reportes-panel-head">
            <div>
              <h3>Evolución del margen</h3>
              <p>Rentabilidad porcentual por periodo.</p>
            </div>
          </div>

          <div className="reportes-chart-wrap small">
            <canvas ref={margenChartRef}></canvas>
          </div>
        </article>

        <article className="reportes-panel">
          <div className="reportes-panel-head">
            <div>
              <h3>Productos más rentables</h3>
              <p>Ordenados por ganancia generada.</p>
            </div>
          </div>

          <div className="reportes-list">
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
      </div>

      <article className="reportes-panel">
        <div className="reportes-panel-head">
          <div>
            <h3>Tabla analítica por periodo</h3>
            <p>
              {evolucion.length} periodos analizados bajo el corte comercial 21–20.
            </p>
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
                <tr>
                  <td colSpan="9">No hay datos disponibles.</td>
                </tr>
              ) : (
                evolucion.map((item, index) => {
                  const peso =
                    totalVentasEvolucion > 0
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
                      <td className={Number(item.ganancia) >= 0 ? "pos" : "neg"}>
                        {money(item.ganancia)}
                      </td>
                      <td>
                        <span className={`margen-badge ${claseMargen}`}>
                          {percent(item.margen)}
                        </span>
                      </td>
                      <td>{money(item.ticket_promedio)}</td>
                      <td>{number(item.unidades)}</td>
                      <td>
                        <div className="reportes-progress">
                          <span>{peso.toFixed(1)}%</span>
                          <div>
                            <i style={{ width: `${Math.min(peso, 100)}%` }}></i>
                          </div>
                        </div>
                      </td>
                      <td>
                        <span className={`estado-badge ${claseMargen}`}>
                          {estadoMargen(item.margen)}
                        </span>
                      </td>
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
                <tr>
                  <td colSpan="5">No hay productos para mostrar.</td>
                </tr>
              ) : (
                productosVendidos.map((item) => (
                  <tr key={item.id_producto}>
                    <td><strong>{item.producto}</strong></td>
                    <td>{number(item.unidades)}</td>
                    <td>{money(item.ventas)}</td>
                    <td className={Number(item.ganancia) >= 0 ? "pos" : "neg"}>
                      {money(item.ganancia)}
                    </td>
                    <td>
                      <span className={`margen-badge ${margenClass(item.margen)}`}>
                        {percent(item.margen)}
                      </span>
                    </td>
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