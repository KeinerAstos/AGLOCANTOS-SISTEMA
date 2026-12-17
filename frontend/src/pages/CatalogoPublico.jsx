import { Link, useSearchParams } from "react-router-dom";
import { useEffect, useMemo, useState } from "react";
import { apiFetch } from "../api/client.js";
import TiendaMarco from "../components/TiendaMarco.jsx";
import { catalogoMediaUrl } from "../utils/catalogoMedia.js";
import { whatsappUrl } from "../utils/catalogoWhatsapp.js";
import { leerModelo3d, medidasTexto, muestrasColor, precioTienda } from "../utils/tienda.js";

function IconoCubo() {
  return (
    <svg viewBox="0 0 24 24" width="15" height="15" fill="none" stroke="currentColor" strokeWidth="2" strokeLinejoin="round" aria-hidden="true">
      <path d="M12 2.8l8.5 4.7v9L12 21.2l-8.5-4.7v-9z" /><path d="M3.5 7.5L12 12l8.5-4.5M12 12v9.2" />
    </svg>
  );
}

const ORDENES = {
  destacados: { texto: "Destacados", fn: null },
  "precio-asc": { texto: "Precio: menor a mayor", fn: (a, b) => (a.precio ?? 9e12) - (b.precio ?? 9e12) },
  "precio-desc": { texto: "Precio: mayor a menor", fn: (a, b) => (b.precio ?? -1) - (a.precio ?? -1) },
  nombre: { texto: "Nombre", fn: (a, b) => a.nombre.localeCompare(b.nombre, "es") },
};

function CatalogoPublico() {
  const [params, setParams] = useSearchParams();
  const [categorias, setCategorias] = useState([]);
  const [productos, setProductos] = useState([]);
  const [config, setConfig] = useState({});
  const categoria = params.get("categoria") || "";
  const q = params.get("q") || "";
  const clave = `${categoria}|${q}`;
  const [claveCargada, setClaveCargada] = useState(null);   // la carga termina cuando coincide con los filtros actuales
  const cargando = claveCargada !== clave;
  const orden = ORDENES[params.get("orden")] ? params.get("orden") : "destacados";
  const [busqueda, setBusqueda] = useState(q);

  useEffect(() => {
    let activo = true;
    (async () => {
      try {
        const [rc, rf] = await Promise.all([apiFetch("/catalogo-publico/categorias"), apiFetch("/catalogo-publico/config")]);
        const c = await rc.json().catch(() => null);
        const f = await rf.json().catch(() => null);
        if (!activo) return;
        if (rc.ok) setCategorias(c?.categorias || []);
        if (rf.ok) setConfig(f?.config || {});
      } catch { /* el listado muestra su propio estado */ }
    })();
    return () => { activo = false; };
  }, []);

  useEffect(() => {
    let activo = true;
    const consulta = new URLSearchParams();
    if (categoria) consulta.set("categoria", categoria);
    if (q) consulta.set("q", q);
    (async () => {
      try {
        const r = await apiFetch(`/catalogo-publico/productos?${consulta.toString()}`);
        const d = await r.json().catch(() => null);
        if (activo && r.ok) setProductos(d?.productos || []);
      } finally {
        if (activo) setClaveCargada(`${categoria}|${q}`);
      }
    })();
    return () => { activo = false; };
  }, [categoria, q]);

  const lista = useMemo(() => {
    const conPrecio = productos.map((p) => ({ ...p, precio: p.precio_promocional ?? p.precio_actual }));
    const fn = ORDENES[orden].fn;
    return fn ? [...conPrecio].sort(fn) : conPrecio;
  }, [productos, orden]);

  const categoriaActiva = categorias.find((c) => c.slug === categoria);
  const total = categorias.reduce((t, c) => t + Number(c.productos || 0), 0);
  const cambiar = (clave, valor) => {
    const next = new URLSearchParams(params);
    if (valor) next.set(clave, valor); else next.delete(clave);
    setParams(next);
  };
  const waGeneral = whatsappUrl(config.whatsapp, "Hola AGLOCANTOS, vi el catálogo y quiero cotizar un mueble.");

  return (
    <TiendaMarco config={config}>
      <main className="tnd-catalogo">
        <section className="tnd-catalogo-intro">
          <div>
            <span className="tnd-kicker">Colección 2027</span>
            <h1>{categoriaActiva?.nombre || "Muebles para cada espacio"}</h1>
            <p>{categoriaActiva?.descripcion || "Mesas de noche y escritorios fabricados a la medida. Míralos en 3D, ábrelos y cotízalos en minutos."}</p>
          </div>
          <form className="tnd-busqueda" role="search" onSubmit={(e) => { e.preventDefault(); cambiar("q", busqueda.trim()); }}>
            <svg viewBox="0 0 24 24" width="18" height="18" fill="none" stroke="currentColor" strokeWidth="2" aria-hidden="true"><circle cx="11" cy="11" r="6.5" /><path d="M20 20l-4.2-4.2" /></svg>
            <input value={busqueda} onChange={(e) => setBusqueda(e.target.value)} placeholder="Buscar mesa flotante, escritorio en L…" aria-label="Buscar muebles" />
            <button type="submit">Buscar</button>
          </form>
        </section>

        <div className="tnd-filtros">
          <div className="tnd-chips" role="tablist" aria-label="Categorías">
            <button type="button" role="tab" aria-selected={!categoria} className={!categoria ? "is-on" : ""} onClick={() => cambiar("categoria", "")}>
              Todo <span>{total || ""}</span>
            </button>
            {categorias.map((c) => (
              <button key={c.id_categoria} type="button" role="tab" aria-selected={categoria === c.slug}
                      className={categoria === c.slug ? "is-on" : ""} onClick={() => cambiar("categoria", c.slug)}>
                {c.nombre} <span>{c.productos}</span>
              </button>
            ))}
          </div>
          <label className="tnd-orden">
            <span>Ordenar</span>
            <select value={orden} onChange={(e) => cambiar("orden", e.target.value === "destacados" ? "" : e.target.value)}>
              {Object.entries(ORDENES).map(([k, o]) => <option key={k} value={k}>{o.texto}</option>)}
            </select>
          </label>
        </div>

        <div className="tnd-resultado">
          <span>{cargando ? "Cargando…" : `${lista.length} mueble${lista.length === 1 ? "" : "s"}`}{q ? ` para “${q}”` : ""}</span>
          {(categoria || q) ? <button type="button" onClick={() => { setBusqueda(""); setParams({}); }}>Limpiar filtros</button> : null}
        </div>

        {cargando ? (
          <div className="tnd-rejilla">
            {Array.from({ length: 6 }).map((_, i) => <div key={i} className="tnd-tarjeta tnd-esqueleto" />)}
          </div>
        ) : lista.length === 0 ? (
          <div className="tnd-vacio">
            <h2>No hay muebles en esta selección</h2>
            <p>Prueba otra búsqueda o cuéntanos tu idea y la fabricamos a tu medida.</p>
            {waGeneral ? <a className="tnd-btn tnd-btn-verde" href={waGeneral} target="_blank" rel="noreferrer">Cotizar mi idea</a> : null}
          </div>
        ) : (
          <div className="tnd-rejilla">
            {lista.map((p) => {
              const foto = p.imagenes?.[0]?.url;
              const segunda = p.imagenes?.[1] && !/medidas/i.test(p.imagenes[1].url) ? p.imagenes[1].url : null;
              const tiene3d = Boolean(leerModelo3d(p.modelo_3d));
              return (
                <article key={p.id_producto_catalogo} className="tnd-tarjeta">
                  <Link to={`/producto/${p.slug}`} className="tnd-tarjeta-media" aria-label={p.nombre}>
                    {foto ? <img src={catalogoMediaUrl(foto)} alt={p.nombre} loading="lazy" /> : <div className="tnd-sin-foto">{p.nombre}</div>}
                    {segunda ? <img className="tnd-tarjeta-alt" src={catalogoMediaUrl(segunda)} alt="" loading="lazy" /> : null}
                    <div className="tnd-sellos">
                      {p.nuevo ? <span>Nuevo</span> : null}
                      {p.destacado ? <span className="is-oscuro">Destacado</span> : null}
                    </div>
                  </Link>
                  {tiene3d ? (
                    <Link to={`/producto/${p.slug}?vista=3d`} className="tnd-sello-3d" title="Ver en 3D"><IconoCubo /> Ver en 3D</Link>
                  ) : null}
                  <div className="tnd-tarjeta-cuerpo">
                    <small>{p.categoria_nombre}</small>
                    <h3><Link to={`/producto/${p.slug}`}>{p.nombre}</Link></h3>
                    <p>{p.descripcion_corta}</p>
                    <div className="tnd-tarjeta-meta">
                      <span>{medidasTexto(p)}</span>
                      <span className="tnd-muestras">{muestrasColor(p.color).map((m) => <i key={m.nombre} style={{ background: m.color }} title={m.nombre} />)}</span>
                    </div>
                    <strong className="tnd-tarjeta-precio">{precioTienda(p.precio)}</strong>
                  </div>
                </article>
              );
            })}
          </div>
        )}
      </main>
    </TiendaMarco>
  );
}

export default CatalogoPublico;
