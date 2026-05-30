function DashboardHome() {
  const money = (value) =>
    Number(value || 0).toLocaleString("es-CO", {
      style: "currency",
      currency: "COP",
      maximumFractionDigits: 0,
    });

  return (
    <section className="w-full">
      <div className="mb-6 flex items-start justify-between gap-5">
        <div>
          <h2 className="text-[28px] font-bold text-[var(--text)]">
            Resumen general
          </h2>
          <p className="mt-2 max-w-3xl text-sm text-[var(--text-subtle)]">
            Vista rápida del comportamiento del negocio. Desde aquí puedes revisar
            el estado del inventario, alertas de stock, cartera y clientes.
          </p>
        </div>

        <button className="h-11 rounded-xl bg-[var(--accent)] px-5 text-sm font-black text-black hover:bg-[#fdb800]">
          Actualizar panel
        </button>
      </div>

      {/* SECCIÓN SUPERIOR MODIFICADA (Acorde a tu diseño de la imagen) */}
      <div className="mb-6 grid grid-cols-2 gap-4">
        {/* Aquí cambiamos Ventas por la descripción general del Inventario */}
        <article className="rounded-2xl border border-[var(--border)] bg-[var(--surface)] p-6 shadow-[0_18px_40px_rgba(0,0,0,0.26)]">
          <span className="font-mono-app text-[10px] uppercase tracking-[1.3px] text-[var(--text-muted)]">
            Inventario General
          </span>
          <strong className="mt-3 block font-mono-app text-4xl font-bold text-[var(--text)]">
            0 <span className="text-lg font-normal text-[var(--text-muted)]">productos</span>
          </strong>
          <small className="mt-2 block text-xs text-[var(--text-muted)]">
            Total de artículos registrados en el sistema
          </small>
        </article>

        <article className="rounded-2xl border border-[var(--border)] bg-[var(--surface)] p-6 shadow-[0_18px_40px_rgba(0,0,0,0.26)]">
          <span className="font-mono-app text-[10px] uppercase tracking-[1.3px] text-[var(--text-muted)]">
            Stock Crítico
          </span>
          <strong className="mt-3 block font-mono-app text-4xl font-bold text-[var(--red)]">
            8
          </strong>
          <small className="mt-2 block text-xs text-[var(--text-muted)]">
            Productos con bajo inventario que requieren reabastecimiento
          </small>
        </article>
      </div>

      {/* TARJETAS SECUNDARIAS (Ajustadas a 2 columnas para mantener balance) */}
      <div className="mb-6 grid grid-cols-2 gap-4">
        <article className="rounded-2xl border border-[var(--border)] bg-[var(--surface)] p-5 shadow-[0_18px_40px_rgba(0,0,0,0.26)]">
          <span className="font-mono-app text-[10px] uppercase tracking-[1.3px] text-[var(--text-muted)]">
            Ventas del día (Historial)
          </span>
          <strong className="mt-3 block font-mono-app text-2xl text-[var(--text)]">
            {money(0)}
          </strong>
          <small className="mt-2 block text-xs text-[var(--text-muted)]">
            Pendiente conectar endpoint
          </small>
        </article>

        <article className="rounded-2xl border border-[var(--border)] bg-[var(--surface)] p-5 shadow-[0_18px_40px_rgba(0,0,0,0.26)]">
          <span className="font-mono-app text-[10px] uppercase tracking-[1.3px] text-[var(--text-muted)]">
            Cartera pendiente
          </span>
          <strong className="mt-3 block font-mono-app text-2xl text-[var(--accent)]">
            {money(0)}
          </strong>
          <small className="mt-2 block text-xs text-[var(--text-muted)]">
            Clientes con fianza activa
          </small>
        </article>
      </div>

      {/* ACCESOS RÁPIDOS Y ESTADO OPERATIVO */}
      <div className="grid grid-cols-[1.1fr_0.9fr] gap-5">
        <article className="rounded-2xl border border-[var(--border)] bg-[var(--surface)] shadow-[0_22px_50px_rgba(0,0,0,0.32)]">
          <div className="border-b border-[var(--border)] px-6 py-5">
            <h3 className="text-lg font-bold text-[var(--text)]">
              Accesos rápidos
            </h3>
            <p className="mt-1 text-sm text-[var(--text-muted)]">
              Operaciones frecuentes del sistema.
            </p>
          </div>

          <div className="grid grid-cols-2 gap-4 p-6">
            <a
              href="/app/ventas"
              className="rounded-2xl border border-[var(--border)] bg-[var(--surface2)] p-5 transition hover:border-[rgba(240,165,0,0.35)] hover:bg-[rgba(240,165,0,0.06)]"
            >
              <span className="text-2xl">🧾</span>
              <h4 className="mt-3 font-bold text-[var(--text)]">
                Registrar venta
              </h4>
              <p className="mt-1 text-sm text-[var(--text-muted)]">
                Crear una venta diaria y descontar inventario.
              </p>
            </a>

            <a
              href="/app/fianzas"
              className="rounded-2xl border border-[var(--border)] bg-[var(--surface2)] p-5 transition hover:border-[rgba(240,165,0,0.35)] hover:bg-[rgba(240,165,0,0.06)]"
            >
              <span className="text-2xl">💳</span>
              <h4 className="mt-3 font-bold text-[var(--text)]">
                Crear fianza
              </h4>
              <p className="mt-1 text-sm text-[var(--text-muted)]">
                Registrar factura fiada a un cliente.
              </p>
            </a>

            <a
              href="/app/inventario"
              className="rounded-2xl border border-[var(--border)] bg-[var(--surface2)] p-5 transition hover:border-[rgba(240,165,0,0.35)] hover:bg-[rgba(240,165,0,0.06)]"
            >
              <span className="text-2xl">📦</span>
              <h4 className="mt-3 font-bold text-[var(--text)]">
                Ver inventario
              </h4>
              <p className="mt-1 text-sm text-[var(--text-muted)]">
                Consultar productos, lotes y existencias.
              </p>
            </a>

            <a
              href="/app/clientes"
              className="rounded-2xl border border-[var(--border)] bg-[var(--surface2)] p-5 transition hover:border-[rgba(240,165,0,0.35)] hover:bg-[rgba(240,165,0,0.06)]"
            >
              <span className="text-2xl">👥</span>
              <h4 className="mt-3 font-bold text-[var(--text)]">
                Gestionar clientes
              </h4>
              <p className="mt-1 text-sm text-[var(--text-muted)]">
                Revisar cartera, datos y facturas pendientes.
              </p>
            </a>
          </div>
        </article>

        <article className="rounded-2xl border border-[var(--border)] bg-[var(--surface)] shadow-[0_22px_50px_rgba(0,0,0,0.32)]">
          <div className="border-b border-[var(--border)] px-6 py-5">
            <h3 className="text-lg font-bold text-[var(--text)]">
              Estado operativo
            </h3>
            <p className="mt-1 text-sm text-[var(--text-muted)]">
              Pendientes recomendados para operación.
            </p>
          </div>

          <div className="space-y-3 p-6">
            <div className="rounded-xl border border-[var(--border)] bg-[var(--surface2)] p-4">
              <div className="flex items-center justify-between">
                <strong className="text-sm text-[var(--text)]">
                  Revisar cartera
                </strong>
                <span className="rounded-full bg-[rgba(240,165,0,0.1)] px-3 py-1 text-xs font-bold text-[var(--accent)]">
                  Sugerido
                </span>
              </div>
              <p className="mt-2 text-sm text-[var(--text-muted)]">
                Validar facturas fiadas pendientes antes del cierre.
              </p>
            </div>

            <div className="rounded-xl border border-[var(--border)] bg-[var(--surface2)] p-4">
              <div className="flex items-center justify-between">
                <strong className="text-sm text-[var(--text)]">
                  Revisar stock bajo
                </strong>
                <span className="rounded-full bg-[var(--red-bg)] px-3 py-1 text-xs font-bold text-[var(--red)]">
                  Control
                </span>
              </div>
              <p className="mt-2 text-sm text-[var(--text-muted)]">
                Identificar productos con poca existencia por lote.
              </p>
            </div>

            <div className="rounded-xl border border-[var(--border)] bg-[var(--surface2)] p-4">
              <div className="flex items-center justify-between">
                <strong className="text-sm text-[var(--text)]">
                  Cierre de ventas
                </strong>
                <span className="rounded-full bg-[var(--green-bg)] px-3 py-1 text-xs font-bold text-[var(--green)]">
                  Diario
                </span>
              </div>
              <p className="mt-2 text-sm text-[var(--text-muted)]">
                Revisar ventas registradas durante el día.
              </p>
            </div>
          </div>
        </article>
      </div>
    </section>
  );
}

export default DashboardHome;