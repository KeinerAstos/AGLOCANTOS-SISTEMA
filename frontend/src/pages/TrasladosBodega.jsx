import { useEffect, useMemo, useRef, useState } from "react";
import { apiFetch, getOperationalWarehouse } from "../api/client.js";

function today() {
  const date = new Date();
  const offset = date.getTimezoneOffset();
  return new Date(date.getTime() - offset * 60000).toISOString().slice(0, 10);
}

function number(value) {
  return Number(value || 0).toLocaleString("es-CO", {
    maximumFractionDigits: 2,
  });
}

function money(value) {
  return Number(value || 0).toLocaleString("es-CO", {
    style: "currency",
    currency: "COP",
    maximumFractionDigits: 0,
  });
}

function emptyLine() {
  return {
    key: `${Date.now()}-${Math.random()}`,
    query: "",
    id_producto: "",
    producto: "",
    resultados: [],
    buscando: false,
    lotes: [],
    id_lote: "",
    cantidad: "",
    stock: 0,
  };
}

async function readJson(response) {
  return response.json().catch(() => null);
}

function statusLabel(status) {
  const labels = {
    BORRADOR: "Borrador",
    ENVIADO: "En tránsito",
    RECIBIDO: "Recibido",
    CANCELADO: "Cancelado",
  };
  return labels[status] || status;
}

function TrasladosBodega() {
  const [tab, setTab] = useState("historial");
  const [bodegas, setBodegas] = useState([]);
  const [traslados, setTraslados] = useState([]);
  const [loading, setLoading] = useState(false);
  const [toast, setToast] = useState(null);
  const [detalle, setDetalle] = useState(null);
  const [detalleLoading, setDetalleLoading] = useState(false);

  const [filtros, setFiltros] = useState({
    q: "",
    estado: "",
    id_bodega: "",
    page: 1,
    totalPages: 1,
    totalRows: 0,
  });

  const operational = getOperationalWarehouse();
  const [form, setForm] = useState({
    id_bodega_origen: operational?.id_bodega
      ? String(operational.id_bodega)
      : "",
    id_bodega_destino: "",
    fecha_traslado: today(),
    observacion: "",
  });
  const [lineas, setLineas] = useState([emptyLine()]);
  const [guardando, setGuardando] = useState(false);
  const timers = useRef(new Map());

  const notify = (message, type = "ok") => {
    setToast({ message, type });
    window.setTimeout(() => setToast(null), 3500);
  };

  const cargarBodegas = async () => {
    const response = await apiFetch("/bodegas?activas=1");
    const data = await readJson(response);

    if (!response.ok || data?.success === false) {
      throw new Error(data?.message || "No se pudieron cargar las bodegas");
    }

    const items = Array.isArray(data?.items) ? data.items : [];
    setBodegas(items);

    setForm((current) => {
      const originExists = items.some(
        (item) => String(item.id_bodega) === String(current.id_bodega_origen)
      );
      const origin = originExists
        ? current.id_bodega_origen
        : String(items.find((item) => item.es_principal)?.id_bodega || items[0]?.id_bodega || "");
      const destinationExists = items.some(
        (item) => String(item.id_bodega) === String(current.id_bodega_destino)
      );
      const destination = destinationExists && current.id_bodega_destino !== origin
        ? current.id_bodega_destino
        : String(items.find((item) => String(item.id_bodega) !== origin)?.id_bodega || "");

      return {
        ...current,
        id_bodega_origen: origin,
        id_bodega_destino: destination,
      };
    });
  };

  const cargarTraslados = async (overrides = {}) => {
    const filters = { ...filtros, ...overrides };
    const params = new URLSearchParams({
      page: String(filters.page || 1),
      limit: "15",
    });

    if (filters.q.trim()) params.set("q", filters.q.trim());
    if (filters.estado) params.set("estado", filters.estado);
    if (filters.id_bodega) params.set("id_bodega", filters.id_bodega);

    const response = await apiFetch(`/traslados?${params.toString()}`);
    const data = await readJson(response);

    if (!response.ok || data?.success === false) {
      throw new Error(data?.message || "No se pudieron cargar los traslados");
    }

    setTraslados(Array.isArray(data?.items) ? data.items : []);
    setFiltros((current) => ({
      ...current,
      ...filters,
      page: Number(data?.page || 1),
      totalPages: Number(data?.totalPages || 1),
      totalRows: Number(data?.totalRows || 0),
    }));
  };

  const cargarInicial = async () => {
    try {
      setLoading(true);
      await Promise.all([cargarBodegas(), cargarTraslados({ page: 1 })]);
    } catch (error) {
      notify(error.message || "No se pudo cargar el módulo", "err");
    } finally {
      setLoading(false);
    }
  };

  useEffect(() => {
    cargarInicial(); // eslint-disable-line react-hooks/set-state-in-effect
    const pendientes = timers.current;          // copia para limpiar los mismos temporizadores al salir
    return () => {
      pendientes.forEach((timer) => window.clearTimeout(timer));
      pendientes.clear();
    };
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);

  const origen = useMemo(
    () => bodegas.find((item) => String(item.id_bodega) === String(form.id_bodega_origen)),
    [bodegas, form.id_bodega_origen]
  );

  const destino = useMemo(
    () => bodegas.find((item) => String(item.id_bodega) === String(form.id_bodega_destino)),
    [bodegas, form.id_bodega_destino]
  );

  const resumenLineas = useMemo(() => {
    const valid = lineas.filter(
      (item) => item.id_producto && item.id_lote && Number(item.cantidad) > 0
    );
    return {
      items: valid.length,
      unidades: valid.reduce((sum, item) => sum + Number(item.cantidad || 0), 0),
      valor: valid.reduce((sum, item) => {
        const lot = item.lotes.find((row) => String(row.id_lote) === String(item.id_lote));
        return sum + Number(item.cantidad || 0) * Number(lot?.precio_compra || 0);
      }, 0),
    };
  }, [lineas]);

  const actualizarLinea = (index, patch) => {
    setLineas((current) =>
      current.map((item, itemIndex) =>
        itemIndex === index ? { ...item, ...patch } : item
      )
    );
  };

  const buscarProductos = async (index, query) => {
    if (!form.id_bodega_origen || query.trim().length < 1) {
      actualizarLinea(index, { resultados: [], buscando: false });
      return;
    }

    actualizarLinea(index, { buscando: true });

    try {
      const params = new URLSearchParams({
        id_bodega: form.id_bodega_origen,
        q: query.trim(),
      });
      const response = await apiFetch(`/traslados/productos?${params.toString()}`);
      const data = await readJson(response);

      if (!response.ok || data?.success === false) {
        throw new Error(data?.message || "Error buscando productos");
      }

      actualizarLinea(index, {
        resultados: Array.isArray(data) ? data : [],
        buscando: false,
      });
    } catch (error) {
      actualizarLinea(index, { resultados: [], buscando: false });
      notify(error.message, "err");
    }
  };

  const cambiarBusqueda = (index, value) => {
    actualizarLinea(index, {
      query: value,
      id_producto: "",
      producto: "",
      resultados: [],
      lotes: [],
      id_lote: "",
      cantidad: "",
      stock: 0,
    });

    const previous = timers.current.get(index);
    if (previous) window.clearTimeout(previous);

    const timer = window.setTimeout(() => buscarProductos(index, value), 250);
    timers.current.set(index, timer);
  };

  const seleccionarProducto = async (index, product) => {
    actualizarLinea(index, {
      query: product.nombre,
      id_producto: product.id_producto,
      producto: product.nombre,
      resultados: [],
      buscando: true,
      lotes: [],
      id_lote: "",
      cantidad: "",
      stock: Number(product.stock || 0),
    });

    try {
      const response = await apiFetch(
        `/traslados/lotes/${product.id_producto}?id_bodega=${encodeURIComponent(
          form.id_bodega_origen
        )}`
      );
      const data = await readJson(response);

      if (!response.ok || data?.success === false) {
        throw new Error(data?.message || "No se pudieron cargar los lotes");
      }

      const lots = Array.isArray(data) ? data : [];
      actualizarLinea(index, {
        lotes: lots,
        id_lote: lots.length === 1 ? String(lots[0].id_lote) : "",
        stock: lots.length === 1
          ? Number(lots[0].cantidad_actual || 0)
          : Number(product.stock || 0),
        buscando: false,
      });
    } catch (error) {
      actualizarLinea(index, { lotes: [], buscando: false });
      notify(error.message, "err");
    }
  };

  const cambiarLote = (index, value) => {
    const line = lineas[index];
    const lot = line?.lotes.find((item) => String(item.id_lote) === String(value));
    actualizarLinea(index, {
      id_lote: value,
      stock: Number(lot?.cantidad_actual || 0),
      cantidad: "",
    });
  };

  const agregarLinea = () => setLineas((current) => [...current, emptyLine()]);

  const eliminarLinea = (index) => {
    setLineas((current) => {
      if (current.length === 1) return [emptyLine()];
      return current.filter((_, itemIndex) => itemIndex !== index);
    });
  };

  const cambiarOrigen = (value) => {
    setForm((current) => ({
      ...current,
      id_bodega_origen: value,
      id_bodega_destino:
        current.id_bodega_destino === value
          ? String(bodegas.find((item) => String(item.id_bodega) !== String(value))?.id_bodega || "")
          : current.id_bodega_destino,
    }));
    setLineas([emptyLine()]);
  };

  const guardarTraslado = async (event) => {
    event.preventDefault();

    if (!form.id_bodega_origen || !form.id_bodega_destino) {
      notify("Selecciona origen y destino", "err");
      return;
    }

    if (form.id_bodega_origen === form.id_bodega_destino) {
      notify("Origen y destino deben ser diferentes", "err");
      return;
    }

    const items = lineas
      .filter((item) => item.id_producto && item.id_lote && Number(item.cantidad) > 0)
      .map((item) => ({
        id_producto: Number(item.id_producto),
        id_lote: Number(item.id_lote),
        cantidad: Number(item.cantidad),
      }));

    if (items.length === 0) {
      notify("Agrega al menos un producto completo", "err");
      return;
    }

    for (const [index, line] of lineas.entries()) {
      if (!line.id_producto && !line.query.trim()) continue;
      if (!line.id_producto || !line.id_lote || Number(line.cantidad) <= 0) {
        notify(`Completa correctamente la fila ${index + 1}`, "err");
        return;
      }
      if (Number(line.cantidad) > Number(line.stock || 0)) {
        notify(
          `La fila ${index + 1} supera el stock disponible (${number(line.stock)})`,
          "err"
        );
        return;
      }
    }

    try {
      setGuardando(true);
      const response = await apiFetch("/traslados", {
        method: "POST",
        body: JSON.stringify({
          id_bodega_origen: Number(form.id_bodega_origen),
          id_bodega_destino: Number(form.id_bodega_destino),
          fecha_traslado: form.fecha_traslado,
          observacion: form.observacion,
          items,
        }),
      });
      const data = await readJson(response);

      if (!response.ok || data?.success === false) {
        throw new Error(data?.message || "No se pudo crear el traslado");
      }

      notify(data.message || "Traslado creado");
      setForm((current) => ({
        ...current,
        fecha_traslado: today(),
        observacion: "",
      }));
      setLineas([emptyLine()]);
      setTab("historial");
      await cargarTraslados({ page: 1 });
      if (data.id_traslado) await abrirDetalle(data.id_traslado);
    } catch (error) {
      notify(error.message, "err");
    } finally {
      setGuardando(false);
    }
  };

  const abrirDetalle = async (id) => {
    try {
      setDetalleLoading(true);
      const response = await apiFetch(`/traslados/${id}`);
      const data = await readJson(response);
      if (!response.ok || data?.success === false) {
        throw new Error(data?.message || "No se pudo abrir el traslado");
      }
      setDetalle(data.item);
    } catch (error) {
      notify(error.message, "err");
    } finally {
      setDetalleLoading(false);
    }
  };

  const ejecutarAccion = async (action) => {
    if (!detalle) return;

    let body = {};
    if (action === "enviar") {
      const responsable = window.prompt("Responsable que entrega la mercancía:", "");
      if (responsable === null) return;
      body = { responsable };
    } else if (action === "recibir") {
      const responsable = window.prompt("Responsable que recibe la mercancía:", "");
      if (responsable === null) return;
      body = { responsable };
    } else if (action === "cancelar") {
      const observacion = window.prompt("Motivo de la cancelación (mínimo 5 caracteres):", "");
      if (observacion === null) return;
      body = { observacion };
    }

    try {
      setDetalleLoading(true);
      const response = await apiFetch(`/traslados/${detalle.id_traslado}/${action}`, {
        method: "POST",
        body: JSON.stringify(body),
      });
      const data = await readJson(response);
      if (!response.ok || data?.success === false) {
        throw new Error(data?.message || "No se pudo completar la acción");
      }
      notify(data.message || "Acción completada");
      await Promise.all([
        cargarTraslados({ page: filtros.page }),
        abrirDetalle(detalle.id_traslado),
      ]);
    } catch (error) {
      notify(error.message, "err");
    } finally {
      setDetalleLoading(false);
    }
  };

  const filtrar = async (event) => {
    event.preventDefault();
    try {
      setLoading(true);
      await cargarTraslados({ page: 1 });
    } catch (error) {
      notify(error.message, "err");
    } finally {
      setLoading(false);
    }
  };

  const cambiarPagina = async (page) => {
    try {
      setLoading(true);
      await cargarTraslados({ page });
    } catch (error) {
      notify(error.message, "err");
    } finally {
      setLoading(false);
    }
  };

  return (
    <div className="warehouse-page transfer-page">
      <header className="warehouse-page-header">
        <div>
          <span className="warehouse-eyebrow">Movimiento entre sedes</span>
          <h2>Traslados de bodega</h2>
          <p>
            Prepara, envía y confirma la recepción de mercancía sin alterar el
            stock consolidado de la empresa.
          </p>
        </div>
        <button
          type="button"
          className="warehouse-primary-button"
          onClick={() => setTab("nuevo")}
        >
          + Nuevo traslado
        </button>
      </header>

      <nav className="warehouse-tabs">
        <button
          type="button"
          className={tab === "historial" ? "active" : ""}
          onClick={() => setTab("historial")}
        >
          Historial
        </button>
        <button
          type="button"
          className={tab === "nuevo" ? "active" : ""}
          onClick={() => setTab("nuevo")}
        >
          Preparar traslado
        </button>
      </nav>

      {loading && <div className="warehouse-loading">Actualizando información...</div>}

      {tab === "historial" && (
        <section className="warehouse-panel">
          <form className="warehouse-filter-bar" onSubmit={filtrar}>
            <label>
              Buscar
              <input
                value={filtros.q}
                onChange={(event) => setFiltros((current) => ({ ...current, q: event.target.value }))}
                placeholder="Código, origen o destino"
              />
            </label>
            <label>
              Estado
              <select
                value={filtros.estado}
                onChange={(event) => setFiltros((current) => ({ ...current, estado: event.target.value }))}
              >
                <option value="">Todos</option>
                <option value="BORRADOR">Borrador</option>
                <option value="ENVIADO">En tránsito</option>
                <option value="RECIBIDO">Recibido</option>
                <option value="CANCELADO">Cancelado</option>
              </select>
            </label>
            <label>
              Bodega
              <select
                value={filtros.id_bodega}
                onChange={(event) => setFiltros((current) => ({ ...current, id_bodega: event.target.value }))}
              >
                <option value="">Todas</option>
                {bodegas.map((item) => (
                  <option key={item.id_bodega} value={item.id_bodega}>{item.nombre}</option>
                ))}
              </select>
            </label>
            <button className="warehouse-secondary-button" type="submit">Aplicar</button>
          </form>

          <div className="warehouse-table-wrap">
            <table className="warehouse-table">
              <thead>
                <tr>
                  <th>Traslado</th>
                  <th>Fecha</th>
                  <th>Origen</th>
                  <th>Destino</th>
                  <th>Ítems</th>
                  <th>Unidades</th>
                  <th>Estado</th>
                  <th></th>
                </tr>
              </thead>
              <tbody>
                {traslados.length === 0 ? (
                  <tr><td colSpan="8" className="warehouse-empty">No hay traslados para los filtros seleccionados.</td></tr>
                ) : traslados.map((item) => (
                  <tr key={item.id_traslado}>
                    <td><strong>{item.codigo || `TR-${item.id_traslado}`}</strong></td>
                    <td>{item.fecha_traslado}</td>
                    <td>{item.bodega_origen}</td>
                    <td>{item.bodega_destino}</td>
                    <td>{number(item.items)}</td>
                    <td>{number(item.unidades)}</td>
                    <td><span className={`transfer-status status-${String(item.estado).toLowerCase()}`}>{statusLabel(item.estado)}</span></td>
                    <td><button type="button" className="warehouse-link-button" onClick={() => abrirDetalle(item.id_traslado)}>Ver detalle</button></td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>

          <div className="warehouse-pagination">
            <span>{number(filtros.totalRows)} traslados</span>
            <div>
              <button type="button" disabled={filtros.page <= 1} onClick={() => cambiarPagina(filtros.page - 1)}>Anterior</button>
              <strong>{filtros.page} / {filtros.totalPages}</strong>
              <button type="button" disabled={filtros.page >= filtros.totalPages} onClick={() => cambiarPagina(filtros.page + 1)}>Siguiente</button>
            </div>
          </div>
        </section>
      )}

      {tab === "nuevo" && (
        <form className="warehouse-panel transfer-form" onSubmit={guardarTraslado}>
          <div className="transfer-head-grid">
            <label>
              Bodega de origen
              <select value={form.id_bodega_origen} onChange={(event) => cambiarOrigen(event.target.value)} required>
                <option value="">Seleccionar</option>
                {bodegas.map((item) => <option key={item.id_bodega} value={item.id_bodega}>{item.nombre}</option>)}
              </select>
            </label>
            <label>
              Bodega de destino
              <select value={form.id_bodega_destino} onChange={(event) => setForm((current) => ({ ...current, id_bodega_destino: event.target.value }))} required>
                <option value="">Seleccionar</option>
                {bodegas.filter((item) => String(item.id_bodega) !== String(form.id_bodega_origen)).map((item) => <option key={item.id_bodega} value={item.id_bodega}>{item.nombre}</option>)}
              </select>
            </label>
            <label>
              Fecha
              <input type="date" value={form.fecha_traslado} onChange={(event) => setForm((current) => ({ ...current, fecha_traslado: event.target.value }))} required />
            </label>
          </div>

          <label className="transfer-observation">
            Observación
            <textarea value={form.observacion} onChange={(event) => setForm((current) => ({ ...current, observacion: event.target.value }))} placeholder="Motivo, vehículo, persona encargada o información adicional" rows="2" />
          </label>

          <div className="transfer-route-banner">
            <div><span>Origen</span><strong>{origen?.nombre || "Sin seleccionar"}</strong></div>
            <b>→</b>
            <div><span>Destino</span><strong>{destino?.nombre || "Sin seleccionar"}</strong></div>
          </div>

          <div className="warehouse-table-wrap transfer-editor-wrap">
            <table className="warehouse-table transfer-editor-table">
              <thead>
                <tr>
                  <th>#</th>
                  <th>Producto</th>
                  <th>Lote disponible</th>
                  <th>Stock</th>
                  <th>Cantidad</th>
                  <th>Valor aprox.</th>
                  <th></th>
                </tr>
              </thead>
              <tbody>
                {lineas.map((line, index) => {
                  const selectedLot = line.lotes.find((item) => String(item.id_lote) === String(line.id_lote));
                  const subtotal = Number(line.cantidad || 0) * Number(selectedLot?.precio_compra || 0);
                  return (
                    <tr key={line.key}>
                      <td>{index + 1}</td>
                      <td className="transfer-product-cell">
                        <input
                          value={line.query}
                          onChange={(event) => cambiarBusqueda(index, event.target.value)}
                          placeholder="Escribe el producto"
                          autoComplete="off"
                        />
                        {line.buscando && <small>Buscando...</small>}
                        {line.resultados.length > 0 && (
                          <div className="transfer-search-results">
                            {line.resultados.map((product) => (
                              <button type="button" key={product.id_producto} onClick={() => seleccionarProducto(index, product)}>
                                <strong>{product.nombre}</strong>
                                <span>{number(product.stock)} disponibles · {product.lotes_disponibles} lotes</span>
                              </button>
                            ))}
                          </div>
                        )}
                      </td>
                      <td>
                        <select value={line.id_lote} onChange={(event) => cambiarLote(index, event.target.value)} disabled={!line.id_producto || line.lotes.length === 0}>
                          <option value="">Seleccionar lote</option>
                          {line.lotes.map((lot) => (
                            <option key={lot.id_lote} value={lot.id_lote}>
                              Lote #{lot.id_lote} · {number(lot.cantidad_actual)} disp. · {money(lot.precio_compra)}
                            </option>
                          ))}
                        </select>
                      </td>
                      <td><strong>{number(line.id_lote ? line.stock : 0)}</strong></td>
                      <td>
                        <input
                          type="number"
                          min="0.01"
                          step="0.01"
                          max={line.stock || undefined}
                          value={line.cantidad}
                          onChange={(event) => actualizarLinea(index, { cantidad: event.target.value })}
                          disabled={!line.id_lote}
                          placeholder="0"
                        />
                      </td>
                      <td>{money(subtotal)}</td>
                      <td><button type="button" className="warehouse-icon-button danger" onClick={() => eliminarLinea(index)} aria-label="Eliminar fila">×</button></td>
                    </tr>
                  );
                })}
              </tbody>
            </table>
          </div>

          <div className="transfer-form-footer">
            <button type="button" className="warehouse-secondary-button" onClick={agregarLinea}>+ Agregar fila</button>
            <div className="transfer-summary">
              <span><b>{resumenLineas.items}</b> productos</span>
              <span><b>{number(resumenLineas.unidades)}</b> unidades</span>
              <span><b>{money(resumenLineas.valor)}</b> valor aproximado</span>
            </div>
            <button type="submit" className="warehouse-primary-button" disabled={guardando}>
              {guardando ? "Guardando..." : "Guardar como borrador"}
            </button>
          </div>
        </form>
      )}

      {(detalle || detalleLoading) && (
        <div className="warehouse-modal-backdrop" onMouseDown={() => !detalleLoading && setDetalle(null)}>
          <section className="warehouse-modal transfer-detail-modal" onMouseDown={(event) => event.stopPropagation()}>
            <button type="button" className="warehouse-modal-close" onClick={() => setDetalle(null)}>×</button>
            {detalleLoading && !detalle ? (
              <div className="warehouse-loading">Cargando traslado...</div>
            ) : detalle && (
              <>
                <header className="transfer-detail-header">
                  <div>
                    <span className="warehouse-eyebrow">{detalle.codigo}</span>
                    <h3>{detalle.bodega_origen} → {detalle.bodega_destino}</h3>
                    <p>Creado el {detalle.fecha_creacion} · Fecha programada {detalle.fecha_traslado}</p>
                  </div>
                  <span className={`transfer-status status-${String(detalle.estado).toLowerCase()}`}>{statusLabel(detalle.estado)}</span>
                </header>

                <div className="transfer-detail-meta">
                  <div><span>Envío</span><strong>{detalle.fecha_envio || "Pendiente"}</strong><small>{detalle.responsable_envio || "Sin responsable"}</small></div>
                  <div><span>Recepción</span><strong>{detalle.fecha_recepcion || "Pendiente"}</strong><small>{detalle.responsable_recibo || "Sin responsable"}</small></div>
                  <div><span>Observación</span><strong>{detalle.observacion || "Sin observación"}</strong></div>
                </div>

                <div className="warehouse-table-wrap">
                  <table className="warehouse-table">
                    <thead><tr><th>Producto</th><th>Lote</th><th>Cantidad</th><th>Stock origen actual</th><th>Stock destino actual</th><th>Costo</th></tr></thead>
                    <tbody>
                      {detalle.detalles?.map((item) => (
                        <tr key={item.id_detalle}>
                          <td>{item.producto}</td>
                          <td>#{item.id_lote}</td>
                          <td>{number(item.cantidad)}</td>
                          <td>{number(item.stock_origen_actual)}</td>
                          <td>{number(item.stock_destino_actual)}</td>
                          <td>{money(item.precio_compra)}</td>
                        </tr>
                      ))}
                    </tbody>
                  </table>
                </div>

                <footer className="warehouse-modal-actions">
                  {detalle.estado === "BORRADOR" && (
                    <button type="button" className="warehouse-primary-button" disabled={detalleLoading} onClick={() => ejecutarAccion("enviar")}>Confirmar envío</button>
                  )}
                  {detalle.estado === "ENVIADO" && (
                    <button type="button" className="warehouse-primary-button" disabled={detalleLoading} onClick={() => ejecutarAccion("recibir")}>Confirmar recepción</button>
                  )}
                  {["BORRADOR", "ENVIADO"].includes(detalle.estado) && (
                    <button type="button" className="warehouse-danger-button" disabled={detalleLoading} onClick={() => ejecutarAccion("cancelar")}>Cancelar traslado</button>
                  )}
                  <button type="button" className="warehouse-secondary-button" onClick={() => setDetalle(null)}>Cerrar</button>
                </footer>
              </>
            )}
          </section>
        </div>
      )}

      {toast && <div className={`warehouse-toast ${toast.type}`}>{toast.message}</div>}
    </div>
  );
}

export default TrasladosBodega;
