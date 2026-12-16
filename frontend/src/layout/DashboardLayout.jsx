import { useEffect, useState } from "react";
import { NavLink, Outlet, useLocation, useNavigate } from "react-router-dom";
import BodegaOperativaSelector from "../components/BodegaOperativaSelector.jsx";
import Logo from "../components/Logo.jsx";
import ThemeToggle from "../components/ThemeToggle.jsx";
import AtajosTeclado from "../components/AtajosTeclado.jsx";

function DashboardLayout() {
  const navigate = useNavigate();
  const location = useLocation();
  const [menuAbierto, setMenuAbierto] = useState(false);

  // en pantallas pequeñas el menú es un cajón: se cierra al navegar o con Esc
  useEffect(() => { setMenuAbierto(false); }, [location.pathname]);
  useEffect(() => {
    if (!menuAbierto) return undefined;
    const alTeclear = (e) => { if (e.key === "Escape") setMenuAbierto(false); };
    window.addEventListener("keydown", alTeclear);
    return () => window.removeEventListener("keydown", alTeclear);
  }, [menuAbierto]);

  const usuarioGuardado = localStorage.getItem("usuario");
  const usuario = usuarioGuardado ? JSON.parse(usuarioGuardado) : null;

  const cerrarSesion = () => {
    localStorage.removeItem("token");
    localStorage.removeItem("usuario");
    localStorage.removeItem("bodega_operativa");
    navigate("/login", { replace: true });
  };

  return (
    <div className={`app-layout${menuAbierto ? " nav-open" : ""}`}>
      <div className="nav-backdrop" onClick={() => setMenuAbierto(false)} aria-hidden="true" />
      <aside className="sidebar" id="menu-lateral" aria-label="Menú principal">
        <div className="brand">
          <Logo subtitulo="Aglocantos · STR" />
        </div>

        <nav className="sidebar-nav">
          <details
            className="nav-section nav-accordion"
            open={window.location.pathname === "/app" ||
              window.location.pathname === "/app/" ||
              window.location.pathname.startsWith("/app/dashboard")}
            onToggle={(event) => {
              if (!event.currentTarget.open) return;

              document
                .querySelectorAll("details.nav-accordion")
                .forEach((item) => {
                  if (item !== event.currentTarget) {
                    item.removeAttribute("open");
                  }
                });
            }}
          >
            <summary className="nav-accordion-summary">
              <span className="nav-accordion-title">
                <span className="nav-accordion-icon">⌂</span>
                <span>Principal</span>
              </span>

              <span className="nav-accordion-meta">
                <span className="nav-accordion-count">1</span>
                <span className="nav-accordion-chevron">›</span>
              </span>
            </summary>

            <div className="nav-accordion-items">
              <NavLink to="/app" end>
              <span className="nav-icon">📊</span>
              <span>Dashboard</span>
            </NavLink>
            </div>
          </details>

          <details
            className="nav-section nav-accordion"
            open={window.location.pathname.startsWith("/app/ventas") ||
              window.location.pathname.startsWith("/app/fianzas") ||
              window.location.pathname.startsWith("/app/facturas-canceladas") ||
              window.location.pathname.startsWith("/app/clientes")}
            onToggle={(event) => {
              if (!event.currentTarget.open) return;

              document
                .querySelectorAll("details.nav-accordion")
                .forEach((item) => {
                  if (item !== event.currentTarget) {
                    item.removeAttribute("open");
                  }
                });
            }}
          >
            <summary className="nav-accordion-summary">
              <span className="nav-accordion-title">
                <span className="nav-accordion-icon">▤</span>
                <span>Operación</span>
              </span>

              <span className="nav-accordion-meta">
                <span className="nav-accordion-count">4</span>
                <span className="nav-accordion-chevron">›</span>
              </span>
            </summary>

            <div className="nav-accordion-items">
              <NavLink to="/app/ventas">
              <span className="nav-icon">🧾</span>
              <span>Ventas diarias</span>
            </NavLink>

            <NavLink to="/app/fianzas">
              <span className="nav-icon">💳</span>
              <span>Venta a crédito</span>
            </NavLink>

            <NavLink to="/app/facturas-canceladas">
              <span className="nav-icon">&#9989;</span>
              <span>Facturas canceladas</span>
            </NavLink>

            <NavLink to="/app/clientes">
              <span className="nav-icon">👥</span>
              <span>Clientes</span>
            </NavLink>
            </div>
          </details>

          <details
            className="nav-section nav-accordion"
            open={window.location.pathname.startsWith("/app/inventario") ||
              window.location.pathname.startsWith("/app/lotes") ||
              window.location.pathname.startsWith("/app/bodegas") ||
              window.location.pathname.startsWith("/app/traslados") ||
              window.location.pathname.startsWith("/app/inversiones")}
            onToggle={(event) => {
              if (!event.currentTarget.open) return;

              document
                .querySelectorAll("details.nav-accordion")
                .forEach((item) => {
                  if (item !== event.currentTarget) {
                    item.removeAttribute("open");
                  }
                });
            }}
          >
            <summary className="nav-accordion-summary">
              <span className="nav-accordion-title">
                <span className="nav-accordion-icon">▦</span>
                <span>Inventario</span>
              </span>

              <span className="nav-accordion-meta">
                <span className="nav-accordion-count">4</span>
                <span className="nav-accordion-chevron">›</span>
              </span>
            </summary>

            <div className="nav-accordion-items">
              <NavLink to="/app/inventario">
              <span className="nav-icon">📦</span>
              <span>Inventario</span>
            </NavLink>

            <NavLink to="/app/bodegas">
              <span className="nav-icon">🏬</span>
              <span>Bodegas</span>
            </NavLink>

            <NavLink to="/app/traslados">
              <span className="nav-icon">🚚</span>
              <span>Traslados</span>
            </NavLink>

            <NavLink to="/app/inversiones">
              <span className="nav-icon">$</span>
              <span>Inversiones</span>
            </NavLink>
            </div>
          </details>

          <details
            className="nav-section nav-accordion"
            open={window.location.pathname.startsWith("/app/produccion")}
            onToggle={(event) => {
              if (!event.currentTarget.open) return;

              document
                .querySelectorAll("details.nav-accordion")
                .forEach((item) => {
                  if (item !== event.currentTarget) {
                    item.removeAttribute("open");
                  }
                });
            }}
          >
            <summary className="nav-accordion-summary">
              <span className="nav-accordion-title">
                <span className="nav-accordion-icon">▧</span>
                <span>Producción</span>
              </span>

              <span className="nav-accordion-meta">
                <span className="nav-accordion-count">1</span>
                <span className="nav-accordion-chevron">›</span>
              </span>
            </summary>

            <div className="nav-accordion-items">
              <NavLink to="/app/produccion/despieces">
                <span className="nav-icon">✂</span>
                <span>Optimizador de corte</span>
              </NavLink>
            </div>
          </details>

          <details
            className="nav-section nav-accordion"
            open={window.location.pathname.startsWith("/app/catalogo-admin")}
            onToggle={(event) => {
              if (!event.currentTarget.open) return;

              document
                .querySelectorAll("details.nav-accordion")
                .forEach((item) => {
                  if (item !== event.currentTarget) {
                    item.removeAttribute("open");
                  }
                });
            }}
          >
            <summary className="nav-accordion-summary">
              <span className="nav-accordion-title">
                <span className="nav-accordion-icon">◇</span>
                <span>Catálogo público</span>
              </span>

              <span className="nav-accordion-meta">
                <span className="nav-accordion-count">2</span>
                <span className="nav-accordion-chevron">›</span>
              </span>
            </summary>

            <div className="nav-accordion-items">
              <NavLink to="/app/catalogo-admin">
              <span className="nav-icon">🛋️</span>
              <span>Catálogo de muebles</span>
            </NavLink>

            <a href="/catalogo" target="_blank" rel="noreferrer">
              <span className="nav-icon">↗</span>
              <span>Ver tienda pública</span>
            </a>
            </div>
          </details>

          <details
            className="nav-section nav-accordion"
            open={window.location.pathname.startsWith("/app/reportes") ||
              window.location.pathname.startsWith("/app/historial-ventas")}
            onToggle={(event) => {
              if (!event.currentTarget.open) return;

              document
                .querySelectorAll("details.nav-accordion")
                .forEach((item) => {
                  if (item !== event.currentTarget) {
                    item.removeAttribute("open");
                  }
                });
            }}
          >
            <summary className="nav-accordion-summary">
              <span className="nav-accordion-title">
                <span className="nav-accordion-icon">⌁</span>
                <span>Análisis</span>
              </span>

              <span className="nav-accordion-meta">
                <span className="nav-accordion-count">2</span>
                <span className="nav-accordion-chevron">›</span>
              </span>
            </summary>

            <div className="nav-accordion-items">
              <NavLink to="/app/reportes">
              <span className="nav-icon">📈</span>
              <span>Reportes</span>
            </NavLink>

            <NavLink to="/app/historial-ventas">
              <span className="nav-icon">🗓️</span>
              <span>Ventas del día a día</span>
            </NavLink>
            </div>
          </details>
        </nav>

        <div className="sidebar-footer">
          <div>
            <span>Estado</span>
            <strong>Activo</strong>
          </div>

          <small>
            Sesión: {usuario?.nombre || usuario?.email || "Administrador"}
          </small>

          <button type="button" className="logout-mobile" onClick={cerrarSesion}>
            Cerrar sesión
          </button>
        </div>
      </aside>

      <main className="main-panel">
        <header className="topbar">
          <button type="button" className="menu-toggle" aria-controls="menu-lateral" aria-expanded={menuAbierto}
                  aria-label="Abrir menú" onClick={() => setMenuAbierto((v) => !v)}>
            <span /><span /><span />
          </button>
          <div className="topbar-title">
            <h1>Panel administrativo</h1>
            <p>Gestión de ventas, inventario, clientes, cartera y reportes</p>
          </div>

          <div className="topbar-actions">
            <AtajosTeclado />
            <ThemeToggle />
            <BodegaOperativaSelector />

            <div className="user-badge user-badge-action">
              <span>{usuario?.nombre || "Administrador"}</span>

              <button type="button" onClick={cerrarSesion}>
                Cerrar sesión
              </button>
            </div>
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
