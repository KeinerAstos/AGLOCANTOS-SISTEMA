import { Outlet } from "react-router-dom";

function AuthLayout() {
  return (
    <main className="auth-shell">
      <section className="auth-showcase" aria-hidden="true">
        <div className="auth-brand-mark">STR</div>

        <div className="auth-showcase-copy">
          <span>Inventario inteligente</span>
          <h1>Control operativo con vista ejecutiva.</h1>
          <p>
            Ventas, cartera, clientes y stock conectados en una experiencia
            segura para tomar decisiones con rapidez.
          </p>
        </div>

        <div className="auth-dashboard-preview">
          <div className="preview-topbar">
            <span />
            <span />
            <span />
          </div>
          <div className="preview-grid">
            <article>
              <small>Ventas hoy</small>
              <strong>$2.4M</strong>
            </article>
            <article>
              <small>Stock crítico</small>
              <strong>8</strong>
            </article>
            <article className="preview-wide">
              <small>Movimiento semanal</small>
              <div className="preview-bars">
                <i style={{ height: "42%" }} />
                <i style={{ height: "68%" }} />
                <i style={{ height: "50%" }} />
                <i style={{ height: "84%" }} />
                <i style={{ height: "62%" }} />
                <i style={{ height: "76%" }} />
              </div>
            </article>
          </div>
        </div>
      </section>

      <section className="auth-panel">
        <Outlet />
      </section>
    </main>
  );
}

export default AuthLayout;
