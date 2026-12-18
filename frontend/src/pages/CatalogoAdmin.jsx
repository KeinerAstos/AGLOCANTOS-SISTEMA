import { useEffect, useMemo, useState } from "react";
import { apiFetch } from "../api/client.js";
import { catalogoMediaUrl } from "../utils/catalogoMedia.js";
import "../catalogo-admin.css";

const EMPTY_FORM = {
  id_producto_catalogo: null,
  id_categoria: "",
  nombre: "",
  descripcion_corta: "",
  descripcion: "",
  precio_actual: "",
  precio_promocional: "",
  tipo_venta: "SOBRE_PEDIDO",
  tiempo_entrega_dias: "",
  ancho_cm: "",
  alto_cm: "",
  profundidad_cm: "",
  material: "",
  color: "",
  publicado: true,
  destacado: false,
  nuevo: true,
  imagenes: [],
};

function money(value) {
  if (value === null || value === undefined || value === "") return "—";
  return Number(value).toLocaleString("es-CO", {
    style: "currency",
    currency: "COP",
    maximumFractionDigits: 0,
  });
}

function modalidad(value) {
  if (value === "STOCK") return "Disponible";
  if (value === "COTIZACION") return "Cotización";
  return "Sobre pedido";
}

function CatalogoAdmin() {
  const [productos, setProductos] = useState([]);
  const [categorias, setCategorias] = useState([]);
  const [config, setConfig] = useState({
    marca_publica: "AGLOCANTOS",
    whatsapp: "573143778122",
    hero_titulo: "Muebles hechos para vivir mejor tus espacios",
    hero_subtitulo:
      "Diseñamos y fabricamos muebles para hogares y negocios, con opciones personalizadas y atención directa por WhatsApp.",
  });
  const [form, setForm] = useState(EMPTY_FORM);
  const [categoriaNueva, setCategoriaNueva] = useState("");
  const [loading, setLoading] = useState(true);
  const [saving, setSaving] = useState(false);
  const [uploading, setUploading] = useState(false);
  const [message, setMessage] = useState(null);
  const [search, setSearch] = useState("");
  const [estadoFiltro, setEstadoFiltro] = useState("TODOS");
  const [tab, setTab] = useState("productos");

  const notify = (text, type = "ok") => {
    setMessage({ text, type });
    window.setTimeout(() => setMessage(null), 3500);
  };

  const load = async () => {
    setLoading(true);
    try {
      const response = await apiFetch("/catalogo-admin/bootstrap");
      const data = await response.json().catch(() => null);

      if (!response.ok || !data?.ok) {
        throw new Error(
          data?.message || "No se pudo cargar el catálogo."
        );
      }

      setProductos(data.productos || []);
      setCategorias(data.categorias || []);
      setConfig((prev) => ({
        ...prev,
        ...(data.config || {}),
      }));
    } catch (error) {
      notify(error.message, "err");
    } finally {
      setLoading(false);
    }
  };

  // carga inicial de datos al abrir la pantalla
  useEffect(() => {
    load(); // eslint-disable-line react-hooks/set-state-in-effect
  }, []); // eslint-disable-line react-hooks/exhaustive-deps

  const stats = useMemo(() => {
    const total = productos.length;
    const publicados = productos.filter(
      (product) => Boolean(product.publicado)
    ).length;
    const destacados = productos.filter(
      (product) => Boolean(product.destacado)
    ).length;
    const demos = productos.filter((product) =>
      String(product.slug || "").startsWith("demo-aglo-")
    ).length;

    return {
      total,
      publicados,
      destacados,
      demos,
    };
  }, [productos]);

  const filtered = useMemo(() => {
    const term = search.trim().toLowerCase();

    return productos.filter((product) => {
      const isDemo = String(product.slug || "").startsWith(
        "demo-aglo-"
      );

      if (
        estadoFiltro === "PUBLICADOS" &&
        !product.publicado
      ) {
        return false;
      }

      if (
        estadoFiltro === "BORRADORES" &&
        Boolean(product.publicado)
      ) {
        return false;
      }

      if (estadoFiltro === "DEMO" && !isDemo) {
        return false;
      }

      if (!term) return true;

      return [
        product.nombre,
        product.categoria_nombre,
        product.material,
        product.color,
      ]
        .filter(Boolean)
        .some((value) =>
          String(value).toLowerCase().includes(term)
        );
    });
  }, [productos, search, estadoFiltro]);

  const setField = (field, value) => {
    setForm((prev) => ({
      ...prev,
      [field]: value,
    }));
  };

  const nuevoProducto = () => {
    setForm(EMPTY_FORM);
    setTab("editor");
    window.scrollTo({ top: 0, behavior: "smooth" });
  };

  const editProduct = (product) => {
    setForm({
      ...EMPTY_FORM,
      ...product,
      id_categoria: product.id_categoria || "",
      precio_actual: product.precio_actual ?? "",
      precio_promocional:
        product.precio_promocional ?? "",
      tiempo_entrega_dias:
        product.tiempo_entrega_dias ?? "",
      ancho_cm: product.ancho_cm ?? "",
      alto_cm: product.alto_cm ?? "",
      profundidad_cm:
        product.profundidad_cm ?? "",
      imagenes: (product.imagenes || []).map((item) => ({
        url: item.url,
        alt: item.alt || "",
      })),
    });

    setTab("editor");
    window.scrollTo({ top: 0, behavior: "smooth" });
  };

  const uploadImages = async (event) => {
    const files = Array.from(event.target.files || []);
    event.target.value = "";

    if (!files.length) return;

    const body = new FormData();
    files
      .slice(0, 8)
      .forEach((file) => body.append("imagenes", file));

    try {
      setUploading(true);

      const response = await apiFetch(
        "/catalogo-admin/upload",
        {
          method: "POST",
          body,
        }
      );

      const data = await response.json().catch(() => null);

      if (!response.ok || !data?.ok) {
        throw new Error(
          data?.message ||
            "No se pudieron subir las imágenes."
        );
      }

      setForm((prev) => ({
        ...prev,
        imagenes: [
          ...prev.imagenes,
          ...(data.imagenes || []),
        ].slice(0, 12),
      }));

      notify("Imágenes cargadas.");
    } catch (error) {
      notify(error.message, "err");
    } finally {
      setUploading(false);
    }
  };

  const removeImage = (index) => {
    setForm((prev) => ({
      ...prev,
      imagenes: prev.imagenes.filter(
        (_, i) => i !== index
      ),
    }));
  };

  const saveProduct = async (event) => {
    event.preventDefault();

    if (!form.nombre.trim()) {
      notify("Escribe el nombre del mueble.", "err");
      return;
    }

    try {
      setSaving(true);

      const editing = Boolean(
        form.id_producto_catalogo
      );

      const response = await apiFetch(
        editing
          ? `/catalogo-admin/productos/${form.id_producto_catalogo}`
          : "/catalogo-admin/productos",
        {
          method: editing ? "PUT" : "POST",
          body: JSON.stringify(form),
        }
      );

      const data = await response.json().catch(() => null);

      if (!response.ok || !data?.ok) {
        throw new Error(
          data?.message ||
            "No se pudo guardar el producto."
        );
      }

      notify(
        editing
          ? "Producto actualizado."
          : "Producto creado."
      );

      setForm(EMPTY_FORM);
      await load();
      setTab("productos");
    } catch (error) {
      notify(error.message, "err");
    } finally {
      setSaving(false);
    }
  };

  const deleteProduct = async (product) => {
    if (
      !window.confirm(
        `¿Eliminar ${product.nombre}? Esta acción quita el producto del catálogo.`
      )
    ) {
      return;
    }

    try {
      const response = await apiFetch(
        `/catalogo-admin/productos/${product.id_producto_catalogo}`,
        {
          method: "DELETE",
        }
      );

      const data = await response.json().catch(() => null);

      if (!response.ok || !data?.ok) {
        throw new Error(
          data?.message ||
            "No se pudo eliminar el producto."
        );
      }

      notify("Producto eliminado.");

      if (
        form.id_producto_catalogo ===
        product.id_producto_catalogo
      ) {
        setForm(EMPTY_FORM);
      }

      await load();
    } catch (error) {
      notify(error.message, "err");
    }
  };

  const createCategory = async () => {
    if (!categoriaNueva.trim()) return;

    try {
      const response = await apiFetch(
        "/catalogo-admin/categorias",
        {
          method: "POST",
          body: JSON.stringify({
            nombre: categoriaNueva.trim(),
          }),
        }
      );

      const data = await response.json().catch(() => null);

      if (!response.ok || !data?.ok) {
        throw new Error(
          data?.message ||
            "No se pudo crear la categoría."
        );
      }

      setCategoriaNueva("");
      notify("Categoría creada.");
      await load();
    } catch (error) {
      notify(error.message, "err");
    }
  };

  const saveConfig = async () => {
    try {
      const response = await apiFetch(
        "/catalogo-admin/configuracion",
        {
          method: "PUT",
          body: JSON.stringify(config),
        }
      );

      const data = await response.json().catch(() => null);

      if (!response.ok || !data?.ok) {
        throw new Error(
          data?.message ||
            "No se pudo guardar la configuración."
        );
      }

      notify("Configuración pública actualizada.");
    } catch (error) {
      notify(error.message, "err");
    }
  };

  const categoryCount = (categoryId) =>
    productos.filter(
      (product) =>
        Number(product.id_categoria || 0) ===
        Number(categoryId || 0)
    ).length;

  const previewImage = form.imagenes?.[0]?.url;

  return (
    <div className="catalog-admin-page catalog-admin-v2">
      <section className="catalog-admin-heading">
        <div>
          <span className="catalog-admin-kicker">
            TIENDA PÚBLICA
          </span>
          <h2>Catálogo de muebles</h2>
          <p>
            Administra la vitrina pública de AGLOCANTOS sin
            mezclarla con el inventario interno.
          </p>
        </div>

        <div className="catalog-admin-heading-actions">
          <a
            href="/catalogo"
            target="_blank"
            rel="noreferrer"
            className="catalog-admin-view-store"
          >
            Ver tienda ↗
          </a>

          <button
            type="button"
            className="catalog-admin-primary"
            onClick={nuevoProducto}
          >
            + Nuevo mueble
          </button>
        </div>
      </section>

      {message ? (
        <div
          className={`catalog-admin-message ${message.type}`}
        >
          {message.text}
        </div>
      ) : null}

      <section className="catalog-admin-overview">
        <article>
          <span>Productos</span>
          <strong>{stats.total}</strong>
          <small>Total registrados</small>
        </article>

        <article>
          <span>Publicados</span>
          <strong>{stats.publicados}</strong>
          <small>Visibles al cliente</small>
        </article>

        <article>
          <span>Destacados</span>
          <strong>{stats.destacados}</strong>
          <small>Prioridad en portada</small>
        </article>

        <article>
          <span>Productos demo</span>
          <strong>{stats.demos}</strong>
          <small>Contenido temporal</small>
        </article>
      </section>

      <nav className="catalog-admin-tabs">
        <button
          type="button"
          className={tab === "productos" ? "active" : ""}
          onClick={() => setTab("productos")}
        >
          Productos
          <span>{stats.total}</span>
        </button>

        <button
          type="button"
          className={tab === "editor" ? "active" : ""}
          onClick={() => setTab("editor")}
        >
          {form.id_producto_catalogo
            ? "Editar mueble"
            : "Nuevo mueble"}
        </button>

        <button
          type="button"
          className={tab === "categorias" ? "active" : ""}
          onClick={() => setTab("categorias")}
        >
          Categorías
          <span>{categorias.length}</span>
        </button>

        <button
          type="button"
          className={tab === "tienda" ? "active" : ""}
          onClick={() => setTab("tienda")}
        >
          Configuración de tienda
        </button>
      </nav>

      {tab === "productos" ? (
        <section className="catalog-admin-module">
          <div className="catalog-admin-module-head">
            <div>
              <span>CONTENIDO</span>
              <h3>Productos del catálogo</h3>
              <p>
                Busca, filtra y edita los muebles que verá el
                cliente.
              </p>
            </div>

            <button
              type="button"
              className="catalog-admin-primary"
              onClick={nuevoProducto}
            >
              + Publicar mueble
            </button>
          </div>

          <div className="catalog-admin-toolbar">
            <label className="catalog-admin-search">
              <span>Buscar</span>
              <input
                type="search"
                value={search}
                onChange={(event) =>
                  setSearch(event.target.value)
                }
                placeholder="Nombre, categoría, material o acabado"
              />
            </label>

            <div className="catalog-admin-filter-pills">
              {[
                ["TODOS", "Todos"],
                ["PUBLICADOS", "Publicados"],
                ["BORRADORES", "Borradores"],
                ["DEMO", "Demo"],
              ].map(([value, label]) => (
                <button
                  key={value}
                  type="button"
                  className={
                    estadoFiltro === value ? "active" : ""
                  }
                  onClick={() => setEstadoFiltro(value)}
                >
                  {label}
                </button>
              ))}
            </div>
          </div>

          {loading ? (
            <div className="catalog-admin-empty">
              Cargando productos...
            </div>
          ) : filtered.length === 0 ? (
            <div className="catalog-admin-empty">
              No hay muebles para los filtros seleccionados.
            </div>
          ) : (
            <div className="catalog-admin-product-grid">
              {filtered.map((product) => {
                const image = product.imagenes?.[0]?.url;
                const demo = String(
                  product.slug || ""
                ).startsWith("demo-aglo-");

                return (
                  <article
                    key={product.id_producto_catalogo}
                    className="catalog-admin-product-card"
                  >
                    <div className="catalog-admin-product-media">
                      {image ? (
                        <img
                          src={catalogoMediaUrl(image)}
                          alt={product.nombre}
                        />
                      ) : (
                        <div className="catalog-admin-product-placeholder">
                          AG
                        </div>
                      )}

                      <div className="catalog-admin-product-badges">
                        {demo ? <span>Demo</span> : null}
                        {product.destacado ? (
                          <span>Destacado</span>
                        ) : null}
                        <span
                          className={
                            product.publicado
                              ? "published"
                              : "draft"
                          }
                        >
                          {product.publicado
                            ? "Publicado"
                            : "Borrador"}
                        </span>
                      </div>
                    </div>

                    <div className="catalog-admin-product-card-body">
                      <small>
                        {product.categoria_nombre ||
                          "Sin categoría"}
                      </small>
                      <h4>{product.nombre}</h4>
                      <p>
                        {product.descripcion_corta ||
                          "Sin descripción corta"}
                      </p>

                      <div className="catalog-admin-product-meta">
                        <strong>
                          {money(
                            product.precio_promocional ??
                              product.precio_actual
                          )}
                        </strong>
                        <span>
                          {modalidad(product.tipo_venta)}
                        </span>
                      </div>

                      <div className="catalog-admin-row-actions">
                        <button
                          type="button"
                          onClick={() => editProduct(product)}
                        >
                          Editar
                        </button>
                        <button
                          type="button"
                          className="danger"
                          onClick={() =>
                            deleteProduct(product)
                          }
                        >
                          Eliminar
                        </button>
                      </div>
                    </div>
                  </article>
                );
              })}
            </div>
          )}
        </section>
      ) : null}

      {tab === "editor" ? (
        <section className="catalog-admin-editor-layout">
          <form
            className="catalog-admin-editor"
            onSubmit={saveProduct}
          >
            <div className="catalog-admin-module-head">
              <div>
                <span>
                  {form.id_producto_catalogo
                    ? "EDITANDO"
                    : "NUEVO PRODUCTO"}
                </span>
                <h3>
                  {form.id_producto_catalogo
                    ? form.nombre
                    : "Publicar un mueble"}
                </h3>
                <p>
                  Completa la información comercial que verá el
                  cliente.
                </p>
              </div>

              {form.id_producto_catalogo ? (
                <button
                  type="button"
                  className="catalog-admin-secondary"
                  onClick={() => {
                    setForm(EMPTY_FORM);
                    setTab("productos");
                  }}
                >
                  Cancelar
                </button>
              ) : null}
            </div>

            <div className="catalog-admin-form-section">
              <div className="catalog-admin-form-section-title">
                <span>01</span>
                <div>
                  <strong>Información básica</strong>
                  <small>
                    Nombre, categoría y forma de venta.
                  </small>
                </div>
              </div>

              <div className="catalog-admin-form-grid">
                <label className="wide">
                  <span>Nombre del mueble *</span>
                  <input
                    value={form.nombre}
                    onChange={(event) =>
                      setField("nombre", event.target.value)
                    }
                    placeholder="Ej: Comedor Génova 6 puestos"
                  />
                </label>

                <label>
                  <span>Categoría</span>
                  <select
                    value={form.id_categoria}
                    onChange={(event) =>
                      setField(
                        "id_categoria",
                        event.target.value
                      )
                    }
                  >
                    <option value="">Sin categoría</option>
                    {categorias.map((category) => (
                      <option
                        key={category.id_categoria}
                        value={category.id_categoria}
                      >
                        {category.nombre}
                      </option>
                    ))}
                  </select>
                </label>

                <label>
                  <span>Modalidad</span>
                  <select
                    value={form.tipo_venta}
                    onChange={(event) =>
                      setField(
                        "tipo_venta",
                        event.target.value
                      )
                    }
                  >
                    <option value="SOBRE_PEDIDO">
                      Sobre pedido
                    </option>
                    <option value="COTIZACION">
                      Cotización
                    </option>
                    <option value="STOCK">
                      Disponible
                    </option>
                  </select>
                </label>
              </div>
            </div>

            <div className="catalog-admin-form-section">
              <div className="catalog-admin-form-section-title">
                <span>02</span>
                <div>
                  <strong>Precio y fabricación</strong>
                  <small>
                    Valor publicado y datos básicos de producción.
                  </small>
                </div>
              </div>

              <div className="catalog-admin-form-grid">
                <label>
                  <span>Precio</span>
                  <input
                    type="number"
                    min="0"
                    value={form.precio_actual}
                    onChange={(event) =>
                      setField(
                        "precio_actual",
                        event.target.value
                      )
                    }
                    placeholder="0"
                  />
                </label>

                <label>
                  <span>Precio promocional</span>
                  <input
                    type="number"
                    min="0"
                    value={form.precio_promocional}
                    onChange={(event) =>
                      setField(
                        "precio_promocional",
                        event.target.value
                      )
                    }
                    placeholder="Opcional"
                  />
                </label>

                <label>
                  <span>Entrega estimada</span>
                  <input
                    type="number"
                    min="0"
                    value={form.tiempo_entrega_dias}
                    onChange={(event) =>
                      setField(
                        "tiempo_entrega_dias",
                        event.target.value
                      )
                    }
                    placeholder="Días"
                  />
                </label>

                <label>
                  <span>Material</span>
                  <input
                    value={form.material}
                    onChange={(event) =>
                      setField(
                        "material",
                        event.target.value
                      )
                    }
                    placeholder="MDF RH, madera, metal..."
                  />
                </label>

                <label>
                  <span>Color / acabado</span>
                  <input
                    value={form.color}
                    onChange={(event) =>
                      setField(
                        "color",
                        event.target.value
                      )
                    }
                    placeholder="Roble, blanco, negro..."
                  />
                </label>
              </div>
            </div>

            <div className="catalog-admin-form-section">
              <div className="catalog-admin-form-section-title">
                <span>03</span>
                <div>
                  <strong>Medidas</strong>
                  <small>
                    Puedes dejarlas vacías si el precio depende
                    del proyecto.
                  </small>
                </div>
              </div>

              <div className="catalog-admin-form-grid three">
                <label>
                  <span>Ancho (cm)</span>
                  <input
                    type="number"
                    step="0.01"
                    value={form.ancho_cm}
                    onChange={(event) =>
                      setField(
                        "ancho_cm",
                        event.target.value
                      )
                    }
                  />
                </label>

                <label>
                  <span>Alto (cm)</span>
                  <input
                    type="number"
                    step="0.01"
                    value={form.alto_cm}
                    onChange={(event) =>
                      setField(
                        "alto_cm",
                        event.target.value
                      )
                    }
                  />
                </label>

                <label>
                  <span>Profundidad (cm)</span>
                  <input
                    type="number"
                    step="0.01"
                    value={form.profundidad_cm}
                    onChange={(event) =>
                      setField(
                        "profundidad_cm",
                        event.target.value
                      )
                    }
                  />
                </label>
              </div>
            </div>

            <div className="catalog-admin-form-section">
              <div className="catalog-admin-form-section-title">
                <span>04</span>
                <div>
                  <strong>Descripción comercial</strong>
                  <small>
                    La descripción corta aparece en las tarjetas.
                  </small>
                </div>
              </div>

              <div className="catalog-admin-form-grid one">
                <label>
                  <span>Descripción corta</span>
                  <input
                    value={form.descripcion_corta}
                    onChange={(event) =>
                      setField(
                        "descripcion_corta",
                        event.target.value
                      )
                    }
                    placeholder="Una frase para la tarjeta del catálogo"
                  />
                </label>

                <label>
                  <span>Descripción completa</span>
                  <textarea
                    rows="5"
                    value={form.descripcion}
                    onChange={(event) =>
                      setField(
                        "descripcion",
                        event.target.value
                      )
                    }
                    placeholder="Materiales, detalles del diseño, posibilidades de personalización..."
                  />
                </label>
              </div>
            </div>

            <div className="catalog-admin-form-section">
              <div className="catalog-admin-images">
                <div>
                  <strong>05 · Fotografías</strong>
                  <span>
                    La primera imagen será la portada.
                  </span>
                </div>

                <label className="catalog-admin-upload">
                  {uploading
                    ? "Subiendo..."
                    : "+ Subir fotografías"}
                  <input
                    type="file"
                    accept="image/jpeg,image/png,image/webp"
                    multiple
                    onChange={uploadImages}
                    disabled={uploading}
                  />
                </label>
              </div>

              {form.imagenes.length ? (
                <div className="catalog-admin-image-grid">
                  {form.imagenes.map((image, index) => (
                    <div key={`${image.url}-${index}`}>
                      <img
                        src={catalogoMediaUrl(image.url)}
                        alt={form.nombre || "Mueble"}
                      />
                      <button
                        type="button"
                        onClick={() => removeImage(index)}
                      >
                        Quitar
                      </button>
                      {index === 0 ? (
                        <span>Portada</span>
                      ) : null}
                    </div>
                  ))}
                </div>
              ) : (
                <div className="catalog-admin-no-images">
                  Todavía no has agregado fotografías.
                </div>
              )}
            </div>

            <div className="catalog-admin-publish-row">
              <div className="catalog-admin-checks">
                <label>
                  <input
                    type="checkbox"
                    checked={Boolean(form.publicado)}
                    onChange={(event) =>
                      setField(
                        "publicado",
                        event.target.checked
                      )
                    }
                  />
                  <span>
                    <strong>Publicado</strong>
                    <small>Visible en la tienda</small>
                  </span>
                </label>

                <label>
                  <input
                    type="checkbox"
                    checked={Boolean(form.destacado)}
                    onChange={(event) =>
                      setField(
                        "destacado",
                        event.target.checked
                      )
                    }
                  />
                  <span>
                    <strong>Destacado</strong>
                    <small>Prioridad en portada</small>
                  </span>
                </label>

                <label>
                  <input
                    type="checkbox"
                    checked={Boolean(form.nuevo)}
                    onChange={(event) =>
                      setField(
                        "nuevo",
                        event.target.checked
                      )
                    }
                  />
                  <span>
                    <strong>Nuevo</strong>
                    <small>Etiqueta comercial</small>
                  </span>
                </label>
              </div>

              <button
                type="submit"
                className="catalog-admin-save"
                disabled={saving}
              >
                {saving
                  ? "Guardando..."
                  : form.id_producto_catalogo
                  ? "Guardar cambios"
                  : "Publicar producto"}
              </button>
            </div>
          </form>

          <aside className="catalog-admin-preview">
            <div className="catalog-admin-preview-head">
              <span>VISTA PREVIA</span>
              <strong>Así se verá la tarjeta</strong>
            </div>

            <div className="catalog-admin-preview-card">
              <div className="catalog-admin-preview-media">
                {previewImage ? (
                  <img
                    src={catalogoMediaUrl(previewImage)}
                    alt={form.nombre || "Vista previa"}
                  />
                ) : (
                  <div>
                    <span>AGLOCANTOS</span>
                    <strong>Agrega una fotografía</strong>
                  </div>
                )}
              </div>

              <div className="catalog-admin-preview-body">
                <small>
                  {categorias.find(
                    (category) =>
                      Number(category.id_categoria) ===
                      Number(form.id_categoria)
                  )?.nombre || "Sin categoría"}
                </small>

                <h4>
                  {form.nombre || "Nombre del mueble"}
                </h4>

                <p>
                  {form.descripcion_corta ||
                    "Aquí aparecerá una descripción breve del producto."}
                </p>

                <strong>
                  {money(
                    form.precio_promocional ||
                      form.precio_actual
                  )}
                </strong>
              </div>
            </div>
          </aside>
        </section>
      ) : null}

      {tab === "categorias" ? (
        <section className="catalog-admin-module">
          <div className="catalog-admin-module-head">
            <div>
              <span>ORGANIZACIÓN</span>
              <h3>Categorías</h3>
              <p>
                Organiza los muebles por ambiente o tipo de
                proyecto.
              </p>
            </div>
          </div>

          <div className="catalog-admin-category-create">
            <input
              value={categoriaNueva}
              onChange={(event) =>
                setCategoriaNueva(event.target.value)
              }
              placeholder="Ej: Camas, salas, muebles auxiliares..."
              onKeyDown={(event) => {
                if (event.key === "Enter") {
                  event.preventDefault();
                  createCategory();
                }
              }}
            />
            <button
              type="button"
              onClick={createCategory}
            >
              + Agregar categoría
            </button>
          </div>

          <div className="catalog-admin-category-grid">
            {categorias.map((category) => (
              <article key={category.id_categoria}>
                <span>
                  {String(
                    categoryCount(category.id_categoria)
                  ).padStart(2, "0")}
                </span>
                <strong>{category.nombre}</strong>
                <small>
                  {categoryCount(category.id_categoria)}{" "}
                  producto
                  {categoryCount(category.id_categoria) === 1
                    ? ""
                    : "s"}
                </small>
              </article>
            ))}
          </div>
        </section>
      ) : null}

      {tab === "tienda" ? (
        <section className="catalog-admin-module">
          <div className="catalog-admin-module-head">
            <div>
              <span>CONFIGURACIÓN</span>
              <h3>Identidad de la tienda</h3>
              <p>
                Estos datos controlan la marca y contacto
                principal del sitio público.
              </p>
            </div>

            <button
              type="button"
              className="catalog-admin-primary"
              onClick={saveConfig}
            >
              Guardar configuración
            </button>
          </div>

          <div className="catalog-admin-config-grid">
            <label>
              <span>Nombre público</span>
              <input
                value={config.marca_publica || ""}
                onChange={(event) =>
                  setConfig((prev) => ({
                    ...prev,
                    marca_publica:
                      event.target.value,
                  }))
                }
              />
            </label>

            <label>
              <span>WhatsApp</span>
              <input
                value={config.whatsapp || ""}
                onChange={(event) =>
                  setConfig((prev) => ({
                    ...prev,
                    whatsapp: event.target.value,
                  }))
                }
                placeholder="Ej: 573001234567"
              />
            </label>

            <label className="wide">
              <span>Título principal</span>
              <input
                value={config.hero_titulo || ""}
                onChange={(event) =>
                  setConfig((prev) => ({
                    ...prev,
                    hero_titulo:
                      event.target.value,
                  }))
                }
              />
            </label>

            <label className="wide">
              <span>Texto principal</span>
              <textarea
                rows="4"
                value={config.hero_subtitulo || ""}
                onChange={(event) =>
                  setConfig((prev) => ({
                    ...prev,
                    hero_subtitulo:
                      event.target.value,
                  }))
                }
              />
            </label>
          </div>
        </section>
      ) : null}
    </div>
  );
}

export default CatalogoAdmin;
