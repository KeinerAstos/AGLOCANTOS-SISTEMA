import { NavLink, Outlet, useNavigate } from "react-router-dom";

function DashboardLayout() {
  const navigate = useNavigate();

  const usuarioGuardado = localStorage.getItem("usuario");
  const usuario = usuarioGuardado ? JSON.parse(usuarioGuardado) : null;

  const cerrarSesion = () => {
    localStorage.removeItem("token");
    localStorage.removeItem("usuario");
    navigate("/", { replace: true });
  };

  return (
    <div className="app-layout">
      <aside className="sidebar">
        <div className="brand">
          <div className="brand-icon">S</div>

          <div>
            <h2>STR</h2>
            <span>Sistema de inventario</span>
          </div>
        </div>

        <nav className="sidebar-nav">
          <div className="nav-section">
            <p className="nav-section-title">Principal</p>

            <NavLink to="/app" end>
              <span className="nav-icon">📊</span>
              <span>Dashboard</span>
            </NavLink>
          </div>

          <div className="nav-section">
            <p className="nav-section-title">Operación</p>

            <NavLink to="/app/ventas">
              <span className="nav-icon">🧾</span>
              <span>Ventas diarias</span>
            </NavLink>

            <NavLink to="/app/fianzas">
              <span className="nav-icon">💳</span>
              <span>Venta a crédito</span>
            </NavLink>

            <NavLink to="/app/clientes">
              <span className="nav-icon">👥</span>
              <span>Clientes</span>
            </NavLink>
          </div>

          <div className="nav-section">
            <p className="nav-section-title">Inventario</p>

            <NavLink to="/app/inventario">
              <span className="nav-icon">📦</span>
              <span>Inventario</span>
            </NavLink>

            <NavLink to="/app/lotes">
              <span className="nav-icon">🏷️</span>
              <span>Lotes</span>
            </NavLink>
          </div>

          <div className="nav-section">
            <p className="nav-section-title">Análisis</p>

            <NavLink to="/app/reportes">
              <span className="nav-icon">📈</span>
              <span>Reportes</span>
            </NavLink>
          </div>
        </nav>

        <div className="sidebar-footer">
          <div>
            <span>Estado</span>
            <strong>Activo</strong>
          </div>

          <small>
            Sesión: {usuario?.nombre || usuario?.email || "Administrador"}
          </small>
        </div>
      </aside>

      <main className="main-panel">
        <header className="topbar">
          <div>
            <h1>Panel administrativo</h1>
            <p>Gestión de ventas, inventario, clientes, cartera y reportes</p>
          </div>

          <div className="user-badge user-badge-action">
            <span>{usuario?.nombre || "Administrador"}</span>

            <button type="button" onClick={cerrarSesion}>
              Cerrar sesión
            </button>
          </div>
        </header>

        <section className="page-content">
          <Outlet />
        </section>
      </main>
    </div>
  );
}

export default DashboardLayout;
