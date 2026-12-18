import { Fragment, useEffect, useState } from "react";
import { apiFetch } from "../api/client.js";
import IngresoMasivoInventario from "./IngresoMasivoInventario.jsx";


function Inventario() {
  const [vista, setVista] = useState("inventario");

  const [productos, setProductos] = useState([]);
  const [kpis, setKpis] = useState({
    totalProductos: 0,
    stockTotal: 0,
    productosNegativos: 0,
    valorEstimado: 0,
  });

  const [page, setPage] = useState(1);
  const [limit, setLimit] = useState(10);
  const [totalRows, setTotalRows] = useState(0);
  const [totalPages, setTotalPages] = useState(1);
  const [busquedaTabla, setBusquedaTabla] = useState("");
  const [filtroStock, setFiltroStock] = useState("all");
  const [loadingInventario, setLoadingInventario] = useState(false);

  const [productoExpandido, setProductoExpandido] = useState(null);
  const [lotesPorProducto, setLotesPorProducto] = useState({});
  const [loadingLotesTabla, setLoadingLotesTabla] = useState(false);

  const [busquedaEntrada, setBusquedaEntrada] = useState("");
  const [resultadosEntrada, setResultadosEntrada] = useState([]);
  const [productoEntrada, setProductoEntrada] = useState(null);
  const [lotesEntrada, setLotesEntrada] = useState([]);
  const [loteEntrada, setLoteEntrada] = useState(null);
  const [loadingEntrada, setLoadingEntrada] = useState(false);
  const [loadingLotesEntrada, setLoadingLotesEntrada] = useState(false);

  const [formEntrada, setFormEntrada] = useState({
    id_compra: "",
    cantidad_entrada: "",
    precio_compra_lote: "",
    fecha_compra: "",
  });

  const [modalProducto, setModalProducto] = useState(false);
  const [loadingProducto, setLoadingProducto] = useState(false);
  const [formProducto, setFormProducto] = useState({
    nombre_producto: "",
    stock_inicial: "0",
    precio_compra_inicial: "",
  });

  const [toast, setToast] = useState(null);

  const fechaActual = () => {
    return new Date().toISOString().split("T")[0];
  };

  const mostrarToast = (mensaje, tipo = "ok") => {
    setToast({ mensaje, tipo });

    setTimeout(() => {
      setToast(null);
    }, 3200);
  };

  const formatearMoneda = (valor) => {
    return Number(valor || 0).toLocaleString("es-CO", {
      style: "currency",
      currency: "COP",
      maximumFractionDigits: 0,
    });
  };

  const claseStock = (stock) => {
    const valor = Number(stock || 0);

    if (valor < 0) return "stock-negativo";
    if (valor === 0) return "stock-cero";
    return "stock-ok";
  };

  const etiquetaStock = (stock) => {
    const valor = Number(stock || 0);

    if (valor < 0) return "Negativo";
    if (valor === 0) return "Sin stock";
    return "Disponible";
  };

  // la fecha de compra arranca en hoy (se calcula al abrir, no al cargar el archivo)
  useEffect(() => {
    setFormEntrada((prev) => ({ // eslint-disable-line react-hooks/set-state-in-effect
      ...prev,
      fecha_compra: fechaActual(),
    }));
  }, []);

  const cargarInventario = async ({
    pageValue = 1,
    limitValue = limit,
    searchValue = busquedaTabla,
    stockValue = filtroStock,
  } = {}) => {
    try {
      setLoadingInventario(true);

      const params = new URLSearchParams();
      params.append("page", String(pageValue));
      params.append("limit", String(limitValue));

      if (searchValue.trim()) {
        params.append("q", searchValue.trim());
      }

      if (stockValue !== "all") {
        params.append("stock", stockValue);
      }

      const response = await apiFetch(`/inventario/resumen?${params.toString()}`);

      let data = null;

      try {
        data = await response.json();
      } catch {
        data = null;
      }

      if (!response.ok || data?.success === false) {
        mostrarToast(
          data?.message || data?.error || "Error cargando inventario",
          "err"
        );
        return;
      }

      setProductos(Array.isArray(data.items) ? data.items : []);
      setKpis({
        totalProductos: Number(data.kpis?.totalProductos || 0),
        stockTotal: Number(data.kpis?.stockTotal || 0),
        productosNegativos: Number(data.kpis?.productosNegativos || 0),
        valorEstimado: Number(data.kpis?.valorEstimado || 0),
      });
      setPage(Number(data.page || 1));
      setLimit(Number(data.limit || limitValue));
      setTotalRows(Number(data.totalRows || 0));
      setTotalPages(Number(data.totalPages || 1));
    } catch (error) {
      console.error("ERROR CARGANDO INVENTARIO:", error);
      mostrarToast("No se pudo conectar con el servidor", "err");
    } finally {
      setLoadingInventario(false);
    }
  };

  // traer el inventario al abrir y al cambiar página, tamaño o filtro (va después de declarar cargarInventario)
  useEffect(() => {
    cargarInventario({ // eslint-disable-line react-hooks/set-state-in-effect
      pageValue: page,
      limitValue: limit,
      searchValue: busquedaTabla,
      stockValue: filtroStock,
    });
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [page, limit, filtroStock]);

  const aplicarBusquedaTabla = (e) => {
    e.preventDefault();
    setPage(1);
    cargarInventario({
      pageValue: 1,
      searchValue: busquedaTabla,
      stockValue: filtroStock,
      limitValue: limit,
    });
  };

  const limpiarBusquedaTabla = () => {
    setBusquedaTabla("");
    setFiltroStock("all");
    setPage(1);
    setProductoExpandido(null);
    cargarInventario({
      pageValue: 1,
      searchValue: "",
      stockValue: "all",
      limitValue: limit,
    });
  };

  const cambiarLimit = (nuevoLimit) => {
    setLimit(Number(nuevoLimit));
    setPage(1);
    setProductoExpandido(null);
  };

  const cambiarFiltroStock = (nuevoFiltro) => {
    setFiltroStock(nuevoFiltro);
    setPage(1);
    setProductoExpandido(null);
  };

  const toggleLotesProducto = async (producto) => {
    const idProducto = producto.id_producto;

    if (productoExpandido === idProducto) {
      setProductoExpandido(null);
      return;
    }

    setProductoExpandido(idProducto);

    if (lotesPorProducto[idProducto]) {
      return;
    }

    await cargarLotesTabla(idProducto);
  };

  const cargarLotesTabla = async (idProducto) => {
    try {
      setLoadingLotesTabla(true);

      const response = await apiFetch(
        `/inventario/lotes/${idProducto}?page=1&limit=50&paginated=true`
      );

      let data = null;

      try {
        data = await response.json();
      } catch {
        data = null;
      }

      if (!response.ok || data?.success === false) {
        mostrarToast(data?.message || data?.error || "Error cargando lotes", "err");
        return;
      }

      setLotesPorProducto((prev) => ({
        ...prev,
        [idProducto]: Array.isArray(data.items) ? data.items : [],
      }));
    } catch (error) {
      console.error("ERROR CARGANDO LOTES TABLA:", error);
      mostrarToast("No se pudieron cargar los lotes del producto", "err");
    } finally {
      setLoadingLotesTabla(false);
    }
  };

  const buscarProductosEntrada = async (valor) => {
    setBusquedaEntrada(valor);
    setProductoEntrada(null);
    setLoteEntrada(null);
    setLotesEntrada([]);

    if (!valor.trim()) {
      setResultadosEntrada([]);
      return;
    }

    try {
      const response = await apiFetch(
        `/inventario/search?q=${encodeURIComponent(valor.trim())}`
      );

      let data = null;

      try {
        data = await response.json();
      } catch {
        data = null;
      }

      if (!response.ok || !Array.isArray(data)) {
        setResultadosEntrada([]);
        return;
      }

      setResultadosEntrada(data);
    } catch (error) {
      console.error("ERROR BUSCANDO PRODUCTO:", error);
      setResultadosEntrada([]);
    }
  };

  const seleccionarProductoEntrada = async (producto) => {
    setProductoEntrada(producto);
    setBusquedaEntrada(producto.nombre);
    setResultadosEntrada([]);
    setLoteEntrada(null);
    setLotesEntrada([]);

    setFormEntrada((prev) => ({
      ...prev,
      precio_compra_lote: producto.precio_compra || "",
    }));

    await cargarLotesEntrada(producto.id_producto);
  };

  const cargarLotesEntrada = async (idProducto) => {
    try {
      setLoadingLotesEntrada(true);

      const response = await apiFetch(`/inventario/lotes/${idProducto}`);

      let data = null;

      try {
        data = await response.json();
      } catch {
        data = null;
      }

      if (!response.ok) {
        mostrarToast(data?.message || data?.error || "Error cargando lotes", "err");
        return;
      }

      setLotesEntrada(Array.isArray(data) ? data : []);
    } catch (error) {
      console.error("ERROR CARGANDO LOTES ENTRADA:", error);
      mostrarToast("No se pudieron cargar los lotes", "err");
    } finally {
      setLoadingLotesEntrada(false);
    }
  };

  const seleccionarLoteEntrada = (lote) => {
    setLoteEntrada(lote);

    setFormEntrada((prev) => ({
      ...prev,
      precio_compra_lote: lote.precio_compra || "",
    }));
  };

  const handleEntradaChange = (e) => {
    const { name, value } = e.target;

    setFormEntrada((prev) => ({
      ...prev,
      [name]: value,
    }));
  };

  const limpiarEntrada = () => {
    setBusquedaEntrada("");
    setResultadosEntrada([]);
    setProductoEntrada(null);
    setLotesEntrada([]);
    setLoteEntrada(null);

    setFormEntrada({
      id_compra: "",
      cantidad_entrada: "",
      precio_compra_lote: "",
      fecha_compra: fechaActual(),
    });
  };

  const registrarEntrada = async (e) => {
    e.preventDefault();

    if (!productoEntrada?.id_producto) {
      mostrarToast("Selecciona un producto", "err");
      return;
    }

    const idCompra = Number(formEntrada.id_compra);
    const cantidad = Number(formEntrada.cantidad_entrada);
    const precio = Number(formEntrada.precio_compra_lote);

    if (!idCompra || idCompra <= 0) {
      mostrarToast("Ingresa el número de factura de compra", "err");
      return;
    }

    if (!cantidad || cantidad <= 0) {
      mostrarToast("La cantidad debe ser mayor a cero", "err");
      return;
    }

    if (!precio || precio <= 0) {
      mostrarToast("El precio de compra debe ser mayor a cero", "err");
      return;
    }

    if (!formEntrada.fecha_compra) {
      mostrarToast("Selecciona la fecha de ingreso", "err");
      return;
    }

    const body = {
      id_compra: idCompra,
      id_producto: Number(productoEntrada.id_producto),
      id_lote_seleccionado: loteEntrada?.id_lote ? Number(loteEntrada.id_lote) : null,
      cantidad_entrada: cantidad,
      precio_compra_lote: precio,
      fecha_compra: formEntrada.fecha_compra,
    };

    try {
      setLoadingEntrada(true);

      const response = await apiFetch(`/inventario/entrada`, {
        method: "POST",
        body: JSON.stringify(body)
      });

      let data = null;

      try {
        data = await response.json();
      } catch {
        data = null;
      }

      if (!response.ok || data?.success === false) {
        mostrarToast(
          data?.message || data?.error || "Error registrando entrada",
          "err"
        );
        return;
      }

      mostrarToast(data?.message || "Entrada registrada correctamente", "ok");
      limpiarEntrada();
      setLotesPorProducto({});
      await cargarInventario({ pageValue: page });
    } catch (error) {
      console.error("ERROR REGISTRANDO ENTRADA:", error);
      mostrarToast("No se pudo conectar con el servidor", "err");
    } finally {
      setLoadingEntrada(false);
    }
  };

  const handleProductoChange = (e) => {
    const { name, value } = e.target;

    setFormProducto((prev) => ({
      ...prev,
      [name]: value,
    }));
  };

  const limpiarProducto = () => {
    setFormProducto({
      nombre_producto: "",
      stock_inicial: "0",
      precio_compra_inicial: "",
    });
  };

  const crearProducto = async (e) => {
    e.preventDefault();

    const nombre = formProducto.nombre_producto.trim();
    const stockInicial = Number(formProducto.stock_inicial || 0);
    const precioInicial = Number(formProducto.precio_compra_inicial || 0);

    if (!nombre) {
      mostrarToast("Ingresa el nombre del producto", "err");
      return;
    }

    if (stockInicial < 0) {
      mostrarToast("El stock inicial no puede ser negativo", "err");
      return;
    }

    if (stockInicial > 0 && precioInicial <= 0) {
      mostrarToast("Si agregas stock inicial, debes indicar precio de compra", "err");
      return;
    }

    try {
      setLoadingProducto(true);

      const response = await apiFetch(`/inventario/producto`, {
        method: "POST",
        body: JSON.stringify({
          nombre_producto: nombre,
          stock_inicial: stockInicial,
          precio_compra_inicial: precioInicial,
        })
      });

      let data = null;

      try {
        data = await response.json();
      } catch {
        data = null;
      }

      if (!response.ok || data?.success === false) {
        mostrarToast(
          data?.message || data?.error || "Error creando producto",
          "err"
        );
        return;
      }

      mostrarToast(data?.message || "Producto creado correctamente", "ok");
      limpiarProducto();
      setModalProducto(false);
      await cargarInventario({ pageValue: 1 });
    } catch (error) {
      console.error("ERROR CREANDO PRODUCTO:", error);
      mostrarToast("No se pudo conectar con el servidor", "err");
    } finally {
      setLoadingProducto(false);
    }
  };

  return (
    <div className="inventario-pro-page">
      <section className="inventario-pro-head">
        <div>
          <h2>📦 Centro de Inventario</h2>
          <p>
            Controla productos, lotes, costos, entradas y stock desde una sola vista.
          </p>
        </div>

        <div className="inventario-pro-actions">
          <button
            type="button"
            className={vista === "inventario" ? "inv-tab active" : "inv-tab"}
            onClick={() => setVista("inventario")}
          >
            Inventario
          </button>

          <button
            type="button"
            className={vista === "entrada" ? "inv-tab active" : "inv-tab"}
            onClick={() => setVista("entrada")}
          >
            Registrar entrada
          </button>
          <button
            type="button"
            className={vista === "entrada-masiva" ? "inv-tab active" : "inv-tab"}
            onClick={() => setVista("entrada-masiva")}
          >
            Ingreso multiple
          </button>

          <button
            type="button"
            className="inv-main-action"
            onClick={() => setModalProducto(true)}
          >
            + Nuevo producto
          </button>
        </div>
      </section>

      <section className="inventario-pro-kpis">
        <article>
          <span>Productos</span>
          <strong>{kpis.totalProductos.toLocaleString("es-CO")}</strong>
        </article>

        <article>
          <span>Stock total</span>
          <strong>{kpis.stockTotal.toLocaleString("es-CO")} un.</strong>
        </article>

        <article>
          <span>Negativos</span>
          <strong>{kpis.productosNegativos.toLocaleString("es-CO")}</strong>
        </article>

        <article>
          <span>Valor estimado</span>
          <strong>{formatearMoneda(kpis.valorEstimado)}</strong>
        </article>
      </section>

      {vista === "entrada" && (
        <section className="inv-panel">
          <div className="inv-panel-header">
            <div>
              <h3>📥 Registrar entrada de inventario</h3>
              <p>
                Busca un producto, selecciona un lote existente si corresponde o crea
                un nuevo lote con el costo ingresado.
              </p>
            </div>
          </div>

          <form className="inv-form-body" onSubmit={registrarEntrada}>
            <div className="inv-form-grid">
              <div className="inv-form-item">
                <label>N° Factura de compra</label>
                <input
                  type="number"
                  name="id_compra"
                  value={formEntrada.id_compra}
                  onChange={handleEntradaChange}
                  placeholder="Ej: 10254"
                />
              </div>

              <div className="inv-form-item inv-search-wrap">
                <label>Buscar producto</label>
                <input
                  type="text"
                  value={busquedaEntrada}
                  onChange={(e) => buscarProductosEntrada(e.target.value)}
                  placeholder="Escribe el nombre del producto..."
                  autoComplete="off"
                />

                {resultadosEntrada.length > 0 && (
                  <ul className="inv-search-results">
                    {resultadosEntrada.map((item) => (
                      <li
                        key={item.id_producto}
                        onClick={() => seleccionarProductoEntrada(item)}
                      >
                        <span>{item.nombre}</span>
                        <small>{formatearMoneda(item.precio_compra || 0)}</small>
                      </li>
                    ))}
                  </ul>
                )}
              </div>

              {productoEntrada && (
                <div className="inv-selected-product inv-span-2">
                  Producto seleccionado: <strong>{productoEntrada.nombre}</strong>
                </div>
              )}

              {productoEntrada && (
                <div className="inv-lotes-section inv-span-2">
                  <div className="inv-lotes-head">
                    <div>
                      <h4>Lotes disponibles</h4>
                      <p>
                        Selecciona un lote si el costo coincide. Si no seleccionas
                        ninguno, el backend buscará por precio o creará uno nuevo.
                      </p>
                    </div>
                  </div>

                  {loadingLotesEntrada ? (
                    <p className="inv-empty">Cargando lotes...</p>
                  ) : lotesEntrada.length === 0 ? (
                    <p className="inv-empty">
                      Este producto todavía no tiene lotes. Se creará uno nuevo con
                      el precio ingresado.
                    </p>
                  ) : (
                    <div className="inv-lote-grid">
                      {lotesEntrada.map((lote) => {
                        const seleccionado =
                          loteEntrada &&
                          String(loteEntrada.id_lote) === String(lote.id_lote);

                        return (
                          <button
                            type="button"
                            key={lote.id_lote}
                            className={seleccionado ? "inv-lote-card selected" : "inv-lote-card"}
                            onClick={() => seleccionarLoteEntrada(lote)}
                          >
                            <strong>{formatearMoneda(lote.precio_compra || 0)}</strong>
                            <span className={claseStock(lote.cantidad_actual)}>
                              {Number(lote.cantidad_actual || 0).toLocaleString("es-CO")} un.
                            </span>
                            <small>Entrada: {lote.fecha_ingreso || "Sin fecha"}</small>
                          </button>
                        );
                      })}
                    </div>
                  )}
                </div>
              )}

              <div className="inv-form-item">
                <label>Cantidad que ingresa</label>
                <input
                  type="number"
                  step="0.01"
                  name="cantidad_entrada"
                  value={formEntrada.cantidad_entrada}
                  onChange={handleEntradaChange}
                  placeholder="0.00"
                />
              </div>

              <div className="inv-form-item">
                <label>Precio unitario / costo</label>
                <input
                  type="number"
                  step="0.01"
                  name="precio_compra_lote"
                  value={formEntrada.precio_compra_lote}
                  onChange={handleEntradaChange}
                  placeholder="$0"
                />
              </div>

              <div className="inv-form-item inv-span-2">
                <label>Fecha de ingreso</label>
                <input
                  type="date"
                  name="fecha_compra"
                  value={formEntrada.fecha_compra}
                  onChange={handleEntradaChange}
                />
              </div>

              <div className="inv-span-2 inv-form-actions">
                <button
                  type="button"
                  className="inv-secondary-btn"
                  onClick={limpiarEntrada}
                  disabled={loadingEntrada}
                >
                  Limpiar
                </button>

                <button
                  type="submit"
                  className="inv-primary-btn"
                  disabled={loadingEntrada}
                >
                  {loadingEntrada ? "Registrando..." : "Confirmar entrada"}
                </button>
              </div>
            </div>
          </form>
        </section>
      )}

      {vista === "entrada-masiva" && (
        <IngresoMasivoInventario
          mostrarToast={mostrarToast}
          formatearMoneda={formatearMoneda}
          onCompletado={async () => {
            setLotesPorProducto({});
            setProductoExpandido(null);
            await cargarInventario({ pageValue: 1 });
          }}
        />
      )}
      {vista === "inventario" && (
        <section className="inv-panel">
          <div className="inv-table-header">
            <div>
              <h3>📋 Inventario consolidado</h3>
              <p>
                Productos paginados con stock total, costo, estado y detalle de lotes.
              </p>
            </div>

            <button
              type="button"
              className="inv-secondary-btn"
              onClick={() => cargarInventario({ pageValue: page })}
              disabled={loadingInventario}
            >
              {loadingInventario ? "Actualizando..." : "Actualizar"}
            </button>
          </div>

          <form className="inv-toolbar" onSubmit={aplicarBusquedaTabla}>
            <div className="inv-toolbar-search">
              <label>Buscar producto</label>
              <input
                type="text"
                value={busquedaTabla}
                onChange={(e) => setBusquedaTabla(e.target.value)}
                placeholder="Buscar por nombre..."
              />
            </div>

            <div>
              <label>Estado</label>
              <select
                value={filtroStock}
                onChange={(e) => cambiarFiltroStock(e.target.value)}
              >
                <option value="all">Todos</option>
                <option value="positive">Con stock</option>
                <option value="zero">Sin stock</option>
                <option value="negative">Negativos</option>
              </select>
            </div>

            <div>
              <label>Mostrar</label>
              <select value={limit} onChange={(e) => cambiarLimit(e.target.value)}>
                <option value="10">10</option>
                <option value="25">25</option>
                <option value="50">50</option>
              </select>
            </div>

            <button type="submit" className="inv-primary-btn">
              Buscar
            </button>

            <button type="button" className="inv-secondary-btn" onClick={limpiarBusquedaTabla}>
              Limpiar
            </button>
          </form>

          <div className="inv-table-wrap">
            <table className="inv-table">
              <thead>
                <tr>
                  <th>ID</th>
                  <th>Producto</th>
                  <th>Stock total</th>
                  <th>Último costo</th>
                  <th>Lotes</th>
                  <th>Valor estimado</th>
                  <th>Estado</th>
                  <th>Acción</th>
                </tr>
              </thead>

              <tbody>
                {loadingInventario && productos.length === 0 ? (
                  <tr>
                    <td colSpan="8">Cargando inventario...</td>
                  </tr>
                ) : productos.length === 0 ? (
                  <tr>
                    <td colSpan="8">No hay productos para mostrar.</td>
                  </tr>
                ) : (
                  productos.map((producto) => {
                    const expandido = productoExpandido === producto.id_producto;
                    const lotes = lotesPorProducto[producto.id_producto] || [];

                    return (
                      <Fragment key={producto.id_producto}>
                        <tr>
                          <td className="td-id">#{producto.id_producto}</td>

                          <td className="td-producto">{producto.nombre}</td>

                          <td className={claseStock(producto.stock_total)}>
                            {Number(producto.stock_total || 0).toLocaleString("es-CO")} un.
                          </td>

                          <td className="td-money">
                            {formatearMoneda(producto.precio_compra || 0)}
                          </td>

                          <td>
                            <span className="inv-lotes-pill">
                              {Number(producto.total_lotes || 0)} lote
                              {Number(producto.total_lotes || 0) !== 1 ? "s" : ""}
                            </span>
                          </td>

                          <td className="td-money">
                            {formatearMoneda(producto.valor_estimado || 0)}
                          </td>

                          <td>
                            <span className={`inv-status ${claseStock(producto.stock_total)}`}>
                              {etiquetaStock(producto.stock_total)}
                            </span>
                          </td>

                          <td>
                            <button
                              type="button"
                              className="inv-link-btn"
                              onClick={() => toggleLotesProducto(producto)}
                            >
                              {expandido ? "Ocultar" : "Ver lotes"}
                            </button>
                          </td>
                        </tr>

                        {expandido && (
                          <tr>
                            <td colSpan="8" className="inv-lotes-row">
                              {loadingLotesTabla && lotes.length === 0 ? (
                                <p className="inv-empty">Cargando lotes...</p>
                              ) : lotes.length === 0 ? (
                                <p className="inv-empty">
                                  Este producto no tiene lotes registrados.
                                </p>
                              ) : (
                                <div className="inv-lotes-detail">
                                  {lotes.map((lote) => (
                                    <article key={lote.id_lote}>
                                      <div>
                                        <strong>Lote #{lote.id_lote}</strong>
                                        <span>Factura: {lote.id_compra || "N/A"}</span>
                                      </div>

                                      <div>
                                        <span>Entrada</span>
                                        <strong>{lote.fecha_ingreso || "Sin fecha"}</strong>
                                      </div>

                                      <div>
                                        <span>Costo</span>
                                        <strong>{formatearMoneda(lote.precio_compra || 0)}</strong>
                                      </div>

                                      <div>
                                        <span>Stock</span>
                                        <strong className={claseStock(lote.cantidad_actual)}>
                                          {Number(lote.cantidad_actual || 0).toLocaleString("es-CO")} un.
                                        </strong>
                                      </div>

                                      <div>
                                        <span>Valor</span>
                                        <strong>{formatearMoneda(lote.valor_lote || 0)}</strong>
                                      </div>
                                    </article>
                                  ))}
                                </div>
                              )}
                            </td>
                          </tr>
                        )}
                      </Fragment>
                    );
                  })
                )}
              </tbody>
            </table>
          </div>

          <div className="inv-pagination">
            <div>
              Mostrando página <strong>{page}</strong> de{" "}
              <strong>{totalPages}</strong> · {totalRows.toLocaleString("es-CO")} productos
            </div>

            <div className="inv-pagination-actions">
              <button
                type="button"
                className="inv-secondary-btn"
                disabled={page <= 1 || loadingInventario}
                onClick={() => {
                  setProductoExpandido(null);
                  setPage((prev) => Math.max(prev - 1, 1));
                }}
              >
                Anterior
              </button>

              <button
                type="button"
                className="inv-secondary-btn"
                disabled={page >= totalPages || loadingInventario}
                onClick={() => {
                  setProductoExpandido(null);
                  setPage((prev) => prev + 1);
                }}
              >
                Siguiente
              </button>
            </div>
          </div>
        </section>
      )}

      {modalProducto && (
        <div className="inv-modal-backdrop" onClick={() => setModalProducto(false)}>
          <div className="inv-modal" onClick={(e) => e.stopPropagation()}>
            <div className="inv-modal-header">
              <div>
                <h3>🆕 Crear producto</h3>
                <p>Registra un producto base y opcionalmente crea su lote inicial.</p>
              </div>

              <button type="button" onClick={() => setModalProducto(false)}>
                ✕
              </button>
            </div>

            <form className="inv-modal-body" onSubmit={crearProducto}>
              <div className="inv-form-item">
                <label>Nombre del producto</label>
                <input
                  type="text"
                  name="nombre_producto"
                  value={formProducto.nombre_producto}
                  onChange={handleProductoChange}
                  placeholder="Ej: MDF 2,5mm"
                />
              </div>

              <div className="inv-form-grid">
                <div className="inv-form-item">
                  <label>Stock inicial</label>
                  <input
                    type="number"
                    step="0.01"
                    name="stock_inicial"
                    value={formProducto.stock_inicial}
                    onChange={handleProductoChange}
                    placeholder="0"
                  />
                </div>

                <div className="inv-form-item">
                  <label>Precio compra</label>
                  <input
                    type="number"
                    step="0.01"
                    name="precio_compra_inicial"
                    value={formProducto.precio_compra_inicial}
                    onChange={handleProductoChange}
                    placeholder="0.00"
                  />
                </div>
              </div>

              <button
                type="submit"
                className="inv-primary-btn"
                disabled={loadingProducto}
              >
                {loadingProducto ? "Guardando..." : "Guardar producto"}
              </button>
            </form>
          </div>
        </div>
      )}

      {toast && (
        <div className="ventas-toast-wrap">
          <div className={`ventas-toast ventas-toast-${toast.tipo}`}>
            <span>
              {toast.tipo === "ok" ? "✓" : toast.tipo === "err" ? "✕" : "ℹ"}
            </span>
            <span>{toast.mensaje}</span>
          </div>
        </div>
      )}
    </div>
  );
}

export default Inventario;