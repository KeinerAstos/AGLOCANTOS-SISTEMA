import { Link, NavLink, useLocation } from "react-router-dom";
import { whatsappUrl } from "../utils/catalogoWhatsapp.js";
import "../tienda.css";

// Encabezado, pie y botón flotante de WhatsApp comunes a las páginas públicas de la tienda.
export default function TiendaMarco({ config = {}, children, mensajeWhatsapp, textoFlotante = "¿Cotizamos tu idea?" }) {
  const { search, pathname } = useLocation();
  const categoria = new URLSearchParams(search).get("categoria") || "";
  const wa = whatsappUrl(config.whatsapp, mensajeWhatsapp || "Hola AGLOCANTOS, vi el catálogo y quiero cotizar un mueble.");
  const activo = (cat) => (pathname === "/catalogo" && categoria === cat ? "active" : "");

  return (
    <div className="tnd">
      <header className="tnd-header">
        <Link to="/" className="tnd-logo" aria-label="AGLOCANTOS, inicio"><img src="/aglocantos-logo.png" alt="AGLOCANTOS" /></Link>
        <nav className="tnd-nav" aria-label="Tienda">
          <NavLink to="/" end>Inicio</NavLink>
          <Link to="/catalogo" className={activo("")}>Catálogo</Link>
          <Link to="/catalogo?categoria=mesitas-de-noche" className={activo("mesitas-de-noche")}>Mesas de noche</Link>
          <Link to="/catalogo?categoria=escritorios" className={activo("escritorios")}>Escritorios</Link>
        </nav>
        {wa ? <a className="tnd-header-cta" href={wa} target="_blank" rel="noreferrer">Cotizar por WhatsApp</a> : <span />}
      </header>

      {children}

      <footer className="tnd-footer">
        <div className="tnd-footer-marca">
          <img src="/aglocantos-logo.png" alt="" />
          <div><strong>{config.marca_publica || "AGLOCANTOS"}</strong><span>Mobiliario y diseño fabricado a medida</span></div>
        </div>
        <nav aria-label="Pie de página">
          <Link to="/">Inicio</Link>
          <Link to="/catalogo">Catálogo</Link>
          <Link className="tnd-footer-admin" to="/login">Acceso administrativo</Link>
        </nav>
      </footer>

      {wa ? <a className="tnd-wa-flotante" href={wa} target="_blank" rel="noreferrer"><span aria-hidden="true">WA</span><strong>{textoFlotante}</strong></a> : null}
    </div>
  );
}
