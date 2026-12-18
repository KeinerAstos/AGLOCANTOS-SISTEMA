import { useCallback, useEffect, useMemo, useState } from "react";
import { apiJson } from "../api/client.js";

const tabs = [
  ["resumen", "Resumen"],
  ["inventario", "Mi inventario"],
  ["ventas", "Ventas y cartera"],
  ["liquidaciones", "Liquidaciones"],
  ["movimientos", "Movimientos"],
  ["configuracion", "Configuracion"],
];

function today() {
  return new Date().toISOString().slice(0, 10);
}

function firstDayOfMonth() {
  const date = new Date();
  return `${date.getFullYear()}-${String(date.getMonth() + 1).padStart(2, "0")}-01`;
}

function money(value) {
  return new Intl.NumberFormat("es-CO", {
    style: "currency",
    currency: "COP",
    maximumFractionDigits: 0,
  }).format(Number(value || 0));
}

function number(value) {
  return new Intl.NumberFormat("es-CO", {
    maximumFractionDigits: 2,
  }).format(Number(value || 0));
}

function dateText(value) {
  if (!value) return "-";
  const raw = String(value).slice(0, 10);
  const [year, month, day] = raw.split("-");
  return year && month && day ? `${day}/${month}/${year}` : raw;
}

function agreementText(investment) {
  if (!investment) return "-";
  const value = Number(investment.valor_acuerdo || 0);
  const labels = {
    PORCENTAJE_UTILIDAD: `${value}% de la utilidad para la empresa`,
    PORCENTAJE_VENTA: `${value}% de la venta para la empresa`,
    VALOR_FIJO_UNIDAD: `${money(value)} por unidad para la empresa`,
    SIN_COMISION: "Sin comision",
  };
  return labels[investment.tipo_acuerdo] || investment.tipo_acuerdo;
}

function statusClass(value) {
  return String(value || "").toLowerCase().replaceAll("_", "-");
}

function EmptyState({ title, text }) {
  return (
    <div className="inv-empty">
      <strong>{title}</strong>
      <span>{text}</span>
    </div>
  );
}

function Field({ label, children, wide = false }) {
  return (
    <label className={`inv-field ${wide ? "inv-field-wide" : ""}`}>
      <span>{label}</span>
      {children}
    </label>
  );
}

function Modal({ title, onClose, children }) {
  return (
    <div className="inv-modal-backdrop" role="presentation" onMouseDown={onClose}>
      <section
        className="inv-modal"
        role="dialog"
        aria-modal="true"
        onMouseDown={(event) => event.stopPropagation()}
      >
        <header>
          <div>
            <span className="inv-kicker">Modulo de inversiones</span>
            <h3>{title}</h3>
          </div>
          <button type="button" className="inv-icon-button" onClick={onClose}>
            x
          </button>
        </header>
        {children}
      </section>
    </div>
  );
}

function Inversiones() {
  const [tab, setTab] = useState("resumen");
  const [catalogs, setCatalogs] = useState({
    inversionistas: [],
    productos: [],
    bodegas: [],
    inversiones: [],
  });
  const [selectedId, setSelectedId] = useState("");
  const [summary, setSummary] = useState(null);
  const [lots, setLots] = useState([]);
  const [operations, setOperations] = useState([]);
  const [operationStatus, setOperationStatus] = useState("");
  const [movements, setMovements] = useState([]);
  const [settlements, setSettlements] = useState([]);
  const [loading, setLoading] = useState(true);
  const [saving, setSaving] = useState(false);
  const [message, setMessage] = useState(null);
  const [modal, setModal] = useState(null);

  const [ownerForm, setOwnerForm] = useState({
    nombre: "",
    documento: "",
    email: "",
    telefono: "",
  });

  const [investmentForm, setInvestmentForm] = useState({
    id_propietario: "",
    id_producto: "",
    fecha_inicio: today(),
    tipo_acuerdo: "PORCENTAJE_UTILIDAD",
    valor_acuerdo: "0",
    periodicidad_liquidacion: "MENSUAL",
    aporte_inicial: "",
    referencia_aporte: "",
    descripcion: "",
  });

  const [contributionForm, setContributionForm] = useState({
    fecha_aporte: today(),
    valor_aporte: "",
    referencia: "",
    observacion: "",
  });

  const [entryForm, setEntryForm] = useState({
    numero_factura: "",
    fecha_compra: today(),
    id_bodega: "1",
    cantidad: "",
    costo_unitario: "",
    observacion: "",
  });

  const [settlementForm, setSettlementForm] = useState({
    fecha_desde: firstDayOfMonth(),
    fecha_hasta: today(),
    observacion: "",
  });

  const selectedInvestment = useMemo(
    () =>
      catalogs.inversiones.find(
        (item) => String(item.id_inversion) === String(selectedId)
      ) || null,
    [catalogs.inversiones, selectedId]
  );

  const notify = useCallback((text, type = "ok") => {
    setMessage({ text, type });
    window.setTimeout(() => setMessage(null), 4500);
  }, []);

  const loadCatalogs = useCallback(async (preferredId = null) => {
    const data = await apiJson("/inversiones/catalogos");
    setCatalogs(data);

    const nextId =
      preferredId ||
      selectedId ||
      data.inversiones?.[0]?.id_inversion ||
      "";

    setSelectedId(nextId ? String(nextId) : "");
    return nextId;
  }, [selectedId]);

  const loadInvestmentData = useCallback(
    async (id = selectedId) => {
      if (!id) {
        setSummary(null);
        setLots([]);
        setOperations([]);
        setMovements([]);
        setSettlements([]);
        return;
      }

      const query = encodeURIComponent(id);
      const statusQuery = operationStatus
        ? `&estado=${encodeURIComponent(operationStatus)}`
        : "";

      const [summaryData, lotsData, operationsData, movementsData, settlementsData] =
        await Promise.all([
          apiJson(`/inversiones/resumen?id_inversion=${query}`),
          apiJson(`/inversiones/lotes?id_inversion=${query}`),
          apiJson(
            `/inversiones/operaciones?id_inversion=${query}${statusQuery}&limit=100`
          ),
          apiJson(`/inversiones/movimientos?id_inversion=${query}`),
          apiJson(`/inversiones/liquidaciones?id_inversion=${query}`),
        ]);

      setSummary(summaryData);
      setLots(lotsData.items || []);
      setOperations(operationsData.items || []);
      setMovements(movementsData.items || []);
      setSettlements(settlementsData.items || []);
    },
    [operationStatus, selectedId]
  );

  const refreshAll = useCallback(
    async (preferredId = null) => {
      setLoading(true);
      try {
        const id = await loadCatalogs(preferredId);
        if (id) await loadInvestmentData(id);
      } catch (error) {
        notify(error.message, "err");
      } finally {
        setLoading(false);
      }
    },
    [loadCatalogs, loadInvestmentData, notify]
  );

  // traer datos al abrir y al cambiar la inversión elegida o su filtro
  useEffect(() => {
    refreshAll(); // eslint-disable-line react-hooks/set-state-in-effect
  }, []); // eslint-disable-line react-hooks/exhaustive-deps

  useEffect(() => {
    if (!selectedId) return;
    setLoading(true); // eslint-disable-line react-hooks/set-state-in-effect
    loadInvestmentData(selectedId)
      .catch((error) => notify(error.message, "err"))
      .finally(() => setLoading(false));
  }, [selectedId, operationStatus]); // eslint-disable-line react-hooks/exhaustive-deps

  async function submitOwner(event) {
    event.preventDefault();
    setSaving(true);
    try {
      await apiJson("/inversiones/inversionistas", {
        method: "POST",
        body: JSON.stringify(ownerForm),
      });
      setOwnerForm({ nombre: "", documento: "", email: "", telefono: "" });
      await loadCatalogs();
      notify("Inversionista creado correctamente.");
    } catch (error) {
      notify(error.message, "err");
    } finally {
      setSaving(false);
    }
  }

  async function submitInvestment(event) {
    event.preventDefault();
    setSaving(true);
    try {
      const data = await apiJson("/inversiones", {
        method: "POST",
        body: JSON.stringify(investmentForm),
      });
      setModal(null);
      setInvestmentForm((current) => ({
        ...current,
        id_propietario: "",
        id_producto: "",
        aporte_inicial: "",
        referencia_aporte: "",
        descripcion: "",
      }));
      await refreshAll(data.id_inversion);
      notify(`Inversion ${data.codigo} creada correctamente.`);
    } catch (error) {
      notify(error.message, "err");
    } finally {
      setSaving(false);
    }
  }

  async function submitContribution(event) {
    event.preventDefault();
    setSaving(true);
    try {
      await apiJson(`/inversiones/${selectedId}/aportes`, {
        method: "POST",
        body: JSON.stringify(contributionForm),
      });
      setModal(null);
      setContributionForm({
        fecha_aporte: today(),
        valor_aporte: "",
        referencia: "",
        observacion: "",
      });
      await refreshAll(selectedId);
      notify("Aporte registrado correctamente.");
    } catch (error) {
      notify(error.message, "err");
    } finally {
      setSaving(false);
    }
  }

  async function submitEntry(event) {
    event.preventDefault();
    setSaving(true);
    try {
      const data = await apiJson(`/inversiones/${selectedId}/ingreso`, {
        method: "POST",
        body: JSON.stringify(entryForm),
      });
      setModal(null);
      setEntryForm({
        numero_factura: "",
        fecha_compra: today(),
        id_bodega: "1",
        cantidad: "",
        costo_unitario: "",
        observacion: "",
      });
      await refreshAll(selectedId);
      notify(`Ingreso registrado en el lote ${data.codigo_lote}.`);
    } catch (error) {
      notify(error.message, "err");
    } finally {
      setSaving(false);
    }
  }

  async function submitSettlement(event) {
    event.preventDefault();
    setSaving(true);
    try {
      const data = await apiJson(`/inversiones/${selectedId}/liquidaciones`, {
        method: "POST",
        body: JSON.stringify(settlementForm),
      });
      setModal(null);
      await refreshAll(selectedId);
      notify(
        `${data.codigo}: ${data.operaciones} operaciones por ${money(
          data.valor_inversionista
        )}.`
      );
    } catch (error) {
      notify(error.message, "err");
    } finally {
      setSaving(false);
    }
  }

  async function changeSettlementStatus(item, status) {
    let reference = "";
    if (status === "PAGADA") {
      reference = window.prompt(
        "Referencia o comprobante del pago al inversionista:"
      );
      if (!reference) return;
    }

    if (
      !window.confirm(
        `Confirmas cambiar ${item.codigo} al estado ${status}?`
      )
    ) {
      return;
    }

    try {
      await apiJson(`/inversiones/liquidaciones/${item.id_liquidacion}/estado`, {
        method: "PATCH",
        body: JSON.stringify({
          estado: status,
          referencia_pago: reference,
        }),
      });
      await refreshAll(selectedId);
      notify(`Liquidacion actualizada a ${status}.`);
    } catch (error) {
      notify(error.message, "err");
    }
  }

  const kpis = summary?.kpis || {};

  return (
    <div className="inv-page">
      {message && (
        <div className={`inv-toast ${message.type}`}>{message.text}</div>
      )}

      <section className="inv-hero">
        <div>
          <span className="inv-kicker">Capital e inventario de terceros</span>
          <h2>Inversiones</h2>
          <p>
            Controla propiedad, ubicacion, ventas, cartera, utilidad y pagos sin
            mezclar los lotes del inversionista con los de la empresa.
          </p>
        </div>

        <div className="inv-hero-actions">
          <label>
            <span>Inversion activa</span>
            <select
              value={selectedId}
              onChange={(event) => setSelectedId(event.target.value)}
            >
              <option value="">Seleccionar inversion</option>
              {catalogs.inversiones.map((item) => (
                <option key={item.id_inversion} value={item.id_inversion}>
                  {item.codigo} - {item.propietario_nombre} - {item.producto_nombre}
                </option>
              ))}
            </select>
          </label>

          <button type="button" onClick={() => setModal("investment")}>
            Nueva inversion
          </button>
        </div>
      </section>

      {selectedInvestment && (
        <section className="inv-current">
          <div>
            <span>Propietario</span>
            <strong>{selectedInvestment.propietario_nombre}</strong>
          </div>
          <div>
            <span>Producto</span>
            <strong>{selectedInvestment.producto_nombre}</strong>
          </div>
          <div>
            <span>Acuerdo</span>
            <strong>{agreementText(selectedInvestment)}</strong>
          </div>
          <div>
            <span>Estado</span>
            <strong className={`inv-status ${statusClass(selectedInvestment.estado)}`}>
              {selectedInvestment.estado}
            </strong>
          </div>
        </section>
      )}

      <nav className="inv-tabs">
        {tabs.map(([value, label]) => (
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

      {loading ? (
        <div className="inv-loading">Cargando informacion de la inversion...</div>
      ) : !selectedInvestment && tab !== "configuracion" ? (
        <EmptyState
          title="Todavia no hay una inversion seleccionada"
          text="Crea el inversionista y luego registra la primera inversion."
        />
      ) : (
        <>
          {tab === "resumen" && (
            <div className="inv-stack">
              <section className="inv-actions-row">
                <button type="button" onClick={() => setModal("contribution")}>
                  Registrar aporte
                </button>
                <button type="button" onClick={() => setModal("entry")}>
                  Ingresar mercancia
                </button>
                <button type="button" onClick={() => setModal("settlement")}>
                  Generar liquidacion
                </button>
              </section>

              <section className="inv-kpi-grid">
                <article>
                  <span>Capital aportado</span>
                  <strong>{money(kpis.capital_aportado)}</strong>
                  <small>Disponible: {money(kpis.capital_disponible)}</small>
                </article>
                <article>
                  <span>Inventario disponible</span>
                  <strong>{money(kpis.valor_inventario)}</strong>
                  <small>{number(kpis.unidades_disponibles)} unidades</small>
                </article>
                <article>
                  <span>Ventas realizadas</span>
                  <strong>{money(kpis.ventas_realizadas)}</strong>
                  <small>{number(kpis.unidades_vendidas)} unidades</small>
                </article>
                <article>
                  <span>Dinero cobrado</span>
                  <strong>{money(kpis.ventas_cobradas)}</strong>
                  <small>Cartera: {money(kpis.cartera_pendiente)}</small>
                </article>
                <article>
                  <span>Utilidad inversionista</span>
                  <strong>{money(kpis.utilidad_inversionista)}</strong>
                  <small>Empresa: {money(kpis.participacion_empresa)}</small>
                </article>
                <article>
                  <span>Por liquidar</span>
                  <strong>{money(kpis.valor_por_liquidar)}</strong>
                  <small>Ya pagado: {money(kpis.valor_pagado_inversionista)}</small>
                </article>
              </section>

              <section className="inv-two-column">
                <article className="inv-panel">
                  <header>
                    <div>
                      <span className="inv-kicker">Estado comercial</span>
                      <h3>Recorrido de la inversion</h3>
                    </div>
                  </header>
                  <div className="inv-flow">
                    <div>
                      <span>Comprado</span>
                      <strong>{number(kpis.unidades_compradas)}</strong>
                    </div>
                    <i>→</i>
                    <div>
                      <span>Disponible</span>
                      <strong>{number(kpis.unidades_disponibles)}</strong>
                    </div>
                    <i>→</i>
                    <div>
                      <span>En transito</span>
                      <strong>{number(kpis.unidades_transito)}</strong>
                    </div>
                    <i>→</i>
                    <div>
                      <span>Vendido</span>
                      <strong>{number(kpis.unidades_vendidas)}</strong>
                    </div>
                  </div>
                </article>

                <article className="inv-panel">
                  <header>
                    <div>
                      <span className="inv-kicker">Regla financiera</span>
                      <h3>Cuando se reconoce la utilidad</h3>
                    </div>
                  </header>
                  <p className="inv-note">
                    La utilidad y el valor por entregar se reconocen cuando el
                    cliente paga. Las ventas a credito permanecen en cartera y no
                    entran en una liquidacion hasta su cobro.
                  </p>
                  <dl className="inv-definition-list">
                    <div>
                      <dt>Cobrado al inversionista</dt>
                      <dd>{money(kpis.valor_cobrado_inversionista)}</dd>
                    </div>
                    <div>
                      <dt>En liquidacion</dt>
                      <dd>{money(kpis.valor_en_liquidacion)}</dd>
                    </div>
                    <div>
                      <dt>Pagado</dt>
                      <dd>{money(kpis.valor_pagado_inversionista)}</dd>
                    </div>
                  </dl>
                </article>
              </section>
            </div>
          )}

          {tab === "inventario" && (
            <section className="inv-panel">
              <header>
                <div>
                  <span className="inv-kicker">Propiedad por lote</span>
                  <h3>Inventario del inversionista</h3>
                </div>
                <button type="button" onClick={() => setModal("entry")}>
                  Ingresar mercancia
                </button>
              </header>

              {lots.length === 0 ? (
                <EmptyState
                  title="No hay lotes propios"
                  text="Registra el primer ingreso de mercancia de esta inversion."
                />
              ) : (
                <div className="inv-table-wrap">
                  <table className="inv-table">
                    <thead>
                      <tr>
                        <th>Lote</th>
                        <th>Bodega</th>
                        <th>Disponible</th>
                        <th>En transito</th>
                        <th>Costo</th>
                        <th>Valor disponible</th>
                        <th>Ubicacion</th>
                      </tr>
                    </thead>
                    <tbody>
                      {lots.map((item) => (
                        <tr key={`${item.id_lote}-${item.id_bodega}`}>
                          <td>
                            <strong>{item.codigo_lote_inversion || `#${item.id_lote}`}</strong>
                            <small>Entrada {dateText(item.fecha_ingreso)}</small>
                          </td>
                          <td>{item.bodega}</td>
                          <td>{number(item.stock_bodega)}</td>
                          <td>{number(item.cantidad_transito)}</td>
                          <td>{money(item.precio_compra)}</td>
                          <td>{money(item.stock_bodega * item.precio_compra)}</td>
                          <td>{item.ubicacion || "Sin asignar"}</td>
                        </tr>
                      ))}
                    </tbody>
                  </table>
                </div>
              )}
            </section>
          )}

          {tab === "ventas" && (
            <section className="inv-panel">
              <header className="inv-filter-header">
                <div>
                  <span className="inv-kicker">Seguimiento automatico por lote</span>
                  <h3>Ventas y cartera</h3>
                </div>
                <label>
                  <span>Estado</span>
                  <select
                    value={operationStatus}
                    onChange={(event) => setOperationStatus(event.target.value)}
                  >
                    <option value="">Todos</option>
                    <option value="COBRADO">Cobrado</option>
                    <option value="PENDIENTE_COBRO">Pendiente de cobro</option>
                    <option value="ANULADO">Anulado</option>
                  </select>
                </label>
              </header>

              {operations.length === 0 ? (
                <EmptyState
                  title="No hay ventas registradas"
                  text="Cuando se venda un lote de esta inversion, aparecera aqui automaticamente."
                />
              ) : (
                <div className="inv-table-wrap">
                  <table className="inv-table">
                    <thead>
                      <tr>
                        <th>Fecha</th>
                        <th>Documento</th>
                        <th>Tipo</th>
                        <th>Lote</th>
                        <th>Cantidad</th>
                        <th>Venta</th>
                        <th>Utilidad</th>
                        <th>Empresa</th>
                        <th>Inversionista</th>
                        <th>Estado</th>
                      </tr>
                    </thead>
                    <tbody>
                      {operations.map((item) => (
                        <tr key={item.id_operacion}>
                          <td>
                            {dateText(item.fecha_venta)}
                            <small>
                              Cobro: {item.fecha_cobro ? dateText(item.fecha_cobro) : "Pendiente"}
                            </small>
                          </td>
                          <td>{item.id_documento || item.origen_id}</td>
                          <td>{item.tipo_origen.replaceAll("_", " ")}</td>
                          <td>#{item.id_lote}</td>
                          <td>{number(item.cantidad)}</td>
                          <td>{money(item.venta_total)}</td>
                          <td>{money(item.utilidad_bruta)}</td>
                          <td>{money(item.participacion_empresa)}</td>
                          <td>
                            <strong>{money(item.valor_inversionista)}</strong>
                            <small>
                              Utilidad: {money(item.utilidad_inversionista)}
                            </small>
                          </td>
                          <td>
                            <span className={`inv-status ${statusClass(item.estado_financiero)}`}>
                              {item.estado_financiero.replaceAll("_", " ")}
                            </span>
                            {item.incluida_liquidacion && (
                              <small>{item.liquidacion_codigo}</small>
                            )}
                          </td>
                        </tr>
                      ))}
                    </tbody>
                  </table>
                </div>
              )}
            </section>
          )}

          {tab === "liquidaciones" && (
            <section className="inv-panel">
              <header>
                <div>
                  <span className="inv-kicker">Cierre y pago</span>
                  <h3>Liquidaciones</h3>
                </div>
                <button type="button" onClick={() => setModal("settlement")}>
                  Generar liquidacion
                </button>
              </header>

              {settlements.length === 0 ? (
                <EmptyState
                  title="No hay liquidaciones"
                  text="Agrupa ventas cobradas por periodo para aprobar y pagar al inversionista."
                />
              ) : (
                <div className="inv-settlement-grid">
                  {settlements.map((item) => (
                    <article key={item.id_liquidacion} className="inv-settlement-card">
                      <header>
                        <div>
                          <strong>{item.codigo}</strong>
                          <span>
                            {dateText(item.fecha_desde)} - {dateText(item.fecha_hasta)}
                          </span>
                        </div>
                        <span className={`inv-status ${statusClass(item.estado)}`}>
                          {item.estado}
                        </span>
                      </header>
                      <dl>
                        <div>
                          <dt>Ventas cobradas</dt>
                          <dd>{money(item.venta_total)}</dd>
                        </div>
                        <div>
                          <dt>Participacion empresa</dt>
                          <dd>{money(item.participacion_empresa)}</dd>
                        </div>
                        <div>
                          <dt>Utilidad inversionista</dt>
                          <dd>{money(item.utilidad_inversionista)}</dd>
                        </div>
                        <div className="total">
                          <dt>Valor a pagar</dt>
                          <dd>{money(item.valor_inversionista)}</dd>
                        </div>
                      </dl>
                      <small>{item.operaciones} operaciones incluidas</small>
                      <footer>
                        {item.estado === "PENDIENTE" && (
                          <>
                            <button
                              type="button"
                              onClick={() => changeSettlementStatus(item, "APROBADA")}
                            >
                              Aprobar
                            </button>
                            <button
                              type="button"
                              className="danger"
                              onClick={() => changeSettlementStatus(item, "ANULADA")}
                            >
                              Anular
                            </button>
                          </>
                        )}
                        {item.estado === "APROBADA" && (
                          <button
                            type="button"
                            onClick={() => changeSettlementStatus(item, "PAGADA")}
                          >
                            Marcar pagada
                          </button>
                        )}
                        {item.referencia_pago && (
                          <span>Comprobante: {item.referencia_pago}</span>
                        )}
                      </footer>
                    </article>
                  ))}
                </div>
              )}
            </section>
          )}

          {tab === "movimientos" && (
            <section className="inv-panel">
              <header>
                <div>
                  <span className="inv-kicker">Trazabilidad</span>
                  <h3>Movimientos de la inversion</h3>
                </div>
              </header>

              <div className="inv-timeline">
                {movements.length === 0 ? (
                  <EmptyState
                    title="Sin movimientos"
                    text="Los aportes, compras, ventas, cobros y liquidaciones apareceran aqui."
                  />
                ) : (
                  movements.map((item) => (
                    <article key={item.id_movimiento}>
                      <div className="inv-timeline-dot" />
                      <div>
                        <header>
                          <strong>{item.tipo.replaceAll("_", " ")}</strong>
                          <time>{dateText(item.fecha)}</time>
                        </header>
                        <p>{item.observacion || item.referencia || "Movimiento registrado"}</p>
                        <span>
                          {item.cantidad != null && `${number(item.cantidad)} un. · `}
                          {money(item.valor)}
                          {item.id_lote ? ` · Lote #${item.id_lote}` : ""}
                        </span>
                      </div>
                    </article>
                  ))
                )}
              </div>
            </section>
          )}

          {tab === "configuracion" && (
            <div className="inv-two-column inv-config-grid">
              <section className="inv-panel">
                <header>
                  <div>
                    <span className="inv-kicker">Persona propietaria</span>
                    <h3>Crear inversionista</h3>
                  </div>
                </header>
                <form className="inv-form-grid" onSubmit={submitOwner}>
                  <Field label="Nombre" wide>
                    <input
                      value={ownerForm.nombre}
                      onChange={(event) =>
                        setOwnerForm({ ...ownerForm, nombre: event.target.value })
                      }
                      required
                    />
                  </Field>
                  <Field label="Documento">
                    <input
                      value={ownerForm.documento}
                      onChange={(event) =>
                        setOwnerForm({ ...ownerForm, documento: event.target.value })
                      }
                    />
                  </Field>
                  <Field label="Telefono">
                    <input
                      value={ownerForm.telefono}
                      onChange={(event) =>
                        setOwnerForm({ ...ownerForm, telefono: event.target.value })
                      }
                    />
                  </Field>
                  <Field label="Correo" wide>
                    <input
                      type="email"
                      value={ownerForm.email}
                      onChange={(event) =>
                        setOwnerForm({ ...ownerForm, email: event.target.value })
                      }
                    />
                  </Field>
                  <div className="inv-form-actions inv-field-wide">
                    <button type="submit" disabled={saving}>
                      Guardar inversionista
                    </button>
                  </div>
                </form>
              </section>

              <section className="inv-panel">
                <header>
                  <div>
                    <span className="inv-kicker">Reglas del modulo</span>
                    <h3>Politica aplicada</h3>
                  </div>
                </header>
                <ul className="inv-policy-list">
                  <li>Los lotes existentes siguen siendo propiedad de la empresa.</li>
                  <li>Los lotes de inversion conservan el propietario aunque cambien de bodega.</li>
                  <li>La seleccion de lote durante la venta es manual y muestra el propietario.</li>
                  <li>Una venta a credito no entra a liquidacion hasta ser cobrada.</li>
                  <li>Las liquidaciones se generan por periodo y requieren aprobacion y pago.</li>
                </ul>
                <button type="button" onClick={() => setModal("investment")}>
                  Crear nueva inversion
                </button>
              </section>
            </div>
          )}
        </>
      )}

      {modal === "investment" && (
        <Modal title="Crear nueva inversion" onClose={() => setModal(null)}>
          <form className="inv-form-grid" onSubmit={submitInvestment}>
            <Field label="Inversionista" wide>
              <select
                value={investmentForm.id_propietario}
                onChange={(event) =>
                  setInvestmentForm({
                    ...investmentForm,
                    id_propietario: event.target.value,
                  })
                }
                required
              >
                <option value="">Seleccionar inversionista</option>
                {catalogs.inversionistas.map((item) => (
                  <option key={item.id_propietario} value={item.id_propietario}>
                    {item.nombre}
                  </option>
                ))}
              </select>
            </Field>
            <Field label="Producto" wide>
              <select
                value={investmentForm.id_producto}
                onChange={(event) =>
                  setInvestmentForm({
                    ...investmentForm,
                    id_producto: event.target.value,
                  })
                }
                required
              >
                <option value="">Seleccionar producto</option>
                {catalogs.productos.map((item) => (
                  <option key={item.id_producto} value={item.id_producto}>
                    {item.nombre}
                  </option>
                ))}
              </select>
            </Field>
            <Field label="Fecha de inicio">
              <input
                type="date"
                value={investmentForm.fecha_inicio}
                onChange={(event) =>
                  setInvestmentForm({
                    ...investmentForm,
                    fecha_inicio: event.target.value,
                  })
                }
                required
              />
            </Field>
            <Field label="Liquidacion">
              <select
                value={investmentForm.periodicidad_liquidacion}
                onChange={(event) =>
                  setInvestmentForm({
                    ...investmentForm,
                    periodicidad_liquidacion: event.target.value,
                  })
                }
              >
                <option value="MENSUAL">Mensual</option>
                <option value="QUINCENAL">Quincenal</option>
                <option value="SEMANAL">Semanal</option>
                <option value="MANUAL">Manual</option>
              </select>
            </Field>
            <Field label="Acuerdo con la empresa" wide>
              <select
                value={investmentForm.tipo_acuerdo}
                onChange={(event) =>
                  setInvestmentForm({
                    ...investmentForm,
                    tipo_acuerdo: event.target.value,
                  })
                }
              >
                <option value="PORCENTAJE_UTILIDAD">Porcentaje de utilidad</option>
                <option value="PORCENTAJE_VENTA">Porcentaje de venta</option>
                <option value="VALOR_FIJO_UNIDAD">Valor fijo por unidad</option>
                <option value="SIN_COMISION">Sin comision</option>
              </select>
            </Field>
            <Field
              label={
                investmentForm.tipo_acuerdo === "VALOR_FIJO_UNIDAD"
                  ? "Valor por unidad"
                  : "Porcentaje para la empresa"
              }
            >
              <input
                type="number"
                min="0"
                step="0.01"
                value={investmentForm.valor_acuerdo}
                onChange={(event) =>
                  setInvestmentForm({
                    ...investmentForm,
                    valor_acuerdo: event.target.value,
                  })
                }
                disabled={investmentForm.tipo_acuerdo === "SIN_COMISION"}
              />
            </Field>
            <Field label="Aporte inicial">
              <input
                type="number"
                min="0"
                step="0.01"
                value={investmentForm.aporte_inicial}
                onChange={(event) =>
                  setInvestmentForm({
                    ...investmentForm,
                    aporte_inicial: event.target.value,
                  })
                }
              />
            </Field>
            <Field label="Referencia del aporte" wide>
              <input
                value={investmentForm.referencia_aporte}
                onChange={(event) =>
                  setInvestmentForm({
                    ...investmentForm,
                    referencia_aporte: event.target.value,
                  })
                }
              />
            </Field>
            <Field label="Descripcion" wide>
              <textarea
                value={investmentForm.descripcion}
                onChange={(event) =>
                  setInvestmentForm({
                    ...investmentForm,
                    descripcion: event.target.value,
                  })
                }
              />
            </Field>
            <div className="inv-form-actions inv-field-wide">
              <button type="button" className="secondary" onClick={() => setModal(null)}>
                Cancelar
              </button>
              <button type="submit" disabled={saving}>
                Crear inversion
              </button>
            </div>
          </form>
        </Modal>
      )}

      {modal === "contribution" && (
        <Modal title="Registrar aporte de capital" onClose={() => setModal(null)}>
          <form className="inv-form-grid" onSubmit={submitContribution}>
            <Field label="Fecha">
              <input
                type="date"
                value={contributionForm.fecha_aporte}
                onChange={(event) =>
                  setContributionForm({
                    ...contributionForm,
                    fecha_aporte: event.target.value,
                  })
                }
                required
              />
            </Field>
            <Field label="Valor aportado">
              <input
                type="number"
                min="0.01"
                step="0.01"
                value={contributionForm.valor_aporte}
                onChange={(event) =>
                  setContributionForm({
                    ...contributionForm,
                    valor_aporte: event.target.value,
                  })
                }
                required
              />
            </Field>
            <Field label="Referencia" wide>
              <input
                value={contributionForm.referencia}
                onChange={(event) =>
                  setContributionForm({
                    ...contributionForm,
                    referencia: event.target.value,
                  })
                }
              />
            </Field>
            <Field label="Observacion" wide>
              <textarea
                value={contributionForm.observacion}
                onChange={(event) =>
                  setContributionForm({
                    ...contributionForm,
                    observacion: event.target.value,
                  })
                }
              />
            </Field>
            <div className="inv-form-actions inv-field-wide">
              <button type="button" className="secondary" onClick={() => setModal(null)}>
                Cancelar
              </button>
              <button type="submit" disabled={saving}>Registrar aporte</button>
            </div>
          </form>
        </Modal>
      )}

      {modal === "entry" && (
        <Modal title="Ingresar mercancia de la inversion" onClose={() => setModal(null)}>
          <form className="inv-form-grid" onSubmit={submitEntry}>
            <div className="inv-info-box inv-field-wide">
              <strong>{selectedInvestment?.producto_nombre}</strong>
              <span>
                Se creara un lote exclusivo de {selectedInvestment?.propietario_nombre}.
              </span>
            </div>
            <Field label="Numero de factura">
              <input
                type="number"
                min="1"
                value={entryForm.numero_factura}
                onChange={(event) =>
                  setEntryForm({ ...entryForm, numero_factura: event.target.value })
                }
                required
              />
            </Field>
            <Field label="Fecha de compra">
              <input
                type="date"
                value={entryForm.fecha_compra}
                onChange={(event) =>
                  setEntryForm({ ...entryForm, fecha_compra: event.target.value })
                }
                required
              />
            </Field>
            <Field label="Bodega de destino" wide>
              <select
                value={entryForm.id_bodega}
                onChange={(event) =>
                  setEntryForm({ ...entryForm, id_bodega: event.target.value })
                }
                required
              >
                {catalogs.bodegas.map((item) => (
                  <option key={item.id_bodega} value={item.id_bodega}>
                    {item.nombre}
                  </option>
                ))}
              </select>
            </Field>
            <Field label="Cantidad">
              <input
                type="number"
                min="0.01"
                step="0.01"
                value={entryForm.cantidad}
                onChange={(event) =>
                  setEntryForm({ ...entryForm, cantidad: event.target.value })
                }
                required
              />
            </Field>
            <Field label="Costo unitario">
              <input
                type="number"
                min="0.01"
                step="0.01"
                value={entryForm.costo_unitario}
                onChange={(event) =>
                  setEntryForm({ ...entryForm, costo_unitario: event.target.value })
                }
                required
              />
            </Field>
            <div className="inv-entry-total inv-field-wide">
              <span>Capital utilizado en esta compra</span>
              <strong>
                {money(Number(entryForm.cantidad || 0) * Number(entryForm.costo_unitario || 0))}
              </strong>
            </div>
            <Field label="Observacion" wide>
              <textarea
                value={entryForm.observacion}
                onChange={(event) =>
                  setEntryForm({ ...entryForm, observacion: event.target.value })
                }
              />
            </Field>
            <div className="inv-form-actions inv-field-wide">
              <button type="button" className="secondary" onClick={() => setModal(null)}>
                Cancelar
              </button>
              <button type="submit" disabled={saving}>Confirmar ingreso</button>
            </div>
          </form>
        </Modal>
      )}

      {modal === "settlement" && (
        <Modal title="Generar liquidacion" onClose={() => setModal(null)}>
          <form className="inv-form-grid" onSubmit={submitSettlement}>
            <div className="inv-info-box inv-field-wide">
              <strong>Solo ventas cobradas</strong>
              <span>
                No se incluiran operaciones a credito pendientes ni ventas ya liquidadas.
              </span>
            </div>
            <Field label="Desde">
              <input
                type="date"
                value={settlementForm.fecha_desde}
                onChange={(event) =>
                  setSettlementForm({
                    ...settlementForm,
                    fecha_desde: event.target.value,
                  })
                }
                required
              />
            </Field>
            <Field label="Hasta">
              <input
                type="date"
                value={settlementForm.fecha_hasta}
                onChange={(event) =>
                  setSettlementForm({
                    ...settlementForm,
                    fecha_hasta: event.target.value,
                  })
                }
                required
              />
            </Field>
            <Field label="Observacion" wide>
              <textarea
                value={settlementForm.observacion}
                onChange={(event) =>
                  setSettlementForm({
                    ...settlementForm,
                    observacion: event.target.value,
                  })
                }
              />
            </Field>
            <div className="inv-form-actions inv-field-wide">
              <button type="button" className="secondary" onClick={() => setModal(null)}>
                Cancelar
              </button>
              <button type="submit" disabled={saving}>Generar liquidacion</button>
            </div>
          </form>
        </Modal>
      )}
    </div>
  );
}

export default Inversiones;
