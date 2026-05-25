import { Link } from "react-router-dom";

function Dashboard() {
  const money = (value) =>
    Number(value || 0).toLocaleString("es-CO", {
      style: "currency",
      currency: "COP",
      maximumFractionDigits: 0,
    });

  return (
    <section>
      <div className="page-header">
        <h2>Resumen general</h2>
        <p>
          Vista rápida del comportamiento del negocio y accesos principales del sistema.
        </p>
      </div>

      <div className="inventario-pro-kpis">
        <article>
          <span>Ventas del día</span>
          <strong>{money(0)}</strong>
        </article>

        <article>
          <span>Cartera pendiente</span>
          <strong>{money(0)}</strong>
        </article>

        <article>
          <span>Productos registrados</span>
          <strong>0</strong>
        </article>

        <article>
          <span>Alertas de stock</span>
          <strong>0</strong>
        </article>
      </div>

      <div className="dashboard-home-grid">
        <article className="panel-card">
          <h3>Accesos rápidos</h3>

          <div className="dashboard-shortcuts">
            <Link to="/app/ventas">
              <span>🧾</span>
              <strong>Registrar venta</strong>
              <small>Crear una venta diaria y descontar inventario.</small>
            </Link>

            <Link to="/app/fianzas">
              <span>💳</span>
              <strong>Venta a crédito</strong>
              <small>Registrar factura fiada a un cliente.</small>
            </Link>

            <Link to="/app/inventario">
              <span>📦</span>
              <strong>Inventario</strong>
              <small>Consultar productos, lotes y existencias.</small>
            </Link>

            <Link to="/app/clientes">
              <span>👥</span>
              <strong>Clientes</strong>
              <small>Gestionar clientes y cartera pendiente.</small>
            </Link>
          </div>
        </article>

        <article className="panel-card">
          <h3>Pendientes operativos</h3>

          <div className="summary-list">
            <div className="summary-item">
              <div>
                <strong>Revisar cartera</strong>
                <span>Validar facturas fiadas pendientes.</span>
              </div>
              <b>1</b>
            </div>

            <div className="summary-item">
              <div>
                <strong>Revisar stock bajo</strong>
                <span>Identificar productos con poca existencia.</span>
              </div>
              <b>2</b>
            </div>

            <div className="summary-item">
              <div>
                <strong>Cierre de ventas</strong>
                <span>Revisar ventas registradas durante el día.</span>
              </div>
              <b>3</b>
            </div>
          </div>
        </article>
      </div>
    </section>
  );
}

export default Dashboard;