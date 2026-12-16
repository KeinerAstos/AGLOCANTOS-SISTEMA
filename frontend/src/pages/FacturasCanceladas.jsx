import { useEffect, useMemo, useState } from "react";
import { apiJson } from "../api/client.js";

const MONTHS = [
  { value: "todos", label: "Todos los meses" },
  { value: "1", label: "Enero" },
  { value: "2", label: "Febrero" },
  { value: "3", label: "Marzo" },
  { value: "4", label: "Abril" },
  { value: "5", label: "Mayo" },
  { value: "6", label: "Junio" },
  { value: "7", label: "Julio" },
  { value: "8", label: "Agosto" },
  { value: "9", label: "Septiembre" },
  { value: "10", label: "Octubre" },
  { value: "11", label: "Noviembre" },
  { value: "12", label: "Diciembre" },
];

const EMPTY_SUMMARY = {
  facturas: 0,
  clientes: 0,
  unidades: 0,
  total_facturado: 0,
  ganancia: 0,
  ticket_promedio: 0,
};

function money(value) {
  return new Intl.NumberFormat("es-CO", {
    style: "currency",
    currency: "COP",
    maximumFractionDigits: 0,
  }).format(Number(value || 0));
}

function number(value, maximumFractionDigits = 2) {
  return new Intl.NumberFormat("es-CO", {
    maximumFractionDigits,
  }).format(Number(value || 0));
}

function percent(value) {
  return `${number(value, 1)}%`;
}

function dateLabel(value) {
  if (!value) return "—";
  const [year, month, day] = String(value).slice(0, 10).split("-");
  if (!year || !month || !day) return value;
  return `${day}/${month}/${year}`;
}

function queryString(params) {
  const search = new URLSearchParams();
  Object.entries(params).forEach(([key, value]) => {
    if (value !== undefined && value !== null && value !== "") {
      search.set(key, String(value));
    }
  });
  return search.toString();
}

function FacturasCanceladas() {
  const [tab, setTab] = useState("facturas");
  const [years, setYears] = useState([]);

  const [year, setYear] = useState("todos");
  const [month, setMonth] = useState("todos");
  const [dateField, setDateField] = useState("cancelacion");
  const [sort, setSort] = useState("fecha_desc");
  const [searchInput, setSearchInput] = useState("");
  const [search, setSearch] = useState("");
  const [page, setPage] = useState(1);

  const [summary, setSummary] = useState(EMPTY_SUMMARY);
  const [invoices, setInvoices] = useState([]);
  const [pagination, setPagination] = useState({
    page: 1,
    total: 0,
    total_pages: 1,
  });
  const [loadingInvoices, setLoadingInvoices] = useState(false);
  const [invoiceError, setInvoiceError] = useState("");

  const [selectedInvoice, setSelectedInvoice] = useState(null);
  const [loadingInvoiceDetail, setLoadingInvoiceDetail] = useState(false);

  const [topYear, setTopYear] = useState("todos");
  const [topSearchInput, setTopSearchInput] = useState("");
  const [topSearch, setTopSearch] = useState("");
  const [topClients, setTopClients] = useState([]);
  const [topMeta, setTopMeta] = useState({
    total_clientes: 0,
    total_comprado: 0,
  });
  const [loadingClients, setLoadingClients] = useState(false);
  const [clientError, setClientError] = useState("");
  const [selectedClient, setSelectedClient] = useState(null);
  const [loadingClientDetail, setLoadingClientDetail] = useState(false);

  useEffect(() => {
    let active = true;

    apiJson("/facturas_historial/anios")
      .then((response) => {
        if (active) setYears(response.data || []);
      })
      .catch((error) => {
        console.error("No fue posible cargar los años:", error);
      });

    return () => {
      active = false;
    };
  }, []);

  useEffect(() => {
    let active = true;

    async function loadInvoices() {
      setLoadingInvoices(true);
      setInvoiceError("");

      const params = {
        year,
        month,
        date_field: dateField,
        sort,
        q: search,
        page,
        limit: 15,
      };

      try {
        const [summaryResponse, invoicesResponse] = await Promise.all([
          apiJson(`/facturas_historial/resumen?${queryString(params)}`),
          apiJson(`/facturas_historial/facturas?${queryString(params)}`),
        ]);

        if (!active) return;
        setSummary(summaryResponse.data || EMPTY_SUMMARY);
        setInvoices(invoicesResponse.data || []);
        setPagination(
          invoicesResponse.pagination || {
            page: 1,
            total: 0,
            total_pages: 1,
          }
        );
      } catch (error) {
        if (!active) return;
        setInvoiceError(error.message || "No fue posible cargar las facturas.");
        setSummary(EMPTY_SUMMARY);
        setInvoices([]);
      } finally {
        if (active) setLoadingInvoices(false);
      }
    }

    if (tab === "facturas") loadInvoices();

    return () => {
      active = false;
    };
  }, [tab, year, month, dateField, sort, search, page]);

  useEffect(() => {
    let active = true;

    async function loadClients() {
      setLoadingClients(true);
      setClientError("");

      try {
        const response = await apiJson(
          `/facturas_historial/clientes-top?${queryString({
            year: topYear,
            q: topSearch,
            limit: 30,
          })}`
        );

        if (!active) return;
        setTopClients(response.data || []);
        setTopMeta(
          response.meta || {
            total_clientes: 0,
            total_comprado: 0,
          }
        );
      } catch (error) {
        if (!active) return;
        setClientError(error.message || "No fue posible cargar los clientes.");
        setTopClients([]);
      } finally {
        if (active) setLoadingClients(false);
      }
    }

    if (tab === "clientes") loadClients();

    return () => {
      active = false;
    };
  }, [tab, topYear, topSearch]);

  const maxClientTotal = useMemo(
    () => Math.max(...topClients.map((item) => Number(item.total_comprado || 0)), 1),
    [topClients]
  );

  const openInvoice = async (invoice) => {
    setLoadingInvoiceDetail(true);
    setSelectedInvoice({ loading: true });

    try {
      const response = await apiJson(
        `/facturas_historial/facturas/${invoice.id_factura}?${queryString({
          id_cliente: invoice.id_cliente,
        })}`
      );
      setSelectedInvoice(response.data);
    } catch (error) {
      setSelectedInvoice(null);
      setInvoiceError(error.message || "No fue posible consultar la factura.");
    } finally {
      setLoadingInvoiceDetail(false);
    }
  };

  const openClient = async (client) => {
    setLoadingClientDetail(true);
    setSelectedClient({ loading: true });

    try {
      const response = await apiJson(
        `/facturas_historial/clientes/${client.id_cliente}?${queryString({
          year: topYear,
        })}`
      );
      setSelectedClient(response.data);
    } catch (error) {
      setSelectedClient(null);
      setClientError(error.message || "No fue posible consultar el cliente.");
    } finally {
      setLoadingClientDetail(false);
    }
  };

  const submitInvoiceSearch = (event) => {
    event.preventDefault();
    setPage(1);
    setSearch(searchInput.trim());
  };

  const submitClientSearch = (event) => {
    event.preventDefault();
    setTopSearch(topSearchInput.trim());
  };

  const clearInvoiceFilters = () => {
    setYear("todos");
    setMonth("todos");
    setDateField("cancelacion");
    setSort("fecha_desc");
    setSearchInput("");
    setSearch("");
    setPage(1);
  };

  return (
    <div className="facturas-hist-page">
      <header className="facturas-hist-heading">
        <div>
          <span className="facturas-hist-eyebrow">Control comercial</span>
          <h2>Facturas canceladas</h2>
          <p>
            Consulta las facturas pagadas, revisa cada producto vendido y conoce
            cuáles clientes concentran más compras desde 2024.
          </p>
        </div>

        <div className="facturas-hist-status">
          <span>Base analizada</span>
          <strong>facturas_c</strong>
        </div>
      </header>

      <div className="facturas-hist-tabs" role="tablist">
        <button
          type="button"
          className={tab === "facturas" ? "active" : ""}
          onClick={() => setTab("facturas")}
        >
          <span>🧾</span>
          Historial de facturas
        </button>
        <button
          type="button"
          className={tab === "clientes" ? "active" : ""}
          onClick={() => setTab("clientes")}
        >
          <span>🏆</span>
          Clientes que más compran
        </button>
      </div>

      {tab === "facturas" ? (
        <>
          <section className="facturas-hist-kpis">
            <article>
              <span>Total facturado</span>
              <strong>{money(summary.total_facturado)}</strong>
              <small>Facturas pagadas del periodo</small>
            </article>
            <article>
              <span>Facturas</span>
              <strong>{number(summary.facturas, 0)}</strong>
              <small>{number(summary.clientes, 0)} clientes diferentes</small>
            </article>
            <article>
              <span>Ticket promedio</span>
              <strong>{money(summary.ticket_promedio)}</strong>
              <small>Promedio por comprobante</small>
            </article>
            <article>
              <span>Unidades</span>
              <strong>{number(summary.unidades)}</strong>
              <small>Productos facturados</small>
            </article>
            <article className="is-profit">
              <span>Ganancia estimada</span>
              <strong>{money(summary.ganancia)}</strong>
              <small>Calculada con costo del lote</small>
            </article>
          </section>

          <section className="facturas-hist-panel">
            <div className="facturas-hist-panel-head">
              <div>
                <h3>Historial pagado</h3>
                <p>
                  Agrupado por número de factura y cliente para conservar el detalle
                  de cada comprobante.
                </p>
              </div>
              <button
                type="button"
                className="facturas-hist-secondary"
                onClick={clearInvoiceFilters}
              >
                Limpiar filtros
              </button>
            </div>

            <form className="facturas-hist-filters" onSubmit={submitInvoiceSearch}>
              <label>
                <span>Año</span>
                <select
                  value={year}
                  onChange={(event) => {
                    setYear(event.target.value);
                    setPage(1);
                  }}
                >
                  <option value="todos">Todos desde 2024</option>
                  {years.map((item) => (
                    <option value={item} key={item}>{item}</option>
                  ))}
                </select>
              </label>

              <label>
                <span>Mes</span>
                <select
                  value={month}
                  onChange={(event) => {
                    setMonth(event.target.value);
                    setPage(1);
                  }}
                >
                  {MONTHS.map((item) => (
                    <option value={item.value} key={item.value}>{item.label}</option>
                  ))}
                </select>
              </label>

              <label>
                <span>Filtrar por fecha</span>
                <select
                  value={dateField}
                  onChange={(event) => {
                    setDateField(event.target.value);
                    setPage(1);
                  }}
                >
                  <option value="cancelacion">Fecha de pago</option>
                  <option value="venta">Fecha de venta</option>
                </select>
              </label>

              <label>
                <span>Orden</span>
                <select
                  value={sort}
                  onChange={(event) => {
                    setSort(event.target.value);
                    setPage(1);
                  }}
                >
                  <option value="fecha_desc">Más recientes</option>
                  <option value="fecha_asc">Más antiguas</option>
                  <option value="total_desc">Mayor valor</option>
                  <option value="total_asc">Menor valor</option>
                  <option value="cliente_asc">Cliente A–Z</option>
                </select>
              </label>

              <label className="facturas-hist-search">
                <span>Buscar</span>
                <div>
                  <input
                    value={searchInput}
                    onChange={(event) => setSearchInput(event.target.value)}
                    placeholder="Factura, cliente, ID o teléfono"
                  />
                  <button type="submit">Buscar</button>
                </div>
              </label>
            </form>

            {invoiceError ? (
              <div className="facturas-hist-alert">{invoiceError}</div>
            ) : null}

            <div className="facturas-hist-table-wrap">
              <table className="facturas-hist-table">
                <thead>
                  <tr>
                    <th>Factura</th>
                    <th>Cliente</th>
                    <th>Fecha de venta</th>
                    <th>Fecha de pago</th>
                    <th>Ítems</th>
                    <th>Unidades</th>
                    <th>Total</th>
                    <th>Ganancia</th>
                    <th></th>
                  </tr>
                </thead>
                <tbody>
                  {loadingInvoices ? (
                    <tr>
                      <td colSpan="9" className="facturas-hist-empty">
                        Cargando facturas…
                      </td>
                    </tr>
                  ) : invoices.length === 0 ? (
                    <tr>
                      <td colSpan="9" className="facturas-hist-empty">
                        No encontramos facturas con esos filtros.
                      </td>
                    </tr>
                  ) : (
                    invoices.map((invoice) => (
                      <tr key={`${invoice.id_cliente}-${invoice.id_factura}`}>
                        <td>
                          <strong>#{invoice.id_factura}</strong>
                          <small>Cliente {invoice.id_cliente}</small>
                        </td>
                        <td>
                          <strong>{invoice.cliente}</strong>
                          <small>{invoice.telefono || "Sin teléfono"}</small>
                        </td>
                        <td>{dateLabel(invoice.fecha_venta)}</td>
                        <td>{dateLabel(invoice.fecha_cancelacion)}</td>
                        <td>{number(invoice.lineas, 0)}</td>
                        <td>{number(invoice.unidades)}</td>
                        <td className="is-money">{money(invoice.total_factura)}</td>
                        <td>
                          <strong className="is-positive">{money(invoice.ganancia)}</strong>
                          <small>{percent(invoice.margen)} margen</small>
                        </td>
                        <td>
                          <button
                            type="button"
                            className="facturas-hist-detail-btn"
                            onClick={() => openInvoice(invoice)}
                          >
                            Ver detalle
                          </button>
                        </td>
                      </tr>
                    ))
                  )}
                </tbody>
              </table>
            </div>

            <footer className="facturas-hist-pagination">
              <span>
                {number(pagination.total, 0)} facturas · página {pagination.page} de {pagination.total_pages}
              </span>
              <div>
                <button
                  type="button"
                  disabled={page <= 1 || loadingInvoices}
                  onClick={() => setPage((current) => Math.max(current - 1, 1))}
                >
                  Anterior
                </button>
                <button
                  type="button"
                  disabled={page >= pagination.total_pages || loadingInvoices}
                  onClick={() => setPage((current) => current + 1)}
                >
                  Siguiente
                </button>
              </div>
            </footer>
          </section>
        </>
      ) : (
        <section className="facturas-hist-panel facturas-hist-client-panel">
          <div className="facturas-hist-panel-head">
            <div>
              <h3>Clientes que más han comprado</h3>
              <p>
                Ranking calculado con la fecha real de venta y únicamente sobre
                facturas pagadas desde 2024.
              </p>
            </div>
          </div>

          <form className="facturas-hist-client-filters" onSubmit={submitClientSearch}>
            <label>
              <span>Periodo</span>
              <select
                value={topYear}
                onChange={(event) => setTopYear(event.target.value)}
              >
                <option value="todos">Todos los años</option>
                {years.map((item) => (
                  <option value={item} key={item}>{item}</option>
                ))}
              </select>
            </label>

            <label className="facturas-hist-search">
              <span>Buscar cliente</span>
              <div>
                <input
                  value={topSearchInput}
                  onChange={(event) => setTopSearchInput(event.target.value)}
                  placeholder="Nombre, ID o teléfono"
                />
                <button type="submit">Buscar</button>
              </div>
            </label>
          </form>

          <div className="facturas-hist-client-summary">
            <article>
              <span>Clientes encontrados</span>
              <strong>{number(topMeta.total_clientes, 0)}</strong>
            </article>
            <article>
              <span>Compra acumulada del ranking</span>
              <strong>{money(topMeta.total_comprado)}</strong>
            </article>
            <article>
              <span>Líder del periodo</span>
              <strong>{topClients[0]?.cliente || "Sin datos"}</strong>
              <small>{topClients[0] ? money(topClients[0].total_comprado) : "—"}</small>
            </article>
          </div>

          {clientError ? (
            <div className="facturas-hist-alert">{clientError}</div>
          ) : null}

          <div className="facturas-hist-ranking">
            {loadingClients ? (
              <div className="facturas-hist-empty">Calculando ranking…</div>
            ) : topClients.length === 0 ? (
              <div className="facturas-hist-empty">No hay clientes para mostrar.</div>
            ) : (
              topClients.slice(0, 10).map((client) => (
                <button
                  type="button"
                  className="facturas-hist-rank-row"
                  key={client.id_cliente}
                  onClick={() => openClient(client)}
                >
                  <span className={`facturas-hist-rank-number rank-${client.posicion}`}>
                    {client.posicion}
                  </span>
                  <span className="facturas-hist-rank-client">
                    <strong>{client.cliente}</strong>
                    <small>
                      {number(client.facturas, 0)} facturas · {number(client.unidades)} unidades
                    </small>
                  </span>
                  <span className="facturas-hist-rank-bar">
                    <i
                      style={{
                        width: `${Math.max(
                          (Number(client.total_comprado || 0) / maxClientTotal) * 100,
                          3
                        )}%`,
                      }}
                    />
                  </span>
                  <span className="facturas-hist-rank-value">
                    <strong>{money(client.total_comprado)}</strong>
                    <small>Ticket {money(client.ticket_promedio)}</small>
                  </span>
                </button>
              ))
            )}
          </div>

          <div className="facturas-hist-table-wrap facturas-hist-client-table-wrap">
            <table className="facturas-hist-table">
              <thead>
                <tr>
                  <th>Posición</th>
                  <th>Cliente</th>
                  <th>Facturas</th>
                  <th>Unidades</th>
                  <th>Total comprado</th>
                  <th>Ticket promedio</th>
                  <th>Última compra</th>
                  <th></th>
                </tr>
              </thead>
              <tbody>
                {topClients.map((client) => (
                  <tr key={client.id_cliente}>
                    <td><strong>#{client.posicion}</strong></td>
                    <td>
                      <strong>{client.cliente}</strong>
                      <small>ID {client.id_cliente} · {client.telefono || "Sin teléfono"}</small>
                    </td>
                    <td>{number(client.facturas, 0)}</td>
                    <td>{number(client.unidades)}</td>
                    <td className="is-money">{money(client.total_comprado)}</td>
                    <td>{money(client.ticket_promedio)}</td>
                    <td>{dateLabel(client.ultima_compra)}</td>
                    <td>
                      <button
                        type="button"
                        className="facturas-hist-detail-btn"
                        onClick={() => openClient(client)}
                      >
                        Ver cliente
                      </button>
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        </section>
      )}

      {selectedInvoice ? (
        <div className="facturas-hist-modal-backdrop" onMouseDown={() => setSelectedInvoice(null)}>
          <section
            className="facturas-hist-modal"
            onMouseDown={(event) => event.stopPropagation()}
          >
            {loadingInvoiceDetail || selectedInvoice.loading ? (
              <div className="facturas-hist-modal-loading">Cargando factura…</div>
            ) : (
              <>
                <header className="facturas-hist-modal-head">
                  <div>
                    <span>Factura cancelada</span>
                    <h3>#{selectedInvoice.id_factura}</h3>
                    <p>{selectedInvoice.cliente} · ID {selectedInvoice.id_cliente}</p>
                  </div>
                  <button type="button" onClick={() => setSelectedInvoice(null)}>×</button>
                </header>

                <div className="facturas-hist-modal-kpis">
                  <article><span>Venta</span><strong>{dateLabel(selectedInvoice.fecha_venta)}</strong></article>
                  <article><span>Pago</span><strong>{dateLabel(selectedInvoice.fecha_cancelacion)}</strong></article>
                  <article><span>Total</span><strong>{money(selectedInvoice.total_factura)}</strong></article>
                  <article><span>Ganancia</span><strong>{money(selectedInvoice.ganancia)}</strong></article>
                </div>

                <div className="facturas-hist-customer-strip">
                  <span>{selectedInvoice.telefono || "Sin teléfono"}</span>
                  <span>{selectedInvoice.direccion || "Sin dirección"}</span>
                </div>

                <div className="facturas-hist-table-wrap">
                  <table className="facturas-hist-table facturas-hist-detail-table">
                    <thead>
                      <tr>
                        <th>Producto</th>
                        <th>Lote</th>
                        <th>Cantidad</th>
                        <th>Precio</th>
                        <th>Total</th>
                        <th>Ganancia</th>
                      </tr>
                    </thead>
                    <tbody>
                      {selectedInvoice.productos?.map((item) => (
                        <tr key={item.id_codigo}>
                          <td>
                            <strong>{item.producto}</strong>
                            <small>ID {item.id_producto}</small>
                          </td>
                          <td>{item.id_lote ?? "—"}</td>
                          <td>{number(item.cantidad)}</td>
                          <td>{money(item.precio_venta)}</td>
                          <td className="is-money">{money(item.total_linea)}</td>
                          <td className="is-positive">{money(item.ganancia_linea)}</td>
                        </tr>
                      ))}
                    </tbody>
                  </table>
                </div>
              </>
            )}
          </section>
        </div>
      ) : null}

      {selectedClient ? (
        <div className="facturas-hist-modal-backdrop" onMouseDown={() => setSelectedClient(null)}>
          <section
            className="facturas-hist-modal facturas-hist-client-modal"
            onMouseDown={(event) => event.stopPropagation()}
          >
            {loadingClientDetail || selectedClient.loading ? (
              <div className="facturas-hist-modal-loading">Cargando cliente…</div>
            ) : (
              <>
                <header className="facturas-hist-modal-head">
                  <div>
                    <span>Historial del cliente</span>
                    <h3>{selectedClient.cliente}</h3>
                    <p>ID {selectedClient.id_cliente} · {selectedClient.telefono || "Sin teléfono"}</p>
                  </div>
                  <button type="button" onClick={() => setSelectedClient(null)}>×</button>
                </header>

                <div className="facturas-hist-modal-kpis">
                  <article><span>Total comprado</span><strong>{money(selectedClient.total_comprado)}</strong></article>
                  <article><span>Facturas</span><strong>{number(selectedClient.facturas, 0)}</strong></article>
                  <article><span>Unidades</span><strong>{number(selectedClient.unidades)}</strong></article>
                  <article><span>Ticket promedio</span><strong>{money(selectedClient.ticket_promedio)}</strong></article>
                </div>

                <div className="facturas-hist-year-grid">
                  {selectedClient.por_anio?.map((item) => (
                    <article key={item.anio}>
                      <span>{item.anio}</span>
                      <strong>{money(item.total)}</strong>
                      <small>{number(item.facturas, 0)} facturas · {number(item.unidades)} unidades</small>
                    </article>
                  ))}
                </div>

                <div className="facturas-hist-modal-section-title">
                  <h4>Facturas recientes</h4>
                  <span>Compra inicial {dateLabel(selectedClient.primera_compra)}</span>
                </div>

                <div className="facturas-hist-table-wrap">
                  <table className="facturas-hist-table">
                    <thead>
                      <tr>
                        <th>Factura</th>
                        <th>Venta</th>
                        <th>Pago</th>
                        <th>Ítems</th>
                        <th>Unidades</th>
                        <th>Total</th>
                        <th></th>
                      </tr>
                    </thead>
                    <tbody>
                      {selectedClient.facturas_recientes?.map((invoice) => (
                        <tr key={`${invoice.id_cliente}-${invoice.id_factura}`}>
                          <td><strong>#{invoice.id_factura}</strong></td>
                          <td>{dateLabel(invoice.fecha_venta)}</td>
                          <td>{dateLabel(invoice.fecha_cancelacion)}</td>
                          <td>{number(invoice.lineas, 0)}</td>
                          <td>{number(invoice.unidades)}</td>
                          <td className="is-money">{money(invoice.total_factura)}</td>
                          <td>
                            <button
                              type="button"
                              className="facturas-hist-detail-btn"
                              onClick={() => {
                                setSelectedClient(null);
                                openInvoice(invoice);
                              }}
                            >
                              Abrir
                            </button>
                          </td>
                        </tr>
                      ))}
                    </tbody>
                  </table>
                </div>
              </>
            )}
          </section>
        </div>
      ) : null}
    </div>
  );
}

export default FacturasCanceladas;
