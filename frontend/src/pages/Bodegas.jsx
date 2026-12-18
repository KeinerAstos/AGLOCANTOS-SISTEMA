import { useEffect, useMemo, useState } from "react";
import { apiFetch } from "../api/client.js";

const emptyWarehouse = {
  id_bodega: null,
  codigo: "",
  nombre: "",
  direccion: "",
  telefono: "",
  responsable: "",
  activa: true,
};

function money(value) {
  return Number(value || 0).toLocaleString("es-CO", {
    style: "currency",
    currency: "COP",
    maximumFractionDigits: 0,
  });
}

function number(value) {
  return Number(value || 0).toLocaleString("es-CO", {
    maximumFractionDigits: 2,
  });
}

async function readJson(response) {
  return response.json().catch(() => null);
}

function Bodegas() {
  const [tab, setTab] = useState("resumen");
  const [resumen, setResumen] = useState(null);
  const [bodegas, setBodegas] = useState([]);
  const [inventario, setInventario] = useState([]);
  const [movimientos, setMovimientos] = useState([]);
  const [loading, setLoading] = useState(false);
  const [toast, setToast] = useState(null);

  const [filtrosInventario, setFiltrosInventario] = useState({
    id_bodega: "",
    q: "",
    stock: "all",
    page: 1,
    totalPages: 1,
    totalRows: 0,
  });

  const [filtrosMovimientos, setFiltrosMovimientos] = useState({
    id_bodega: "",
    tipo: "",
    page: 1,
    totalPages: 1,
    totalRows: 0,
  });

  const [modalBodega, setModalBodega] = useState(false);
  const [formBodega, setFormBodega] = useState(emptyWarehouse);
  const [guardandoBodega, setGuardandoBodega] = useState(false);

  const [ajuste, setAjuste] = useState(null);
  const [cantidadAjuste, setCantidadAjuste] = useState("");
  const [motivoAjuste, setMotivoAjuste] = useState("");
  const [guardandoAjuste, setGuardandoAjuste] = useState(false);

  const notify = (message, type = "ok") => {
    setToast({ message, type });
    window.setTimeout(() => setToast(null), 3500);
  };

  const cargarBodegas = async () => {
    const response = await apiFetch("/bodegas");
    const data = await readJson(response);

    if (!response.ok || data?.success === false) {
      throw new Error(data?.message || "Error cargando bodegas");
    }

    setBodegas(Array.isArray(data.items) ? data.items : []);
  };

  const cargarResumen = async () => {
    const response = await apiFetch("/bodegas/resumen");
    const data = await readJson(response);

    if (!response.ok || data?.success === false) {
      throw new Error(data?.message || "Error cargando resumen");
    }

    setResumen(data);
  };

  const cargarInventario = async (overrides = {}) => {
    const filters = { ...filtrosInventario, ...overrides };
    const params = new URLSearchParams({
      page: String(filters.page || 1),
      limit: "20",
      stock: filters.stock || "all",
    });

    if (filters.id_bodega) {
      params.set("id_bodega", String(filters.id_bodega));
    }

    if (filters.q.trim()) {
      params.set("q", filters.q.trim());
    }

    const response = await apiFetch(
      `/bodegas/inventario?${params.toString()}`
    );
    const data = await readJson(response);

    if (!response.ok || data?.success === false) {
      throw new Error(data?.message || "Error cargando inventario");
    }

    setInventario(Array.isArray(data.items) ? data.items : []);
    setFiltrosInventario((current) => ({
      ...current,
      ...filters,
      page: Number(data.page || 1),
      totalPages: Number(data.totalPages || 1),
      totalRows: Number(data.totalRows || 0),
    }));
  };

  const cargarMovimientos = async (overrides = {}) => {
    const filters = { ...filtrosMovimientos, ...overrides };
    const params = new URLSearchParams({
      page: String(filters.page || 1),
      limit: "25",
    });

    if (filters.id_bodega) {
      params.set("id_bodega", String(filters.id_bodega));
    }

    if (filters.tipo) {
      params.set("tipo", filters.tipo);
    }

    const response = await apiFetch(
      `/bodegas/movimientos?${params.toString()}`
    );
    const data = await readJson(response);

    if (!response.ok || data?.success === false) {
      throw new Error(data?.message || "Error cargando movimientos");
    }

    setMovimientos(Array.isArray(data.items) ? data.items : []);
    setFiltrosMovimientos((current) => ({
      ...current,
      ...filters,
      page: Number(data.page || 1),
      totalPages: Number(data.totalPages || 1),
      totalRows: Number(data.totalRows || 0),
    }));
  };

  const cargarTodo = async () => {
    try {
      setLoading(true);
      await Promise.all([
        cargarBodegas(),
        cargarResumen(),
        cargarInventario({ page: 1 }),
        cargarMovimientos({ page: 1 }),
      ]);
    } catch (error) {
      notify(error.message || "No se pudo cargar el módulo", "err");
    } finally {
      setLoading(false);
    }
  };

  // carga inicial de datos al abrir la pantalla (la función marca "cargando" antes de pedir)
  useEffect(() => {
    cargarTodo(); // eslint-disable-line react-hooks/set-state-in-effect
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);

  const total = resumen?.total || {};
  const warehouses = resumen?.bodegas || [];

  const selectedInventoryWarehouse = useMemo(
    () =>
      bodegas.find(
        (item) =>
          String(item.id_bodega) ===
          String(filtrosInventario.id_bodega)
      ),
    [bodegas, filtrosInventario.id_bodega]
  );

  const abrirNuevaBodega = () => {
    setFormBodega(emptyWarehouse);
    setModalBodega(true);
  };

  const abrirEditarBodega = (item) => {
    setFormBodega({
      id_bodega: item.id_bodega,
      codigo: item.codigo || "",
      nombre: item.nombre || "",
      direccion: item.direccion || "",
      telefono: item.telefono || "",
      responsable: item.responsable || "",
      activa: Boolean(item.activa),
      es_principal: Boolean(item.es_principal),
    });
    setModalBodega(true);
  };

  const guardarBodega = async (event) => {
    event.preventDefault();

    if (!formBodega.codigo.trim() || !formBodega.nombre.trim()) {
      notify("Código y nombre son obligatorios", "err");
      return;
    }

    try {
      setGuardandoBodega(true);

      const editing = Boolean(formBodega.id_bodega);
      const response = await apiFetch(
        editing
          ? `/bodegas/${formBodega.id_bodega}`
          : "/bodegas",
        {
          method: editing ? "PUT" : "POST",
          body: JSON.stringify(formBodega),
        }
      );

      const data = await readJson(response);

      if (!response.ok || data?.success === false) {
        throw new Error(data?.message || "No se pudo guardar la bodega");
      }

      notify(data.message || "Bodega guardada");
      setModalBodega(false);
      await Promise.all([cargarBodegas(), cargarResumen()]);
    } catch (error) {
      notify(error.message, "err");
    } finally {
      setGuardandoBodega(false);
    }
  };

  const abrirAjuste = (item) => {
    setAjuste(item);
    setCantidadAjuste(String(item.cantidad_actual ?? 0));
    setMotivoAjuste("");
  };

  const guardarAjuste = async (event) => {
    event.preventDefault();

    if (!ajuste) return;

    try {
      setGuardandoAjuste(true);

      const response = await apiFetch("/bodegas/ajustes", {
        method: "POST",
        body: JSON.stringify({
          id_bodega: ajuste.id_bodega,
          id_lote: ajuste.id_lote,
          cantidad_objetivo: Number(cantidadAjuste),
          observacion: motivoAjuste,
        }),
      });

      const data = await readJson(response);

      if (!response.ok || data?.success === false) {
        throw new Error(data?.message || "No se pudo ajustar el stock");
      }

      notify(
        `${data.message} Diferencia: ${number(data.diferencia)} unidades.`
      );
      setAjuste(null);

      await Promise.all([
        cargarInventario({ page: filtrosInventario.page }),
        cargarResumen(),
        cargarMovimientos({ page: 1 }),
      ]);
    } catch (error) {
      notify(error.message, "err");
    } finally {
      setGuardandoAjuste(false);
    }
  };

  const ejecutarFiltroInventario = async (event) => {
    event.preventDefault();
    try {
      setLoading(true);
      await cargarInventario({ page: 1 });
    } catch (error) {
      notify(error.message, "err");
    } finally {
      setLoading(false);
    }
  };

  const cambiarPaginaInventario = async (page) => {
    try {
      setLoading(true);
      await cargarInventario({ page });
    } catch (error) {
      notify(error.message, "err");
    } finally {
      setLoading(false);
    }
  };

  const cambiarPaginaMovimientos = async (page) => {
    try {
      setLoading(true);
      await cargarMovimientos({ page });
    } catch (error) {
      notify(error.message, "err");
    } finally {
      setLoading(false);
    }
  };

  return (
    <div className="warehouse-page">
      <header className="warehouse-page-header">
        <div>
          <span className="warehouse-eyebrow">Control multisede</span>
          <h2>Bodegas e inventario físico</h2>
          <p>
            Consulta el stock consolidado, compara ubicaciones, revisa
            movimientos y corrige diferencias con trazabilidad.
          </p>
        </div>

        <button
          type="button"
          className="warehouse-primary-button"
          onClick={abrirNuevaBodega}
        >
          + Nueva bodega
        </button>
      </header>

      <nav className="warehouse-tabs">
        {[
          ["resumen", "Resumen"],
          ["inventario", "Inventario por bodega"],
          ["movimientos", "Movimientos"],
          ["configuracion", "Configuración"],
        ].map(([value, label]) => (
          <button
            type="button"
            key={value}
            className={tab === value ? "active" : ""}
            onClick={() => setTab(value)}
          >
            {label}
          </button>
        ))}
      </nav>

      {loading && (
        <div className="warehouse-loading">Actualizando información...</div>
      )}

      {tab === "resumen" && (
        <>
          <section className="warehouse-kpi-grid">
            <article>
              <span>Stock consolidado</span>
              <strong>{number(total.stock_consolidado)}</strong>
              <small>Unidades en todas las bodegas</small>
            </article>
            <article>
              <span>Valor consolidado</span>
              <strong>{money(total.valor_consolidado)}</strong>
              <small>Calculado con costo de cada lote</small>
            </article>
            <article>
              <span>En tránsito</span>
              <strong>{number(total.unidades_en_transito)}</strong>
              <small>
                {number(total.traslados_en_transito)} traslados enviados
              </small>
            </article>
            <article className={total.lotes_con_diferencia ? "danger" : ""}>
              <span>Consistencia</span>
              <strong>{number(total.lotes_con_diferencia)}</strong>
              <small>Lotes con diferencia frente al consolidado</small>
            </article>
          </section>

          <section className="warehouse-card-grid">
            {warehouses.map((item) => (
              <article
                className={`warehouse-location-card ${
                  item.es_principal ? "principal" : ""
                }`}
                key={item.id_bodega}
              >
                <div className="warehouse-location-head">
                  <div>
                    <span>{item.codigo}</span>
                    <h3>{item.nombre}</h3>
                  </div>
                  <span className={item.activa ? "status-ok" : "status-off"}>
                    {item.activa ? "Activa" : "Inactiva"}
                  </span>
                </div>

                <div className="warehouse-location-metrics">
                  <div>
                    <span>Unidades</span>
                    <strong>{number(item.unidades)}</strong>
                  </div>
                  <div>
                    <span>Productos</span>
                    <strong>{number(item.productos)}</strong>
                  </div>
                  <div>
                    <span>Valor</span>
                    <strong>{money(item.valor)}</strong>
                  </div>
                  <div>
                    <span>Saldos negativos</span>
                    <strong>{number(item.negativos)}</strong>
                  </div>
                </div>

                <button
                  type="button"
                  className="warehouse-link-button"
                  onClick={() => {
                    setFiltrosInventario((current) => ({
                      ...current,
                      id_bodega: String(item.id_bodega),
                      page: 1,
                    }));
                    setTab("inventario");
                    window.setTimeout(
                      () =>
                        cargarInventario({
                          id_bodega: String(item.id_bodega),
                          page: 1,
                        }),
                      0
                    );
                  }}
                >
                  Ver inventario de esta bodega
                </button>
              </article>
            ))}
          </section>

          {Number(total.lotes_negativos || 0) > 0 && (
            <section className="warehouse-warning">
              <strong>Saldo histórico pendiente de revisión</strong>
              <p>
                La bodega principal heredó {number(total.lotes_negativos)} lotes
                negativos. No fueron alterados durante la migración. Usa el
                ajuste manual únicamente después de verificar el inventario
                físico.
              </p>
            </section>
          )}
        </>
      )}

      {tab === "inventario" && (
        <section className="warehouse-panel">
          <div className="warehouse-panel-head">
            <div>
              <h3>Inventario físico por lote</h3>
              <p>
                {selectedInventoryWarehouse
                  ? `Visualizando ${selectedInventoryWarehouse.nombre}`
                  : "Visualizando todas las bodegas"}
              </p>
            </div>
          </div>

          <form
            className="warehouse-filter-bar"
            onSubmit={ejecutarFiltroInventario}
          >
            <select
              value={filtrosInventario.id_bodega}
              onChange={(event) =>
                setFiltrosInventario((current) => ({
                  ...current,
                  id_bodega: event.target.value,
                }))
              }
            >
              <option value="">Todas las bodegas</option>
              {bodegas.map((item) => (
                <option key={item.id_bodega} value={item.id_bodega}>
                  {item.nombre}
                </option>
              ))}
            </select>

            <input
              type="search"
              value={filtrosInventario.q}
              onChange={(event) =>
                setFiltrosInventario((current) => ({
                  ...current,
                  q: event.target.value,
                }))
              }
              placeholder="Producto, ID o lote..."
            />

            <select
              value={filtrosInventario.stock}
              onChange={(event) =>
                setFiltrosInventario((current) => ({
                  ...current,
                  stock: event.target.value,
                }))
              }
            >
              <option value="all">Todos los saldos</option>
              <option value="positive">Stock positivo</option>
              <option value="zero">En cero</option>
              <option value="negative">Negativo</option>
            </select>

            <button type="submit">Aplicar filtros</button>
          </form>

          <div className="warehouse-table-wrap">
            <table className="warehouse-table">
              <thead>
                <tr>
                  <th>Bodega</th>
                  <th>Producto</th>
                  <th>Lote</th>
                  <th>Factura</th>
                  <th>Ubicación</th>
                  <th>Stock físico</th>
                  <th>Total lote</th>
                  <th>Costo</th>
                  <th>Valor</th>
                  <th></th>
                </tr>
              </thead>
              <tbody>
                {inventario.length === 0 ? (
                  <tr>
                    <td colSpan="10" className="warehouse-empty">
                      No hay existencias para los filtros seleccionados.
                    </td>
                  </tr>
                ) : (
                  inventario.map((item) => (
                    <tr key={item.id_existencia}>
                      <td>
                        <strong>{item.bodega_nombre}</strong>
                        <small>{item.bodega_codigo}</small>
                      </td>
                      <td>
                        <strong>{item.producto}</strong>
                        <small>Producto #{item.id_producto}</small>
                      </td>
                      <td>#{item.id_lote}</td>
                      <td>{item.id_compra || "N/A"}</td>
                      <td>{item.ubicacion || "Sin asignar"}</td>
                      <td
                        className={
                          Number(item.cantidad_actual) < 0
                            ? "warehouse-negative"
                            : ""
                        }
                      >
                        {number(item.cantidad_actual)}
                        {item.saldo_historico && (
                          <small>Saldo heredado</small>
                        )}
                      </td>
                      <td>{number(item.stock_consolidado_lote)}</td>
                      <td>{money(item.precio_compra)}</td>
                      <td>{money(item.valor)}</td>
                      <td>
                        <button
                          type="button"
                          className="warehouse-small-button"
                          onClick={() => abrirAjuste(item)}
                        >
                          Ajustar
                        </button>
                      </td>
                    </tr>
                  ))
                )}
              </tbody>
            </table>
          </div>

          <div className="warehouse-pagination">
            <span>
              {number(filtrosInventario.totalRows)} registros · Página{" "}
              {filtrosInventario.page} de {filtrosInventario.totalPages}
            </span>
            <div>
              <button
                type="button"
                disabled={filtrosInventario.page <= 1}
                onClick={() =>
                  cambiarPaginaInventario(filtrosInventario.page - 1)
                }
              >
                Anterior
              </button>
              <button
                type="button"
                disabled={
                  filtrosInventario.page >= filtrosInventario.totalPages
                }
                onClick={() =>
                  cambiarPaginaInventario(filtrosInventario.page + 1)
                }
              >
                Siguiente
              </button>
            </div>
          </div>
        </section>
      )}

      {tab === "movimientos" && (
        <section className="warehouse-panel">
          <div className="warehouse-panel-head">
            <div>
              <h3>Bitácora de movimientos</h3>
              <p>
                Entradas, ventas, créditos, traslados, anulaciones y ajustes.
              </p>
            </div>
          </div>

          <div className="warehouse-filter-bar">
            <select
              value={filtrosMovimientos.id_bodega}
              onChange={async (event) => {
                const value = event.target.value;
                setFiltrosMovimientos((current) => ({
                  ...current,
                  id_bodega: value,
                  page: 1,
                }));
                await cargarMovimientos({
                  id_bodega: value,
                  page: 1,
                });
              }}
            >
              <option value="">Todas las bodegas</option>
              {bodegas.map((item) => (
                <option key={item.id_bodega} value={item.id_bodega}>
                  {item.nombre}
                </option>
              ))}
            </select>

            <select
              value={filtrosMovimientos.tipo}
              onChange={async (event) => {
                const value = event.target.value;
                setFiltrosMovimientos((current) => ({
                  ...current,
                  tipo: value,
                  page: 1,
                }));
                await cargarMovimientos({
                  tipo: value,
                  page: 1,
                });
              }}
            >
              <option value="">Todos los movimientos</option>
              <option value="ENTRADA">Entradas</option>
              <option value="VENTA_RAPIDA">Ventas rápidas</option>
              <option value="VENTA_FACTURADA">Ventas facturadas</option>
              <option value="VENTA_CREDITO">Ventas a crédito</option>
              <option value="TRASLADO_SALIDA">Traslados enviados</option>
              <option value="TRASLADO_ENTRADA">Traslados recibidos</option>
              <option value="AJUSTE">Ajustes</option>
            </select>
          </div>

          <div className="warehouse-table-wrap">
            <table className="warehouse-table">
              <thead>
                <tr>
                  <th>Fecha</th>
                  <th>Tipo</th>
                  <th>Producto</th>
                  <th>Lote</th>
                  <th>Origen</th>
                  <th>Destino</th>
                  <th>Cantidad</th>
                  <th>Referencia</th>
                  <th>Saldo</th>
                </tr>
              </thead>
              <tbody>
                {movimientos.length === 0 ? (
                  <tr>
                    <td colSpan="9" className="warehouse-empty">
                      No hay movimientos para mostrar.
                    </td>
                  </tr>
                ) : (
                  movimientos.map((item) => (
                    <tr key={item.id_movimiento}>
                      <td>{item.fecha_movimiento}</td>
                      <td>
                        <span className="warehouse-movement-type">
                          {item.tipo}
                        </span>
                      </td>
                      <td>{item.producto}</td>
                      <td>#{item.id_lote}</td>
                      <td>{item.bodega_origen || "—"}</td>
                      <td>{item.bodega_destino || "—"}</td>
                      <td>{number(item.cantidad)}</td>
                      <td>
                        {item.referencia_tipo || "—"}
                        {item.referencia_id
                          ? ` · ${item.referencia_id}`
                          : ""}
                      </td>
                      <td>
                        {item.saldo_resultante == null
                          ? "—"
                          : number(item.saldo_resultante)}
                      </td>
                    </tr>
                  ))
                )}
              </tbody>
            </table>
          </div>

          <div className="warehouse-pagination">
            <span>
              {number(filtrosMovimientos.totalRows)} movimientos · Página{" "}
              {filtrosMovimientos.page} de{" "}
              {filtrosMovimientos.totalPages}
            </span>
            <div>
              <button
                type="button"
                disabled={filtrosMovimientos.page <= 1}
                onClick={() =>
                  cambiarPaginaMovimientos(
                    filtrosMovimientos.page - 1
                  )
                }
              >
                Anterior
              </button>
              <button
                type="button"
                disabled={
                  filtrosMovimientos.page >=
                  filtrosMovimientos.totalPages
                }
                onClick={() =>
                  cambiarPaginaMovimientos(
                    filtrosMovimientos.page + 1
                  )
                }
              >
                Siguiente
              </button>
            </div>
          </div>
        </section>
      )}

      {tab === "configuracion" && (
        <section className="warehouse-panel">
          <div className="warehouse-panel-head">
            <div>
              <h3>Configuración de ubicaciones</h3>
              <p>
                Cambia el nombre, dirección, responsable y estado de cada
                bodega.
              </p>
            </div>
            <button
              type="button"
              className="warehouse-primary-button"
              onClick={abrirNuevaBodega}
            >
              + Agregar ubicación
            </button>
          </div>

          <div className="warehouse-config-list">
            {bodegas.map((item) => (
              <article key={item.id_bodega}>
                <div>
                  <span>{item.codigo}</span>
                  <h3>{item.nombre}</h3>
                  <p>{item.direccion || "Dirección no registrada"}</p>
                  <small>
                    Responsable: {item.responsable || "Sin asignar"}
                  </small>
                </div>
                <div>
                  <span className={item.activa ? "status-ok" : "status-off"}>
                    {item.activa ? "Activa" : "Inactiva"}
                  </span>
                  {item.es_principal && <span>Principal</span>}
                  <button
                    type="button"
                    onClick={() => abrirEditarBodega(item)}
                  >
                    Editar
                  </button>
                </div>
              </article>
            ))}
          </div>
        </section>
      )}

      {modalBodega && (
        <div
          className="warehouse-modal-backdrop"
          onClick={() => setModalBodega(false)}
        >
          <form
            className="warehouse-modal"
            onSubmit={guardarBodega}
            onClick={(event) => event.stopPropagation()}
          >
            <header className="warehouse-modal-head">
              <div>
                <h3>
                  {formBodega.id_bodega
                    ? "Editar bodega"
                    : "Nueva bodega"}
                </h3>
                <p>La bodega principal no puede desactivarse.</p>
              </div>
              <button
                type="button"
                className="warehouse-modal-close"
                onClick={() => setModalBodega(false)}
              >
                ×
              </button>
            </header>

            <div className="warehouse-form-grid">
              <label>
                Código
                <input
                  value={formBodega.codigo}
                  onChange={(event) =>
                    setFormBodega((current) => ({
                      ...current,
                      codigo: event.target.value.toUpperCase(),
                    }))
                  }
                  placeholder="AUXILIAR"
                />
              </label>

              <label>
                Nombre
                <input
                  value={formBodega.nombre}
                  onChange={(event) =>
                    setFormBodega((current) => ({
                      ...current,
                      nombre: event.target.value,
                    }))
                  }
                  placeholder="Nueva bodega"
                />
              </label>

              <label className="warehouse-form-wide">
                Dirección
                <input
                  value={formBodega.direccion}
                  onChange={(event) =>
                    setFormBodega((current) => ({
                      ...current,
                      direccion: event.target.value,
                    }))
                  }
                />
              </label>

              <label>
                Teléfono
                <input
                  value={formBodega.telefono}
                  onChange={(event) =>
                    setFormBodega((current) => ({
                      ...current,
                      telefono: event.target.value,
                    }))
                  }
                />
              </label>

              <label>
                Responsable
                <input
                  value={formBodega.responsable}
                  onChange={(event) =>
                    setFormBodega((current) => ({
                      ...current,
                      responsable: event.target.value,
                    }))
                  }
                />
              </label>

              {formBodega.id_bodega && !formBodega.es_principal && (
                <label className="warehouse-check">
                  <input
                    type="checkbox"
                    checked={formBodega.activa}
                    onChange={(event) =>
                      setFormBodega((current) => ({
                        ...current,
                        activa: event.target.checked,
                      }))
                    }
                  />
                  Bodega activa
                </label>
              )}
            </div>

            <footer className="warehouse-modal-actions">
              <button
                type="button"
                className="warehouse-secondary-button"
                onClick={() => setModalBodega(false)}
              >
                Cancelar
              </button>
              <button
                type="submit"
                className="warehouse-primary-button"
                disabled={guardandoBodega}
              >
                {guardandoBodega ? "Guardando..." : "Guardar bodega"}
              </button>
            </footer>
          </form>
        </div>
      )}

      {ajuste && (
        <div
          className="warehouse-modal-backdrop"
          onClick={() => setAjuste(null)}
        >
          <form
            className="warehouse-modal warehouse-adjust-modal"
            onSubmit={guardarAjuste}
            onClick={(event) => event.stopPropagation()}
          >
            <header className="warehouse-modal-head">
              <div>
                <h3>Ajustar existencia</h3>
                <p>
                  {ajuste.producto} · Lote #{ajuste.id_lote} ·{" "}
                  {ajuste.bodega_nombre}
                </p>
              </div>
              <button type="button" className="warehouse-modal-close" onClick={() => setAjuste(null)}>
                ×
              </button>
            </header>

            <div className="warehouse-adjust-summary">
              <span>Existencia actual</span>
              <strong>{number(ajuste.cantidad_actual)}</strong>
            </div>

            <label>
              Cantidad física verificada
              <input
                type="number"
                step="0.01"
                value={cantidadAjuste}
                onChange={(event) =>
                  setCantidadAjuste(event.target.value)
                }
              />
            </label>

            <label>
              Motivo del ajuste
              <textarea
                value={motivoAjuste}
                onChange={(event) =>
                  setMotivoAjuste(event.target.value)
                }
                placeholder="Ej: conteo físico realizado el..."
              />
            </label>

            <footer className="warehouse-modal-actions">
              <button type="button" className="warehouse-secondary-button" onClick={() => setAjuste(null)}>
                Cancelar
              </button>
              <button
                type="submit"
                className="warehouse-primary-button"
                disabled={guardandoAjuste}
              >
                {guardandoAjuste ? "Guardando..." : "Confirmar ajuste"}
              </button>
            </footer>
          </form>
        </div>
      )}

      {toast && (
        <div className={`warehouse-toast ${toast.type}`}>
          {toast.message}
        </div>
      )}
    </div>
  );
}

export default Bodegas;
