import { Link, useSearchParams } from "react-router-dom";
import { useEffect, useMemo, useState } from "react";
import { apiFetch } from "../api/client.js";
import { catalogoMediaUrl } from "../utils/catalogoMedia.js";
import { whatsappUrl } from "../utils/catalogoWhatsapp.js";
import "../catalogo-publico.css";

function money(value) {
  if (value === null || value === undefined || value === "") return "Consultar";
  return Number(value).toLocaleString("es-CO", {
    style: "currency",
    currency: "COP",
    maximumFractionDigits: 0,
  });
}

function CatalogHeader({ config }) {
  const whatsapp = whatsappUrl(config?.whatsapp, "Hola AGLOCANTOS, vi el catálogo y quiero cotizar un mueble.");
  return (
    <header className="aglo-header">
      <Link to="/" className="aglo-header-logo"><img src="/aglocantos-logo.png" alt="AGLOCANTOS" /></Link>
      <nav className="aglo-nav"><Link to="/">Inicio</Link><Link to="/catalogo">Catálogo</Link></nav>
      {whatsapp ? <a className="aglo-header-whatsapp" href={whatsapp} target="_blank" rel="noreferrer">Cotizar por WhatsApp</a> : null}
    </header>
  );
}

function CatalogFooter({ config }) {
  return (
    <footer className="aglo-footer">
      <div className="aglo-footer-brand"><img src="/aglocantos-logo.png" alt="AGLOCANTOS" /><div><strong>AGLOCANTOS</strong><span>Mobiliario & diseño personalizado</span></div></div>
      <div className="aglo-footer-nav"><Link to="/">Inicio</Link><Link to="/catalogo">Catálogo</Link><Link className="aglo-admin-link" to="/login">Acceso administrativo</Link></div>
    </footer>
  );
}

function CatalogoPublico() {
  const [params, setParams] = useSearchParams();
  const [categorias, setCategorias] = useState([]);
  const [productos, setProductos] = useState([]);
  const [config, setConfig] = useState({});
  const [loading, setLoading] = useState(true);
  const categoria = params.get("categoria") || "";
  const q = params.get("q") || "";
  const [search, setSearch] = useState(q);

  useEffect(() => {
    let active = true;
    (async () => {
      try {
        const [catsRes, configRes] = await Promise.all([
          apiFetch("/catalogo-publico/categorias"),
          apiFetch("/catalogo-publico/config"),
        ]);
        const cats = await catsRes.json().catch(() => null);
        const conf = await configRes.json().catch(() => null);
        if (active) {
          if (catsRes.ok) setCategorias(cats?.categorias || []);
          if (configRes.ok) setConfig(conf?.config || {});
        }
      } catch {
        // La carga del listado maneja el estado visible.
      }
    })();
    return () => { active = false; };
  }, []);

  useEffect(() => {
    let active = true;
    setLoading(true);
    const query = new URLSearchParams();
    if (categoria) query.set("categoria", categoria);
    if (q) query.set("q", q);

    (async () => {
      try {
        const response = await apiFetch(`/catalogo-publico/productos?${query.toString()}`);
        const data = await response.json().catch(() => null);
        if (active && response.ok) setProductos(data?.productos || []);
      } finally {
        if (active) setLoading(false);
      }
    })();

    return () => { active = false; };
  }, [categoria, q]);

  const activeCategory = useMemo(
    () => categorias.find((item) => item.slug === categoria),
    [categorias, categoria]
  );

  const generalWhatsapp = whatsappUrl(config.whatsapp, "Hola AGLOCANTOS, vi el catálogo y quiero cotizar un mueble.");

  return (
    <div className="aglo-site">
      <CatalogHeader config={config} />

      <main className="aglo-catalog-page">
        <section className="aglo-catalog-intro">
          <div>
            <span className="aglo-kicker">CATÁLOGO AGLOCANTOS</span>
            <h1>{activeCategory?.nombre || "Diseños para transformar tus espacios"}</h1>
            <p>{activeCategory?.descripcion || "Explora nuestros muebles publicados y cotiza cada diseño directamente por WhatsApp."}</p>
          </div>

          <form
            className="aglo-search"
            onSubmit={(event) => {
              event.preventDefault();
              const next = new URLSearchParams(params);
              if (search.trim()) next.set("q", search.trim());
              else next.delete("q");
              setParams(next);
            }}
          >
            <input value={search} onChange={(event) => setSearch(event.target.value)} placeholder="Buscar cocina, closet, comedor..." />
            <button type="submit">Buscar</button>
          </form>
        </section>

        <div className="aglo-filter-row">
          <button type="button" className={!categoria ? "active" : ""} onClick={() => {
            const next = new URLSearchParams(params);
            next.delete("categoria");
            setParams(next);
          }}>Todos</button>
          {categorias.map((item) => (
            <button key={item.id_categoria} type="button" className={categoria === item.slug ? "active" : ""} onClick={() => {
              const next = new URLSearchParams(params);
              next.set("categoria", item.slug);
              setParams(next);
            }}>{item.nombre}</button>
          ))}
        </div>

        <div className="aglo-catalog-meta">
          <span>{loading ? "Cargando..." : `${productos.length} diseño${productos.length === 1 ? "" : "s"}`}</span>
          {(categoria || q) ? <button type="button" onClick={() => { setSearch(""); setParams({}); }}>Limpiar filtros</button> : null}
        </div>

        {loading ? (
          <div className="aglo-loading">Cargando productos...</div>
        ) : productos.length === 0 ? (
          <div className="aglo-empty-premium">
            <span className="aglo-kicker">SIN RESULTADOS</span>
            <h3>Aún no hay muebles publicados en esta selección.</h3>
            <p>También puedes enviarnos tu idea y cotizamos un proyecto personalizado.</p>
            {generalWhatsapp ? <a className="aglo-button aglo-button-green" href={generalWhatsapp} target="_blank" rel="noreferrer">Cotizar por WhatsApp</a> : null}
          </div>
        ) : (
          <div className="aglo-catalog-grid">
            {productos.map((product) => {
              const image = product.imagenes?.[0]?.url;
              const demo = String(product.slug || "").startsWith("demo-aglo-");
              const whatsapp = whatsappUrl(config.whatsapp, `Hola AGLOCANTOS, quiero cotizar el mueble ${product.nombre}. ¿Me pueden dar más información?`);
              return (
                <article key={product.id_producto_catalogo} className="aglo-catalog-card">
                  <Link to={`/producto/${product.slug}`} className="aglo-catalog-card-media">
                    {image ? <img src={catalogoMediaUrl(image)} alt={product.nombre} /> : <div className="aglo-photo-placeholder"><span>{product.categoria_nombre}</span><strong>{product.nombre}</strong></div>}
                    <div className="aglo-product-tags">{demo ? <span className="demo">Demo</span> : null}{product.nuevo ? <span>Nuevo</span> : null}</div>
                  </Link>
                  <div className="aglo-catalog-card-body">
                    <small>{product.categoria_nombre || "Mueble"}</small>
                    <h2>{product.nombre}</h2>
                    <p>{product.descripcion_corta || "Diseño fabricado para transformar tu espacio."}</p>
                    <div className="aglo-catalog-card-price"><strong>{money(product.precio_promocional ?? product.precio_actual)}</strong>{product.precio_promocional && product.precio_actual ? <span>{money(product.precio_actual)}</span> : null}</div>
                    <div className="aglo-catalog-card-actions"><Link to={`/producto/${product.slug}`}>Ver detalles</Link>{whatsapp ? <a href={whatsapp} target="_blank" rel="noreferrer">Cotizar</a> : null}</div>
                  </div>
                </article>
              );
            })}
          </div>
        )}
      </main>

      <CatalogFooter config={config} />
      {generalWhatsapp ? <a className="aglo-whatsapp-float" href={generalWhatsapp} target="_blank" rel="noreferrer"><span>WA</span><strong>¿Cotizamos tu idea?</strong></a> : null}
    </div>
  );
}

export default CatalogoPublico;
