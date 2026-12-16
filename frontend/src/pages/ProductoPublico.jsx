import { Link, useParams } from "react-router-dom";
import { useEffect, useMemo, useState } from "react";
import { apiFetch } from "../api/client.js";
import { catalogoMediaUrl } from "../utils/catalogoMedia.js";
import { whatsappUrl } from "../utils/catalogoWhatsapp.js";
import "../catalogo-publico.css";

function money(value) {
  if (value === null || value === undefined || value === "") return "Consultar precio";
  return Number(value).toLocaleString("es-CO", { style: "currency", currency: "COP", maximumFractionDigits: 0 });
}

function ProductoPublico() {
  const { slug } = useParams();
  const [producto, setProducto] = useState(null);
  const [config, setConfig] = useState({});
  const [loading, setLoading] = useState(true);
  const [activeImage, setActiveImage] = useState(0);

  useEffect(() => {
    let active = true;
    (async () => {
      try {
        const response = await apiFetch(`/catalogo-publico/productos/${encodeURIComponent(slug)}`);
        const data = await response.json().catch(() => null);
        if (active && response.ok) {
          setProducto(data?.producto || null);
          setConfig(data?.config || {});
        }
      } finally {
        if (active) setLoading(false);
      }
    })();
    return () => { active = false; };
  }, [slug]);

  const whatsapp = useMemo(() => {
    if (!producto) return "";
    const price = producto.precio_promocional ?? producto.precio_actual;
    const currentUrl = typeof window !== "undefined" ? window.location.href : "";
    return whatsappUrl(
      config.whatsapp,
      `Hola AGLOCANTOS, quiero cotizar este mueble:\n\n${producto.nombre}${price ? `\nPrecio publicado: ${money(price)}` : ""}${currentUrl ? `\n${currentUrl}` : ""}\n\n¿Me pueden ayudar?`
    );
  }, [config.whatsapp, producto]);

  const customWhatsapp = useMemo(() => whatsappUrl(
    config.whatsapp,
    `Hola AGLOCANTOS, quiero una versión personalizada de ${producto?.nombre || "este mueble"}. Quiero contarles las medidas y el acabado que necesito.`
  ), [config.whatsapp, producto]);

  if (loading) return <div className="aglo-site"><div className="aglo-loading full">Cargando producto...</div></div>;
  if (!producto) return <div className="aglo-site"><div className="aglo-loading full"><strong>Producto no encontrado.</strong><Link to="/catalogo">Volver al catálogo</Link></div></div>;

  const images = producto.imagenes || [];
  const image = images[activeImage]?.url;
  const demo = String(producto.slug || "").startsWith("demo-aglo-");
  const dimensions = [
    producto.ancho_cm ? `${producto.ancho_cm} cm ancho` : null,
    producto.alto_cm ? `${producto.alto_cm} cm alto` : null,
    producto.profundidad_cm ? `${producto.profundidad_cm} cm profundidad` : null,
  ].filter(Boolean);

  return (
    <div className="aglo-site">
      <header className="aglo-header">
        <Link to="/" className="aglo-header-logo"><img src="/aglocantos-logo.png" alt="AGLOCANTOS" /></Link>
        <nav className="aglo-nav"><Link to="/">Inicio</Link><Link to="/catalogo">Catálogo</Link></nav>
        {whatsapp ? <a className="aglo-header-whatsapp" href={whatsapp} target="_blank" rel="noreferrer">Cotizar por WhatsApp</a> : null}
      </header>

      <main className="aglo-product-page">
        <div className="aglo-breadcrumb"><Link to="/catalogo">Catálogo</Link><span>/</span>{producto.categoria_slug ? <Link to={`/catalogo?categoria=${producto.categoria_slug}`}>{producto.categoria_nombre}</Link> : null}<span>/</span><strong>{producto.nombre}</strong></div>

        <section className="aglo-product-detail">
          <div className="aglo-detail-gallery">
            <div className="aglo-detail-main-photo">
              {image ? <img src={catalogoMediaUrl(image)} alt={producto.nombre} /> : <div className="aglo-photo-placeholder hero"><span>{producto.categoria_nombre}</span><strong>{producto.nombre}</strong></div>}
              {demo ? <span className="aglo-demo-corner">Producto demo</span> : null}
            </div>
            {images.length > 1 ? <div className="aglo-detail-thumbs">{images.map((item, index) => <button key={`${item.url}-${index}`} type="button" className={activeImage === index ? "active" : ""} onClick={() => setActiveImage(index)}><img src={catalogoMediaUrl(item.url)} alt={item.alt || producto.nombre} /></button>)}</div> : null}
          </div>

          <aside className="aglo-detail-panel">
            <span className="aglo-kicker">{producto.categoria_nombre || "MUEBLE"}</span>
            <h1>{producto.nombre}</h1>
            <p className="aglo-detail-lead">{producto.descripcion_corta || "Diseño fabricado para tu espacio."}</p>

            <div className="aglo-detail-price"><strong>{money(producto.precio_promocional ?? producto.precio_actual)}</strong>{producto.precio_promocional && producto.precio_actual ? <span>{money(producto.precio_actual)}</span> : null}</div>

            <div className="aglo-detail-status"><strong>{producto.tipo_venta === "COTIZACION" ? "Cotización personalizada" : producto.tipo_venta === "STOCK" ? "Disponible" : "Fabricación sobre pedido"}</strong><span>{producto.tiempo_entrega_dias ? `Tiempo estimado: ${producto.tiempo_entrega_dias} días` : "Consulta disponibilidad y tiempos por WhatsApp."}</span></div>

            <div className="aglo-detail-specs">
              {dimensions.length ? <article><small>Medidas</small><strong>{dimensions.join(" · ")}</strong></article> : null}
              {producto.material ? <article><small>Material</small><strong>{producto.material}</strong></article> : null}
              {producto.color ? <article><small>Acabado</small><strong>{producto.color}</strong></article> : null}
            </div>

            <div className="aglo-detail-actions">
              {whatsapp ? <a className="aglo-button aglo-button-green" href={whatsapp} target="_blank" rel="noreferrer">Cotizar este mueble</a> : null}
              {customWhatsapp ? <a className="aglo-button aglo-button-outline" href={customWhatsapp} target="_blank" rel="noreferrer">Quiero personalizarlo</a> : null}
            </div>

            <small className="aglo-detail-note">Antes de fabricar confirmamos medidas, material, acabado, valor y condiciones del proyecto.</small>
          </aside>
        </section>

        {producto.descripcion ? <section className="aglo-product-description"><span className="aglo-kicker">DETALLES DEL DISEÑO</span><h2>Más sobre este mueble</h2><p>{producto.descripcion}</p></section> : null}
      </main>

      <footer className="aglo-footer"><div className="aglo-footer-brand"><img src="/aglocantos-logo.png" alt="AGLOCANTOS" /><div><strong>AGLOCANTOS</strong><span>Mobiliario & diseño personalizado</span></div></div><div className="aglo-footer-nav"><Link to="/">Inicio</Link><Link to="/catalogo">Catálogo</Link><Link className="aglo-admin-link" to="/login">Acceso administrativo</Link></div></footer>
      {whatsapp ? <a className="aglo-whatsapp-float" href={whatsapp} target="_blank" rel="noreferrer"><span>WA</span><strong>Cotizar este diseño</strong></a> : null}
    </div>
  );
}

export default ProductoPublico;
