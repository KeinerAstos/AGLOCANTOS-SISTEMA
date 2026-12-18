import { useEffect, useMemo, useState } from "react";
import { apiFetch } from "../api/client.js";

function Clientes() {
  const [resumen, setResumen] = useState({
    total_cartera: 0,
    clientes_con_deuda: 0,
    facturas_pendientes: 0,
    promedio_por_cliente: 0,
  });

  const [clientesDeuda, setClientesDeuda] = useState([]);
  const [clientes, setClientes] = useState([]);
  const [facturas, setFacturas] = useState([]);

  const [clienteSeleccionado, setClienteSeleccionado] = useState(null);

  const [busquedaDeuda, setBusquedaDeuda] = useState("");
  const [nivelDeuda, setNivelDeuda] = useState("todos");

  const [busquedaClientes, setBusquedaClientes] = useState("");

  const [pageDeuda, setPageDeuda] = useState(1);
  const [pageClientes, setPageClientes] = useState(1);
  const [pageFacturas, setPageFacturas] = useState(1);

  const [paginationDeuda, setPaginationDeuda] = useState({
    page: 1,
    limit: 8,
    total: 0,
    totalPages: 1,
  });

  const [paginationClientes, setPaginationClientes] = useState({
    page: 1,
    limit: 8,
    total: 0,
    totalPages: 1,
  });

  const [paginationFacturas, setPaginationFacturas] = useState({
    page: 1,
    limit: 5,
    total: 0,
    totalPages: 1,
  });

  const [formCliente, setFormCliente] = useState({
    nombre_cliente: "",
    direccion: "",
    telefono: "",
  });

  const [loading, setLoading] = useState(false);
  const [loadingDetalle, setLoadingDetalle] = useState(false);
  const [error, setError] = useState("");

  const money = (value) =>
    Number(value || 0).toLocaleString("es-CO", {
      style: "currency",
      currency: "COP",
      maximumFractionDigits: 0,
    });

  const totalFacturasCliente = useMemo(() => {
    return facturas.reduce((acc, factura) => acc + Number(factura.total || 0), 0);
  }, [facturas]);

  const getNivel = (deuda) => {
    const value = Number(deuda || 0);

    if (value >= 500000) {
      return {
        label: "Alta",
        className: "clientes-pro-badge danger",
      };
    }

    if (value >= 100000) {
      return {
        label: "Media",
        className: "clientes-pro-badge warning",
      };
    }

    return {
      label: "Baja",
      className: "clientes-pro-badge success",
    };
  };

  const cargarResumen = async () => {
    const res = await apiFetch(`/clientes/resumen_cartera`);
    const data = await res.json();

    if (!res.ok) {
      throw new Error(data.message || "Error cargando resumen de cartera");
    }

    setResumen({
      total_cartera: Number(data.total_cartera || 0),
      clientes_con_deuda: Number(data.clientes_con_deuda || 0),
      facturas_pendientes: Number(data.facturas_pendientes || 0),
      promedio_por_cliente: Number(data.promedio_por_cliente || 0),
    });
  };

  const cargarClientesDeuda = async (pageValue = pageDeuda) => {
    const params = new URLSearchParams({
      page: String(pageValue),
      limit: "8",
      q: busquedaDeuda,
      nivel: nivelDeuda,
    });

    const res = await apiFetch(`/clientes/lista_deuda?${params}`);
    const data = await res.json();

    if (!res.ok) {
      throw new Error(data.message || "Error cargando clientes con deuda");
    }

    setClientesDeuda(Array.isArray(data.data) ? data.data : []);
    setPaginationDeuda(data.pagination || {
      page: 1,
      limit: 8,
      total: 0,
      totalPages: 1,
    });
  };

  const cargarClientes = async (pageValue = pageClientes) => {
    const params = new URLSearchParams({
      page: String(pageValue),
      limit: "8",
      q: busquedaClientes,
    });

    const res = await apiFetch(`/clientes/lista_clientes?${params}`);
    const data = await res.json();

    if (!res.ok) {
      throw new Error(data.message || "Error cargando clientes");
    }

    setClientes(Array.isArray(data.data) ? data.data : []);
    setPaginationClientes(data.pagination || {
      page: 1,
      limit: 8,
      total: 0,
      totalPages: 1,
    });
  };

  const cargarFacturasCliente = async (cliente, page = 1) => {
    setLoadingDetalle(true);
    setError("");

    try {
      const params = new URLSearchParams({
        page: String(page),
        limit: "5",
      });

      const res = await apiFetch(
        `/clientes/detalle_factura/${cliente.id_cliente}?${params}`
      );

      const data = await res.json();

      if (!res.ok) {
        throw new Error(data.message || "Error cargando facturas del cliente");
      }

      setClienteSeleccionado(cliente);
      setFacturas(Array.isArray(data.data) ? data.data : []);
      setPaginationFacturas(data.pagination || {
        page: 1,
        limit: 5,
        total: 0,
        totalPages: 1,
      });
      setPageFacturas(page);
    } catch (err) {
      console.error(err);
      setError(err.message || "No se pudo cargar el detalle del cliente");
    } finally {
      setLoadingDetalle(false);
    }
  };

  const cargarTodo = async () => {
    setLoading(true);
    setError("");

    try {
      await Promise.all([
        cargarResumen(),
        cargarClientesDeuda(),
        cargarClientes(),
      ]);
    } catch (err) {
      console.error(err);
      setError(err.message || "No se pudo cargar la información de clientes");
    } finally {
      setLoading(false);
    }
  };

  const guardarCliente = async (e) => {
    e.preventDefault();

    const payload = {
      nombre_cliente: formCliente.nombre_cliente.trim(),
      direccion: formCliente.direccion.trim(),
      telefono: formCliente.telefono.trim(),
    };

    if (!payload.nombre_cliente || !payload.telefono) {
      alert("Nombre y teléfono son obligatorios.");
      return;
    }

    try {
      const res = await apiFetch(`/clientes/crear_cliente`, {
        method: "POST",
        body: JSON.stringify(payload),
      });

      const data = await res.json();

      if (!res.ok || !data.success) {
        throw new Error(data.message || "No se pudo crear el cliente.");
      }

      alert(data.message || "Cliente creado correctamente.");

      setFormCliente({
        nombre_cliente: "",
        direccion: "",
        telefono: "",
      });

      setPageClientes(1);
      await cargarResumen();
      await cargarClientes();
    } catch (err) {
      console.error(err);
      alert(err.message || "Error creando cliente.");
    }
  };

  const saldarFactura = async (idFactura) => {
    const fecha = new Date().toISOString().split("T")[0];

    const confirmar = window.confirm(
      `¿Marcar la factura #${idFactura} como pagada?`
    );

    if (!confirmar) return;

    try {
      const res = await apiFetch(`/clientes/cancelar_factura`, {
        method: "POST",
        body: JSON.stringify({
          id_factura: idFactura,
          fecha_cancelacion: fecha,
        }),
      });

      const data = await res.json();

      if (!res.ok || !data.success) {
        throw new Error(data.message || "No se pudo registrar el pago.");
      }

      alert(data.message || "Pago registrado correctamente.");

      setClienteSeleccionado(null);
      setFacturas([]);

      await cargarTodo();
    } catch (err) {
      console.error(err);
      alert(err.message || "Error registrando pago.");
    }
  };

  // traer datos al abrir y al cambiar de página o filtro (las funciones marcan "cargando" antes de pedir)
  useEffect(() => {
    cargarTodo(); // eslint-disable-line react-hooks/set-state-in-effect
  }, []); // eslint-disable-line react-hooks/exhaustive-deps

  useEffect(() => {
    cargarClientesDeuda().catch((err) => { // eslint-disable-line react-hooks/set-state-in-effect
      console.error(err);
      setError(err.message || "Error cargando cartera");
    });
  }, [pageDeuda, nivelDeuda]); // eslint-disable-line react-hooks/exhaustive-deps

  useEffect(() => {
    cargarClientes().catch((err) => { // eslint-disable-line react-hooks/set-state-in-effect
      console.error(err);
      setError(err.message || "Error cargando clientes");
    });
  }, [pageClientes]); // eslint-disable-line react-hooks/exhaustive-deps

  const buscarCartera = () => {
    setPageDeuda(1);

    cargarClientesDeuda(1).catch((err) => {
      console.error(err);
      setError(err.message || "Error buscando cartera");
    });
  };

  const buscarClientes = () => {
    setPageClientes(1);
    cargarClientes().catch((err) => {
      console.error(err);
      setError(err.message || "Error buscando clientes");
    });
  };

  return (
    <section className="clientes-pro-page">
      <div className="clientes-pro-head">
        <div>
          <h2>Clientes y cartera</h2>
          <p>
            Consulta rápida de clientes, cartera pendiente y facturas por cobrar.
          </p>
        </div>

        <div className="clientes-pro-actions">
          <button
            className="clientes-pro-btn ghost"
            type="button"
            onClick={() => {
              setClienteSeleccionado(null);
              setFacturas([]);
            }}
          >
            Limpiar selección
          </button>

          <button
            className="clientes-pro-btn primary"
            type="button"
            onClick={cargarTodo}
            disabled={loading}
          >
            {loading ? "Actualizando..." : "Actualizar"}
          </button>
        </div>
      </div>

      {error && (
        <div className="alert">
          {error}
        </div>
      )}

      <div className="clientes-pro-kpis">
        <article>
          <span>Cartera pendiente</span>
          <strong>{money(resumen.total_cartera)}</strong>
          <small>Total por cobrar</small>
        </article>

        <article>
          <span>Clientes con deuda</span>
          <strong>{resumen.clientes_con_deuda}</strong>
          <small>Cuentas pendientes</small>
        </article>

        <article>
          <span>Facturas pendientes</span>
          <strong>{resumen.facturas_pendientes}</strong>
          <small>Documentos abiertos</small>
        </article>

        <article>
          <span>Promedio cliente</span>
          <strong>{money(resumen.promedio_por_cliente)}</strong>
          <small>Valor promedio</small>
        </article>
      </div>

      <div className="clientes-pro-layout">
        <article className="clientes-pro-panel cartera-panel">
          <div className="clientes-pro-panel-head">
            <div>
              <h3>Cartera priorizada</h3>
              <p>
                {paginationDeuda.total} clientes encontrados
              </p>
            </div>
          </div>

          <div className="clientes-pro-toolbar">
            <div>
              <label>Buscar</label>
              <input
                value={busquedaDeuda}
                onChange={(e) => setBusquedaDeuda(e.target.value)}
                onKeyDown={(e) => {
                  if (e.key === "Enter") buscarCartera();
                }}
                placeholder="Nombre, teléfono o ID"
              />
            </div>

            <div>
              <label>Nivel</label>
              <select
                value={nivelDeuda}
                onChange={(e) => {
                  setNivelDeuda(e.target.value);
                  setPageDeuda(1);
                }}
              >
                <option value="todos">Todos</option>
                <option value="alta">Alta</option>
                <option value="media">Media</option>
                <option value="baja">Baja</option>
              </select>
            </div>

            <button
              className="clientes-pro-btn secondary"
              type="button"
              onClick={buscarCartera}
            >
              Buscar
            </button>
          </div>

          <div className="clientes-deuda-list">
            {clientesDeuda.length === 0 ? (
              <p className="clientes-pro-empty">
                No hay clientes con deuda para mostrar.
              </p>
            ) : (
              clientesDeuda.map((cliente) => {
                const nivel = getNivel(cliente.deuda);

                return (
                  <button
                    key={cliente.id_cliente}
                    className={
                      clienteSeleccionado?.id_cliente === cliente.id_cliente
                        ? "clientes-deuda-item active"
                        : "clientes-deuda-item"
                    }
                    type="button"
                    onClick={() => cargarFacturasCliente(cliente, 1)}
                  >
                    <div>
                      <strong>{cliente.nombre}</strong>
                      <span>
                        ID {cliente.id_cliente} · {cliente.facturas_pendientes} factura(s)
                      </span>
                    </div>

                    <div className="clientes-deuda-right">
                      <b>{money(cliente.deuda)}</b>
                      <small className={nivel.className}>{nivel.label}</small>
                    </div>
                  </button>
                );
              })
            )}
          </div>

          <div className="clientes-pro-pagination">
            <span>
              Página {paginationDeuda.page} de {paginationDeuda.totalPages || 1}
            </span>

            <div>
              <button
                className="clientes-pro-btn mini"
                disabled={pageDeuda <= 1}
                onClick={() => setPageDeuda((prev) => prev - 1)}
              >
                Anterior
              </button>

              <button
                className="clientes-pro-btn mini"
                disabled={pageDeuda >= paginationDeuda.totalPages}
                onClick={() => setPageDeuda((prev) => prev + 1)}
              >
                Siguiente
              </button>
            </div>
          </div>
        </article>

        <article className="clientes-pro-panel detalle-panel">
          {!clienteSeleccionado ? (
            <div className="clientes-pro-empty-state">
              <div>🧾</div>
              <h3>Selecciona un cliente</h3>
              <p>
                Aquí verás solo las facturas pendientes más recientes del cliente.
              </p>
            </div>
          ) : (
            <>
              <div className="clientes-detalle-head">
                <div>
                  <h3>{clienteSeleccionado.nombre}</h3>
                  <p>
                    ID {clienteSeleccionado.id_cliente}
                    {clienteSeleccionado.telefono ? ` · ${clienteSeleccionado.telefono}` : ""}
                  </p>
                </div>

                <div>
                  <span>Visible en página</span>
                  <strong>{money(totalFacturasCliente)}</strong>
                </div>
              </div>

              <div className="clientes-facturas-list">
                {loadingDetalle ? (
                  <p className="clientes-pro-empty">Cargando facturas...</p>
                ) : facturas.length === 0 ? (
                  <p className="clientes-pro-empty">
                    Este cliente no tiene facturas pendientes.
                  </p>
                ) : (
                  facturas.map((factura) => (
                    <div className="clientes-factura-card" key={factura.id_factura}>
                      <div>
                        <strong>Factura #{factura.id_factura}</strong>
                        <span>
                          {factura.fecha_venta || "Sin fecha"} · {factura.items || 0} item(s)
                        </span>
                      </div>

                      <div>
                        <b>{money(factura.total)}</b>
                        <button
                          type="button"
                          onClick={() => saldarFactura(factura.id_factura)}
                        >
                          Registrar pago
                        </button>
                      </div>
                    </div>
                  ))
                )}
              </div>

              <div className="clientes-pro-pagination">
                <span>
                  Página {paginationFacturas.page} de {paginationFacturas.totalPages || 1}
                </span>

                <div>
                  <button
                    className="clientes-pro-btn mini"
                    disabled={pageFacturas <= 1}
                    onClick={() =>
                      cargarFacturasCliente(clienteSeleccionado, pageFacturas - 1)
                    }
                  >
                    Anterior
                  </button>

                  <button
                    className="clientes-pro-btn mini"
                    disabled={pageFacturas >= paginationFacturas.totalPages}
                    onClick={() =>
                      cargarFacturasCliente(clienteSeleccionado, pageFacturas + 1)
                    }
                  >
                    Siguiente
                  </button>
                </div>
              </div>
            </>
          )}
        </article>
      </div>

      <div className="clientes-pro-bottom">
        <article className="clientes-pro-panel">
          <div className="clientes-pro-panel-head">
            <div>
              <h3>Nuevo cliente</h3>
              <p>Registro rápido</p>
            </div>
          </div>

          <form className="clientes-pro-form" onSubmit={guardarCliente}>
            <div>
              <label>Nombre</label>
              <input
                value={formCliente.nombre_cliente}
                onChange={(e) =>
                  setFormCliente((prev) => ({
                    ...prev,
                    nombre_cliente: e.target.value,
                  }))
                }
                placeholder="Nombre del cliente"
              />
            </div>

            <div>
              <label>Teléfono</label>
              <input
                value={formCliente.telefono}
                onChange={(e) =>
                  setFormCliente((prev) => ({
                    ...prev,
                    telefono: e.target.value,
                  }))
                }
                placeholder="Número de contacto"
              />
            </div>

            <div>
              <label>Dirección</label>
              <input
                value={formCliente.direccion}
                onChange={(e) =>
                  setFormCliente((prev) => ({
                    ...prev,
                    direccion: e.target.value,
                  }))
                }
                placeholder="Dirección o referencia"
              />
            </div>

            <button className="clientes-pro-btn primary full" type="submit">
              Guardar cliente
            </button>
          </form>
        </article>

        <article className="clientes-pro-panel clientes-table-panel">
          <div className="clientes-pro-panel-head table-head">
            <div>
              <h3>Directorio de clientes</h3>
              <p>
                {paginationClientes.total} registros encontrados
              </p>
            </div>

            <div className="clientes-table-search">
              <input
                value={busquedaClientes}
                onChange={(e) => setBusquedaClientes(e.target.value)}
                onKeyDown={(e) => {
                  if (e.key === "Enter") buscarClientes();
                }}
                placeholder="Buscar cliente..."
              />

              <button
                className="clientes-pro-btn secondary"
                type="button"
                onClick={buscarClientes}
              >
                Buscar
              </button>
            </div>
          </div>

          <div className="clientes-table-wrap">
            <table className="clientes-table">
              <thead>
                <tr>
                  <th>ID</th>
                  <th>Cliente</th>
                  <th>Teléfono</th>
                  <th>Dirección</th>
                </tr>
              </thead>

              <tbody>
                {clientes.length === 0 ? (
                  <tr>
                    <td colSpan="4">No hay clientes para mostrar.</td>
                  </tr>
                ) : (
                  clientes.map((cliente) => (
                    <tr key={cliente.id_cliente}>
                      <td>{cliente.id_cliente}</td>
                      <td>
                        <strong>{cliente.nombre}</strong>
                      </td>
                      <td>{cliente.telefono || "—"}</td>
                      <td>{cliente.direccion || "—"}</td>
                    </tr>
                  ))
                )}
              </tbody>
            </table>
          </div>

          <div className="clientes-pro-pagination">
            <span>
              Página {paginationClientes.page} de {paginationClientes.totalPages || 1}
            </span>

            <div>
              <button
                className="clientes-pro-btn mini"
                disabled={pageClientes <= 1}
                onClick={() => setPageClientes((prev) => prev - 1)}
              >
                Anterior
              </button>

              <button
                className="clientes-pro-btn mini"
                disabled={pageClientes >= paginationClientes.totalPages}
                onClick={() => setPageClientes((prev) => prev + 1)}
              >
                Siguiente
              </button>
            </div>
          </div>
        </article>
      </div>
    </section>
  );
}

export default Clientes;