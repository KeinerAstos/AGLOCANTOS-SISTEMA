import { Link } from "react-router-dom";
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

function Header({ config }) {
  const whatsapp = whatsappUrl(
    config?.whatsapp,
    "Hola AGLOCANTOS, vi su página y quiero cotizar un mueble."
  );

  return (
    <header className="aglo-header">
      <Link to="/" className="aglo-header-logo" aria-label="AGLOCANTOS">
        <img src="/aglocantos-logo.png" alt="AGLOCANTOS" />
      </Link>

      <nav className="aglo-nav">
        <Link to="/">Inicio</Link>
        <a href="#coleccion">Colección</a>
        <a href="#ambientes">Ambientes</a>
        <a href="#proceso">Cómo trabajamos</a>
        <a href="#personalizados">Personalizados</a>
      </nav>

      {whatsapp ? (
        <a className="aglo-header-whatsapp" href={whatsapp} target="_blank" rel="noreferrer">
          Cotizar por WhatsApp
        </a>
      ) : null}
    </header>
  );
}

function Footer({ config }) {
  const whatsapp = whatsappUrl(
    config?.whatsapp,
    "Hola AGLOCANTOS, quiero información sobre sus muebles."
  );

  return (
    <footer className="aglo-footer">
      <div className="aglo-footer-brand">
        <img src="/aglocantos-logo.png" alt="AGLOCANTOS" />
        <div>
          <strong>AGLOCANTOS</strong>
          <span>Diseño · Fabricación · Mobiliario personalizado</span>
        </div>
      </div>

      <div className="aglo-footer-nav">
        <Link to="/catalogo">Catálogo</Link>
        <a href="#ambientes">Ambientes</a>
        <a href="#personalizados">Personalizados</a>
        {whatsapp ? <a href={whatsapp} target="_blank" rel="noreferrer">WhatsApp</a> : null}
        <Link className="aglo-admin-link" to="/login">Acceso administrativo</Link>
      </div>
    </footer>
  );
}

function ProductMedia({ product }) {
  const image = product?.imagenes?.[0]?.url;
  if (image) {
    return <img src={catalogoMediaUrl(image)} alt={product?.imagenes?.[0]?.alt || product?.nombre} />;
  }

  return (
    <div className="aglo-photo-placeholder">
      <span>{product?.categoria_nombre || "AGLOCANTOS"}</span>
      <strong>{product?.nombre || "Diseño personalizado"}</strong>
    </div>
  );
}

function ProductCard({ product, featured = false, config }) {
  const demo = String(product?.slug || "").startsWith("demo-aglo-");
  const whatsapp = whatsappUrl(
    config?.whatsapp,
    `Hola AGLOCANTOS, quiero cotizar el mueble ${product.nombre}. ¿Me pueden dar más información?`
  );

  return (
    <article className={`aglo-product-card ${featured ? "aglo-product-card-featured" : ""}`}>
      <Link to={`/producto/${product.slug}`} className="aglo-product-image-link">
        <div className="aglo-product-media">
          <ProductMedia product={product} />
          <div className="aglo-product-overlay" />
          <div className="aglo-product-tags">
            {demo ? <span className="demo">Demo</span> : null}
            {product.destacado ? <span>Destacado</span> : null}
            {product.tipo_venta === "SOBRE_PEDIDO" ? <span>Sobre pedido</span> : null}
          </div>
        </div>
      </Link>

      <div className="aglo-product-body">
        <div className="aglo-product-heading">
          <div>
            <small>{product.categoria_nombre || "Mueble"}</small>
            <h3>{product.nombre}</h3>
          </div>
          <strong>{money(product.precio_promocional ?? product.precio_actual)}</strong>
        </div>

        <p>{product.descripcion_corta || "Diseño fabricado para transformar tu espacio."}</p>

        <div className="aglo-product-actions">
          <Link to={`/producto/${product.slug}`}>Ver detalles <span>↗</span></Link>
          {whatsapp ? (
            <a href={whatsapp} target="_blank" rel="noreferrer">Cotizar</a>
          ) : null}
        </div>
      </div>
    </article>
  );
}

function CatalogoInicio() {
  const [data, setData] = useState({ categorias: [], productos: [], config: {} });
  const [loading, setLoading] = useState(true);

  useEffect(() => {
    let active = true;
    (async () => {
      try {
        const response = await apiFetch("/catalogo-publico/inicio");
        const payload = await response.json().catch(() => null);
        if (active && response.ok && payload?.ok) {
          setData(payload);
        }
      } finally {
        if (active) setLoading(false);
      }
    })();
    return () => {
      active = false;
    };
  }, []);

  const productos = useMemo(() => data.productos || [], [data.productos]);
  const categorias = useMemo(() => data.categorias || [], [data.categorias]);
  const hero = productos[0];
  const secondary = productos.slice(1, 3);

  const categoryImage = (slug) => {
    const product = productos.find((item) => item.categoria_slug === slug && item.imagenes?.[0]?.url);
    return product?.imagenes?.[0]?.url || "";
  };

  const whatsapp = whatsappUrl(
    data.config?.whatsapp,
    "Hola AGLOCANTOS, quiero cotizar un mueble para mi espacio."
  );

  const customWhatsapp = whatsappUrl(
    data.config?.whatsapp,
    "Hola AGLOCANTOS, quiero cotizar un mueble personalizado. Tengo una idea y quisiera compartir medidas o fotografías."
  );

  return (
    <div className="aglo-site">
      <Header config={data.config} />

      <main>
        <section className="aglo-hero-premium">
          <div className="aglo-hero-copy-premium">
            <span className="aglo-kicker">AGLOCANTOS / MOBILIARIO & DISEÑO</span>
            <h1>Muebles que hacen que tu espacio se sienta tuyo.</h1>
            <p>
              Diseñamos y fabricamos muebles para hogares y negocios. Explora nuestros diseños,
              personaliza medidas y acabados, y cotiza directamente por WhatsApp.
            </p>

            <div className="aglo-hero-buttons">
              <Link to="/catalogo" className="aglo-button aglo-button-dark">Explorar catálogo</Link>
              {whatsapp ? (
                <a href={whatsapp} target="_blank" rel="noreferrer" className="aglo-button aglo-button-green">
                  Hablar por WhatsApp
                </a>
              ) : null}
            </div>

            <div className="aglo-hero-proof">
              <div><strong>01</strong><span>Diseño pensado para tu espacio</span></div>
              <div><strong>02</strong><span>Fabricación directa</span></div>
              <div><strong>03</strong><span>Atención personalizada</span></div>
            </div>
          </div>

          <div className="aglo-hero-gallery">
            <div className="aglo-hero-main-image">
              {hero ? (
                <Link to={`/producto/${hero.slug}`}>
                  <ProductMedia product={hero} />
                  <div className="aglo-hero-image-caption">
                    <span>{hero.categoria_nombre || "Colección"}</span>
                    <strong>{hero.nombre}</strong>
                    <small>{money(hero.precio_promocional ?? hero.precio_actual)}</small>
                  </div>
                </Link>
              ) : (
                <div className="aglo-photo-placeholder hero">
                  <span>AGLOCANTOS</span>
                  <strong>Tu próximo proyecto empieza aquí.</strong>
                </div>
              )}
            </div>

            <div className="aglo-hero-side-images">
              {secondary.map((product) => (
                <Link key={product.id_producto_catalogo} to={`/producto/${product.slug}`} className="aglo-hero-side-card">
                  <ProductMedia product={product} />
                  <div className="aglo-hero-side-caption">
                    <span>{product.categoria_nombre}</span>
                    <strong>{product.nombre}</strong>
                  </div>
                </Link>
              ))}
              {secondary.length < 2 ? (
                <div className="aglo-hero-side-card aglo-side-placeholder">
                  <span>Personalizados</span>
                  <strong>Diseñamos contigo</strong>
                </div>
              ) : null}
            </div>
          </div>
        </section>

        <section className="aglo-marquee" aria-label="Servicios AGLOCANTOS">
          <span>Muebles a medida</span><i>●</i>
          <span>Cocinas</span><i>●</i>
          <span>Closets</span><i>●</i>
          <span>Comedores</span><i>●</i>
          <span>Centros TV</span><i>●</i>
          <span>Espacios de trabajo</span>
        </section>

        <section id="coleccion" className="aglo-section aglo-collection-section">
          <div className="aglo-section-title">
            <div>
              <span className="aglo-kicker">COLECCIÓN</span>
              <h2>Diseños para inspirarte</h2>
            </div>
            <Link to="/catalogo">Ver catálogo completo <span>↗</span></Link>
          </div>

          {loading ? (
            <div className="aglo-loading">Cargando catálogo...</div>
          ) : productos.length === 0 ? (
            <div className="aglo-empty-premium">
              <span className="aglo-kicker">CATÁLOGO LISTO</span>
              <h3>Publica tus primeros muebles y esta sección cobrará vida.</h3>
              <p>Mientras tanto, los clientes pueden cotizar directamente por WhatsApp.</p>
              {whatsapp ? <a href={whatsapp} target="_blank" rel="noreferrer" className="aglo-button aglo-button-green">Cotizar ahora</a> : null}
            </div>
          ) : (
            <div className="aglo-editorial-grid">
              {productos.slice(0, 6).map((product, index) => (
                <ProductCard key={product.id_producto_catalogo} product={product} featured={index === 0} config={data.config} />
              ))}
            </div>
          )}
        </section>

        <section id="ambientes" className="aglo-section aglo-ambient-section">
          <div className="aglo-section-title">
            <div>
              <span className="aglo-kicker">AMBIENTES</span>
              <h2>Encuentra ideas para cada lugar</h2>
            </div>
          </div>

          <div className="aglo-ambient-grid">
            {categorias.slice(0, 6).map((category) => {
              const image = categoryImage(category.slug);
              return (
                <Link
                  key={category.id_categoria}
                  to={`/catalogo?categoria=${encodeURIComponent(category.slug)}`}
                  className="aglo-ambient-card"
                >
                  {image ? <img src={catalogoMediaUrl(image)} alt={category.nombre} /> : null}
                  <div className="aglo-ambient-shade" />
                  <div className="aglo-ambient-info">
                    <span>{category.productos || 0} diseños</span>
                    <strong>{category.nombre}</strong>
                    <small>Explorar →</small>
                  </div>
                </Link>
              );
            })}
          </div>
        </section>

        <section className="aglo-studio-section">
          <div className="aglo-studio-dark">
            <span className="aglo-kicker">AGLOCANTOS STUDIO</span>
            <h2>No vendemos solo un mueble. Diseñamos cómo quieres vivir el espacio.</h2>
            <p>
              Podemos partir de una referencia, una fotografía o una idea. Revisamos medidas, material,
              distribución y acabado antes de fabricar.
            </p>
          </div>
          <div className="aglo-studio-points">
            <article><span>01</span><strong>Nos cuentas la idea</strong><p>Compártenos referencias, fotografías o medidas aproximadas.</p></article>
            <article><span>02</span><strong>Definimos el diseño</strong><p>Aterrizamos dimensiones, materiales, acabados y funcionalidad.</p></article>
            <article><span>03</span><strong>Fabricamos</strong><p>Con la propuesta aprobada iniciamos producción y seguimiento.</p></article>
          </div>
        </section>

        <section id="proceso" className="aglo-section aglo-process-premium">
          <div className="aglo-section-title">
            <div>
              <span className="aglo-kicker">PROCESO</span>
              <h2>De una idea a un mueble real</h2>
            </div>
          </div>

          <div className="aglo-process-line">
            <article><strong>01</strong><h3>Cuéntanos</h3><p>Escríbenos por WhatsApp y comparte lo que necesitas.</p></article>
            <article><strong>02</strong><h3>Cotizamos</h3><p>Definimos alcance, materiales, medidas y valor.</p></article>
            <article><strong>03</strong><h3>Fabricamos</h3><p>Pasamos el proyecto a producción con lo aprobado.</p></article>
            <article><strong>04</strong><h3>Entregamos</h3><p>Coordinamos entrega e instalación cuando aplique.</p></article>
          </div>
        </section>

        <section id="personalizados" className="aglo-custom-premium">
          <div className="aglo-custom-copy">
            <span className="aglo-kicker">HECHO PARA TI</span>
            <h2>¿Tienes una idea diferente?</h2>
            <p>
              Envíanos una foto, una inspiración o las medidas de tu espacio. Podemos ayudarte a convertirla en una propuesta fabricable.
            </p>
          </div>
          <div className="aglo-custom-buttons">
            {customWhatsapp ? (
              <a href={customWhatsapp} target="_blank" rel="noreferrer" className="aglo-button aglo-button-green">
                Cotizar personalizado
              </a>
            ) : null}
            <Link to="/catalogo" className="aglo-button aglo-button-light">Ver diseños</Link>
          </div>
        </section>
      </main>

      <Footer config={data.config} />

      {whatsapp ? (
        <a className="aglo-whatsapp-float" href={whatsapp} target="_blank" rel="noreferrer">
          <span>WA</span><strong>¿Cotizamos tu idea?</strong>
        </a>
      ) : null}
    </div>
  );
}

export default CatalogoInicio;
