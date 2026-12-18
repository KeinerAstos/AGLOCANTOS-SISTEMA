import { useCallback, useEffect, useState } from "react";
import { NavLink, Outlet, useLocation, useNavigate } from "react-router-dom";
import BodegaOperativaSelector from "../components/BodegaOperativaSelector.jsx";
import Logo from "../components/Logo.jsx";
import ThemeToggle from "../components/ThemeToggle.jsx";
import AtajosTeclado from "../components/AtajosTeclado.jsx";
import Icono from "../components/Icono.jsx";
import { estadoImpresion } from "../utils/impresion.js";

// Grupos del menú lateral. Solo uno abierto a la vez; al navegar se abre el grupo de la página actual.
// "icono" es un nombre de components/Icono.jsx (íconos de línea de un solo color).
const GRUPOS = [
  { id: "operacion", titulo: "Operación", icono: "carrito", items: [
    { to: "/app/ventas", icono: "recibo", titulo: "Ventas diarias" },
    { to: "/app/fianzas", icono: "tarjeta", titulo: "Venta a crédito" },
    { to: "/app/facturas-canceladas", icono: "verificado", titulo: "Facturas canceladas" },
    { to: "/app/clientes", icono: "usuarios", titulo: "Clientes" },
  ] },
  { id: "inventario", titulo: "Inventario", icono: "capas", items: [
    { to: "/app/inventario", icono: "caja", titulo: "Inventario" },
    { to: "/app/bodegas", icono: "bodega", titulo: "Bodegas" },
    { to: "/app/traslados", icono: "camion", titulo: "Traslados" },
    { to: "/app/inversiones", icono: "tendencia", titulo: "Inversiones" },
  ], extra: ["/app/lotes"] },
  { id: "produccion", titulo: "Producción", icono: "plano", items: [
    { to: "/app/produccion/despieces", icono: "tijeras", titulo: "Optimizador de corte" },
  ] },
  { id: "catalogo", titulo: "Catálogo", icono: "etiqueta", items: [
    { to: "/app/catalogo-admin", icono: "sofa", titulo: "Catálogo de muebles" },
    { href: "/catalogo", icono: "externo", titulo: "Ver tienda pública" },
  ] },
  { id: "analisis", titulo: "Análisis", icono: "pulso", items: [
    { to: "/app/reportes", icono: "barras", titulo: "Reportes" },
    { to: "/app/historial-ventas", icono: "calendario", titulo: "Ventas del día a día" },
  ] },
  { id: "configuracion", titulo: "Configuración", icono: "engranaje", items: [
    { to: "/app/configuracion", icono: "empresa", titulo: "Datos de la empresa" },
    { to: "/app/estacion-impresion", icono: "impresora", titulo: "Estación de impresión" },
  ] },
];

// Barra de pestañas inferior (solo en el celular): lo que más se usa a un toque; "Más" abre el menú completo.
const PESTANAS = [
  { to: "/app/ventas", icono: "recibo", titulo: "Ventas" },
  { to: "/app/fianzas", icono: "tarjeta", titulo: "Crédito" },
  { to: "/app/inventario", icono: "caja", titulo: "Inventario" },
  { to: "/app/produccion/despieces", icono: "tijeras", titulo: "Corte" },
];

const CLAVE_COLAPSADO = "trazo_menu_colapsado";

function grupoDeRuta(ruta) {
  const g = GRUPOS.find((grupo) =>
    [...grupo.items.map((it) => it.to).filter(Boolean), ...(grupo.extra || [])].some((p) => ruta.startsWith(p)));
  return g ? g.id : null;
}

function moduloDeRuta(ruta) {
  for (const grupo of GRUPOS) {
    const item = grupo.items.find((it) => it.to && ruta.startsWith(it.to));
    if (item) return { grupo, item };
  }
  return null;
}

function iniciales(texto = "") {
  return texto.split(/[\s@.]+/).filter(Boolean).slice(0, 2).map((p) => p[0].toUpperCase()).join("") || "U";
}

function DashboardLayout() {
  const navigate = useNavigate();
  const location = useLocation();
  const [menuAbierto, setMenuAbierto] = useState(false);
  const [grupoAbierto, setGrupoAbierto] = useState(() => grupoDeRuta(location.pathname));
  const [colapsado, setColapsado] = useState(() => {
    try { return localStorage.getItem(CLAVE_COLAPSADO) === "1"; } catch { return false; }
  });

  const alternarColapsado = useCallback(() => {
    setColapsado((v) => {
      try { localStorage.setItem(CLAVE_COLAPSADO, v ? "0" : "1"); } catch { /* ignorar */ }
      return !v;
    });
  }, []);

  // al cambiar de página: se cierra el cajón (pantallas pequeñas) y se abre el grupo de la página nueva
  const [rutaPrevia, setRutaPrevia] = useState(location.pathname);
  if (rutaPrevia !== location.pathname) {
    setRutaPrevia(location.pathname);
    setMenuAbierto(false);
    const g = grupoDeRuta(location.pathname);
    if (g) setGrupoAbierto(g);
  }
  // estado de la impresión en red siempre a mano: el botón "Imprimir" decide al instante si va a la impresora o abre el PDF
  useEffect(() => {
    estadoImpresion();
    const reloj = setInterval(() => estadoImpresion({ fresco: true }), 30000);
    return () => clearInterval(reloj);
  }, []);
  // el cajón también se cierra con Esc
  useEffect(() => {
    if (!menuAbierto) return undefined;
    const alTeclear = (e) => { if (e.key === "Escape") setMenuAbierto(false); };
    window.addEventListener("keydown", alTeclear);
    return () => window.removeEventListener("keydown", alTeclear);
  }, [menuAbierto]);
  // Ctrl+B: contraer / expandir el menú lateral
  useEffect(() => {
    const alTeclear = (e) => {
      if ((e.ctrlKey || e.metaKey) && !e.altKey && e.key.toLowerCase() === "b") {
        e.preventDefault();
        alternarColapsado();
      }
    };
    window.addEventListener("keydown", alTeclear);
    return () => window.removeEventListener("keydown", alTeclear);
  }, [alternarColapsado]);

  // globo de ayuda con el nombre de cada ícono cuando el menú está contraído
  const [ayuda, setAyuda] = useState(null);
  const mostrarAyuda = (e) => {
    const el = e.target.closest?.("[data-tip]");
    if (!colapsado || !el || !el.closest(".sidebar-nav, .brand")) { setAyuda(null); return; }
    const r = el.getBoundingClientRect();
    setAyuda({ texto: el.dataset.tip, top: r.top + r.height / 2 });
  };

  const usuarioGuardado = localStorage.getItem("usuario");
  const usuario = usuarioGuardado ? JSON.parse(usuarioGuardado) : null;
  const nombreUsuario = usuario?.nombre || usuario?.email || "Administrador";
  const actual = moduloDeRuta(location.pathname);

  const cerrarSesion = () => {
    localStorage.removeItem("token");
    localStorage.removeItem("usuario");
    localStorage.removeItem("bodega_operativa");
    navigate("/login", { replace: true });
  };

  return (
    <div className={`app-layout${menuAbierto ? " nav-open" : ""}${colapsado ? " sidebar-collapsed" : ""}`}>
      <div className="nav-backdrop" onClick={() => setMenuAbierto(false)} aria-hidden="true" />
      <aside className="sidebar" id="menu-lateral" aria-label="Menú principal"
             onMouseOver={mostrarAyuda} onFocus={mostrarAyuda}
             onMouseLeave={() => setAyuda(null)} onBlur={() => setAyuda(null)} onScroll={() => setAyuda(null)}>
        <div className="cajon-cabeza">
          <span className="user-avatar" aria-hidden="true">{iniciales(nombreUsuario)}</span>
          <div><b>{usuario?.nombre || "Administrador"}</b><small>{usuario?.email || "Sesión activa"}</small></div>
          <ThemeToggle />
          <button type="button" className="cajon-cerrar" onClick={() => setMenuAbierto(false)} aria-label="Cerrar menú">
            <Icono nombre="cerrar" />
          </button>
        </div>
        <div className="brand">
          <Logo subtitulo="Aglocantos · STR" compacto={colapsado} />
          <button type="button" className="sidebar-collapse" onClick={alternarColapsado}
                  aria-label={colapsado ? "Expandir menú" : "Contraer menú"} aria-pressed={colapsado}
                  data-tip={colapsado ? "Expandir menú (Ctrl+B)" : "Contraer menú (Ctrl+B)"}>
            <Icono nombre="panel" />
          </button>
        </div>

        <nav className="sidebar-nav">
          {GRUPOS.map((grupo) => {
            const abierto = colapsado || grupoAbierto === grupo.id;
            const activo = grupo.items.some((it) => it.to && location.pathname.startsWith(it.to));
            return (
              <div key={grupo.id}
                   className={`nav-section nav-accordion${abierto ? " is-open" : ""}${activo ? " is-active" : ""}`}>
                <button type="button" className="nav-accordion-summary" aria-expanded={abierto}
                        aria-controls={`grupo-${grupo.id}`}
                        onClick={() => setGrupoAbierto(grupoAbierto === grupo.id ? null : grupo.id)}>
                  <span className="nav-accordion-title">
                    <span className="nav-accordion-icon"><Icono nombre={grupo.icono} /></span>
                    <span>{grupo.titulo}</span>
                  </span>
                  <span className="nav-accordion-meta">
                    <span className="nav-accordion-count">{grupo.items.length}</span>
                    <span className="nav-accordion-chevron"><Icono nombre="chevron" /></span>
                  </span>
                </button>

                <div className="nav-accordion-body" id={`grupo-${grupo.id}`} inert={!abierto}>
                  <div className="nav-accordion-items">
                    {grupo.items.map((it, i) => (it.href ? (
                      <a key={it.href} href={it.href} target="_blank" rel="noreferrer" style={{ "--i": i }}
                         data-tip={colapsado ? it.titulo : undefined} aria-label={it.titulo}>
                        <span className="nav-icon"><Icono nombre={it.icono} /></span>
                        <span className="nav-text">{it.titulo}</span>
                      </a>
                    ) : (
                      <NavLink key={it.to} to={it.to} style={{ "--i": i }}
                               data-tip={colapsado ? it.titulo : undefined} aria-label={it.titulo}>
                        <span className="nav-icon"><Icono nombre={it.icono} /></span>
                        <span className="nav-text">{it.titulo}</span>
                      </NavLink>
                    )))}
                  </div>
                </div>
              </div>
            );
          })}
        </nav>

        <div className="sidebar-footer">
          <span className="sidebar-footer-dot" aria-hidden="true" />
          <small>Sesión activa · {nombreUsuario}</small>
          <button type="button" className="logout-mobile" onClick={cerrarSesion}>
            Cerrar sesión
          </button>
        </div>
      </aside>
      {colapsado && ayuda && <div className="sidebar-tip" role="tooltip" style={{ top: ayuda.top }}>{ayuda.texto}</div>}

      <main className="main-panel">
        <header className="topbar">
          <button type="button" className="menu-toggle" aria-controls="menu-lateral" aria-expanded={menuAbierto}
                  aria-label="Abrir menú" onClick={() => setMenuAbierto((v) => !v)}>
            <span /><span /><span />
          </button>
          <div className="topbar-title" key={location.pathname}>
            <span className="topbar-module-icon" aria-hidden="true">
              <Icono nombre={actual?.item.icono || "capas"} />
            </span>
            <div className="topbar-module-text">
              <span className="topbar-crumb">{actual?.grupo.titulo || "Panel"}</span>
              <h1>{actual?.item.titulo || "Panel administrativo"}</h1>
            </div>
          </div>

          <div className="topbar-actions">
            <AtajosTeclado />
            <ThemeToggle />
            <BodegaOperativaSelector />

            <div className="user-badge user-badge-action">
              <span className="user-avatar" aria-hidden="true">{iniciales(nombreUsuario)}</span>
              <span className="user-name">{usuario?.nombre || "Administrador"}</span>
              <button type="button" onClick={cerrarSesion} aria-label="Cerrar sesión" data-tip="Cerrar sesión">
                <Icono nombre="salir" />
              </button>
            </div>
          </div>
        </header>

        <section className="page-content">
          <div className="page-anim" key={location.pathname}>
            <Outlet />
          </div>
        </section>
      </main>

      <nav className="tabbar" aria-label="Navegación rápida">
        {PESTANAS.map((p) => (
          <NavLink key={p.to} to={p.to} className="tabbar-item">
            <Icono nombre={p.icono} /><span>{p.titulo}</span>
          </NavLink>
        ))}
        <button type="button" className={`tabbar-item${menuAbierto ? " active" : ""}`} aria-controls="menu-lateral"
                aria-expanded={menuAbierto} onClick={() => setMenuAbierto((v) => !v)}>
          <span className="tabbar-mas" aria-hidden="true"><i /><i /><i /></span><span>Más</span>
        </button>
      </nav>
    </div>
  );
}

export default DashboardLayout;
