import { Link, useParams, useSearchParams } from "react-router-dom";
import { Suspense, lazy, useEffect, useMemo, useState } from "react";
import { apiFetch } from "../api/client.js";
import TiendaMarco from "../components/TiendaMarco.jsx";
import { catalogoMediaUrl } from "../utils/catalogoMedia.js";
import { whatsappUrl } from "../utils/catalogoWhatsapp.js";
import { leerModelo3d, medidasTexto, muestrasColor, numeroCm, precioTienda } from "../utils/tienda.js";

// el visor 3D (three.js) se descarga solo cuando el cliente lo abre
const Visor3D = lazy(() => import("../components/Visor3D.jsx"));

function IconoCubo() {
  return (
    <svg viewBox="0 0 24 24" width="20" height="20" fill="none" stroke="currentColor" strokeWidth="1.8" strokeLinejoin="round" aria-hidden="true">
      <path d="M12 2.8l8.5 4.7v9L12 21.2l-8.5-4.7v-9z" /><path d="M3.5 7.5L12 12l8.5-4.5M12 12v9.2" />
    </svg>
  );
}

function ProductoPublico() {
  const { slug } = useParams();
  const [params, setParams] = useSearchParams();
  const [producto, setProducto] = useState(null);
  const [relacionados, setRelacionados] = useState([]);
  const [config, setConfig] = useState({});
  const [slugCargado, setSlugCargado] = useState(null);   // la carga termina cuando coincide con el slug actual
  const [fotoElegida, setFotoElegida] = useState({ slug, i: 0 });
  const cargando = slugCargado !== slug;
  const foto = fotoElegida.slug === slug ? fotoElegida.i : 0;
  const setFoto = (i) => setFotoElegida({ slug, i });
  const ver3d = params.get("vista") === "3d";

  useEffect(() => {
    let activo = true;
    (async () => {
      try {
        const response = await apiFetch(`/catalogo-publico/productos/${encodeURIComponent(slug)}`);
        const data = await response.json().catch(() => null);
        if (!activo) return;
        const p = response.ok ? data?.producto || null : null;
        setProducto(p);
        setConfig(data?.config || {});
        if (p?.categoria_slug) {
          const r = await apiFetch(`/catalogo-publico/productos?categoria=${encodeURIComponent(p.categoria_slug)}`);
          const d = await r.json().catch(() => null);
          if (activo && r.ok) setRelacionados((d?.productos || []).filter((x) => x.slug !== p.slug).slice(0, 4));
        }
      } finally {
        if (activo) setSlugCargado(slug);
      }
    })();
    return () => { activo = false; };
  }, [slug]);

  const modelo = useMemo(() => leerModelo3d(producto?.modelo_3d), [producto]);
  const precio = producto ? producto.precio_promocional ?? producto.precio_actual : null;

  const wa = useMemo(() => {
    if (!producto) return "";
    const url = typeof window !== "undefined" ? window.location.href.split("?")[0] : "";
    return whatsappUrl(config.whatsapp, `Hola AGLOCANTOS, quiero cotizar este mueble:\n\n${producto.nombre}${precio ? `\nPrecio publicado: ${precioTienda(precio)}` : ""}${medidasTexto(producto) ? `\nMedidas: ${medidasTexto(producto)}` : ""}${url ? `\n${url}` : ""}\n\n¿Me pueden ayudar?`);
  }, [config.whatsapp, producto, precio]);

  const waPersonalizar = useMemo(() => whatsappUrl(
    config.whatsapp,
    `Hola AGLOCANTOS, quiero una versión personalizada de ${producto?.nombre || "este mueble"} (otras medidas o acabado).`
  ), [config.whatsapp, producto]);

  const cambiarVista = (tres) => {
    const next = new URLSearchParams(params);
    if (tres) next.set("vista", "3d"); else next.delete("vista");
    setParams(next, { replace: true });
  };

  if (cargando) {
    return <TiendaMarco config={config}><main className="tnd-cargando">Cargando mueble…</main></TiendaMarco>;
  }
  if (!producto) {
    return (
      <TiendaMarco config={config}>
        <main className="tnd-cargando"><strong>No encontramos este mueble.</strong><Link className="tnd-btn tnd-btn-claro" to="/catalogo">Volver al catálogo</Link></main>
      </TiendaMarco>
    );
  }

  const imagenes = producto.imagenes || [];
  const imagen = imagenes[foto]?.url;
  const muestras = muestrasColor(producto.color);
  const dibujoMedidas = imagenes.find((i) => /medidas/i.test(i.url) || /medidas/i.test(i.alt || ""));

  return (
    <TiendaMarco config={config} mensajeWhatsapp={`Hola AGLOCANTOS, quiero cotizar ${producto.nombre}.`} textoFlotante="Cotizar este mueble">
      <main className="tnd-ficha">
        <nav className="tnd-migas" aria-label="Ruta">
          <Link to="/catalogo">Catálogo</Link><span>/</span>
          {producto.categoria_slug ? <><Link to={`/catalogo?categoria=${producto.categoria_slug}`}>{producto.categoria_nombre}</Link><span>/</span></> : null}
          <strong>{producto.nombre}</strong>
        </nav>

        <section className="tnd-ficha-grid">
          <div className="tnd-galeria">
            <div className="tnd-escenario">
              {ver3d ? (
                <Suspense fallback={<div className="tnd-escenario-cargando"><IconoCubo /> Preparando la vista 3D…</div>}>
                  <Visor3D modelo={modelo} producto={producto} alto={560} />
                </Suspense>
              ) : (
                <>
                  {imagen
                    ? <img key={imagen} src={catalogoMediaUrl(imagen)} alt={imagenes[foto]?.alt || producto.nombre} className={/medidas/i.test(imagen) ? "is-plano" : ""} />
                    : <div className="tnd-sin-foto">{producto.nombre}</div>}
                  <button type="button" className="tnd-boton-3d" onClick={() => cambiarVista(true)}>
                    <IconoCubo /><span><strong>Ver en 3D</strong><small>Gira el mueble y ábrelo</small></span>
                  </button>
                </>
              )}
            </div>

            <div className="tnd-miniaturas" role="tablist" aria-label="Vistas del mueble">
              <button type="button" role="tab" aria-selected={ver3d} className={`tnd-mini-3d${ver3d ? " is-on" : ""}`} onClick={() => cambiarVista(true)}>
                <IconoCubo /><span>3D</span>
              </button>
              {imagenes.map((img, i) => (
                <button type="button" role="tab" key={`${img.url}-${i}`} aria-selected={!ver3d && foto === i}
                        className={!ver3d && foto === i ? "is-on" : ""} onClick={() => { setFoto(i); cambiarVista(false); }}>
                  <img src={catalogoMediaUrl(img.url)} alt={img.alt || producto.nombre} />
                </button>
              ))}
            </div>
          </div>

          <aside className="tnd-info">
            <span className="tnd-kicker">{producto.categoria_nombre || "Mueble"}{producto.nuevo ? " · Colección 2027" : ""}</span>
            <h1>{producto.nombre}</h1>
            <p className="tnd-info-lead">{producto.descripcion_corta}</p>

            <div className="tnd-precio">
              <strong>{precioTienda(precio)}</strong>
              {producto.precio_promocional && producto.precio_actual ? <s>{precioTienda(producto.precio_actual)}</s> : null}
            </div>
            <p className="tnd-precio-nota">
              {producto.tipo_venta === "STOCK" ? "Disponible para entrega" : "Fabricación sobre pedido"}
              {producto.tiempo_entrega_dias ? ` · ${producto.tiempo_entrega_dias} días aprox.` : ""}
            </p>

            <dl className="tnd-medidas">
              <div><dt>Frente</dt><dd>{numeroCm(producto.ancho_cm)}</dd></div>
              <div><dt>Fondo</dt><dd>{numeroCm(producto.profundidad_cm)}</dd></div>
              <div><dt>Alto</dt><dd>{numeroCm(producto.alto_cm)}</dd></div>
            </dl>

            {producto.color ? (
              <div className="tnd-acabado">
                <span>Acabado</span>
                <div>
                  {muestras.map((m) => <i key={m.nombre} style={{ background: m.color }} title={m.nombre} />)}
                  <strong>{producto.color}</strong>
                </div>
              </div>
            ) : null}

            <div className="tnd-acciones">
              {wa ? <a className="tnd-btn tnd-btn-verde" href={wa} target="_blank" rel="noreferrer">Cotizar por WhatsApp</a> : null}
              <button type="button" className="tnd-btn tnd-btn-oscuro" onClick={() => cambiarVista(!ver3d)}>
                <IconoCubo /> {ver3d ? "Ver fotos" : "Ver en 3D"}
              </button>
              {waPersonalizar ? <a className="tnd-btn tnd-btn-claro" href={waPersonalizar} target="_blank" rel="noreferrer">Quiero otras medidas o acabado</a> : null}
            </div>

            <div className="tnd-detalles">
              {producto.descripcion ? (
                <details open>
                  <summary>Descripción</summary>
                  <p>{producto.descripcion}</p>
                </details>
              ) : null}
              <details>
                <summary>Medidas</summary>
                <p>Frente {numeroCm(producto.ancho_cm)} · fondo {numeroCm(producto.profundidad_cm)} · alto {numeroCm(producto.alto_cm)}.</p>
                {dibujoMedidas ? <img src={catalogoMediaUrl(dibujoMedidas.url)} alt={`Plano de medidas de ${producto.nombre}`} /> : null}
              </details>
              <details>
                <summary>Fabricación y entrega</summary>
                <p>Antes de fabricar confirmamos contigo medidas, acabado, valor y tiempos. También podemos ajustar las medidas a tu espacio.</p>
              </details>
            </div>
          </aside>
        </section>

        {relacionados.length ? (
          <section className="tnd-relacionados">
            <div className="tnd-seccion-titulo">
              <span className="tnd-kicker">También te puede gustar</span>
              <h2>Más {producto.categoria_nombre?.toLowerCase() || "muebles"}</h2>
            </div>
            <div className="tnd-rejilla tnd-rejilla-4">
              {relacionados.map((p) => (
                <Link key={p.slug} to={`/producto/${p.slug}`} className="tnd-tarjeta">
                  <div className="tnd-tarjeta-media">
                    {p.imagenes?.[0] ? <img src={catalogoMediaUrl(p.imagenes[0].url)} alt={p.nombre} loading="lazy" /> : null}
                    {p.imagenes?.[1] && !/medidas/i.test(p.imagenes[1].url) ? <img className="tnd-tarjeta-alt" src={catalogoMediaUrl(p.imagenes[1].url)} alt="" loading="lazy" /> : null}
                    {leerModelo3d(p.modelo_3d) ? <span className="tnd-sello-3d"><IconoCubo /> 3D</span> : null}
                  </div>
                  <div className="tnd-tarjeta-cuerpo">
                    <h3>{p.nombre}</h3>
                    <small>{medidasTexto(p)}</small>
                    <strong>{precioTienda(p.precio_promocional ?? p.precio_actual)}</strong>
                  </div>
                </Link>
              ))}
            </div>
          </section>
        ) : null}
      </main>
    </TiendaMarco>
  );
}

export default ProductoPublico;
