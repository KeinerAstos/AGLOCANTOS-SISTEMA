import { useMemo, useRef, useState } from "react";
import { apiFetch } from "../api/client.js";

let sequence = 0;

function nuevaFila(overrides = {}) {
  sequence += 1;

  return {
    uid: `bulk-${Date.now()}-${sequence}`,
    busqueda: "",
    resultados: [],
    indiceResultado: 0,
    producto: null,
    lotes: [],
    destino: "",
    cantidad: "",
    precio: "",
    loading: false,
    error: "",
    ...overrides,
  };
}

function numero(value) {
  const parsed = Number(value);
  return Number.isFinite(parsed) ? parsed : 0;
}

function normalizarTexto(value) {
  return String(value || "")
    .trim()
    .toLocaleLowerCase("es-CO")
    .normalize("NFD")
    .replace(/[\u0300-\u036f]/g, "");
}

function IngresoMasivoInventario({
  mostrarToast,
  formatearMoneda,
  onCompletado,
}) {
  const hoy = new Date().toISOString().split("T")[0];
  const [idCompra, setIdCompra] = useState("");
  const [fechaCompra, setFechaCompra] = useState(hoy);
  const [filas, setFilas] = useState([nuevaFila()]);
  const [guardando, setGuardando] = useState(false);
  const [mostrarPegado, setMostrarPegado] = useState(false);
  const [textoPegado, setTextoPegado] = useState("");
  const [procesandoPegado, setProcesandoPegado] = useState(false);
  const refs = useRef({});
  const timers = useRef({});

  const actualizarFila = (uid, cambios) => {
    setFilas((prev) =>
      prev.map((fila) => (fila.uid === uid ? { ...fila, ...cambios } : fila))
    );
  };

  const registrarRef = (uid, campo) => (element) => {
    const key = `${uid}:${campo}`;

    if (element) {
      refs.current[key] = element;
    } else {
      delete refs.current[key];
    }
  };

  const enfocar = (uid, campo) => {
    window.requestAnimationFrame(() => {
      refs.current[`${uid}:${campo}`]?.focus();
    });
  };

  const agregarFila = (focus = true) => {
    const fila = nuevaFila();
    setFilas((prev) => [...prev, fila]);

    if (focus) {
      enfocar(fila.uid, "producto");
    }
  };

  const eliminarFila = (uid) => {
    setFilas((prev) => {
      const nuevas = prev.filter((fila) => fila.uid !== uid);
      return nuevas.length > 0 ? nuevas : [nuevaFila()];
    });
  };

  const cargarLotes = async (idProducto) => {
    const response = await apiFetch(`/inventario/lotes/${idProducto}`);
    const data = await response.json().catch(() => null);

    if (!response.ok || !Array.isArray(data)) {
      throw new Error(data?.message || data?.error || "No se pudieron cargar los lotes");
    }

    return data;
  };

  const resolverDestino = (lotes, costoPreferido, precioProducto) => {
    const costo = numero(costoPreferido);

    if (lotes.length === 0) {
      return {
        destino: "nuevo",
        precio: costo > 0 ? String(costo) : String(precioProducto || ""),
      };
    }

    if (costo > 0) {
      const loteMismoCosto = lotes.find(
        (lote) => Math.abs(numero(lote.precio_compra) - costo) < 0.01
      );

      if (loteMismoCosto) {
        return {
          destino: String(loteMismoCosto.id_lote),
          precio: String(loteMismoCosto.precio_compra || costo),
        };
      }

      return {
        destino: "nuevo",
        precio: String(costo),
      };
    }

    if (lotes.length === 1) {
      return {
        destino: String(lotes[0].id_lote),
        precio: String(lotes[0].precio_compra || precioProducto || ""),
      };
    }

    return {
      destino: "",
      precio: String(precioProducto || ""),
    };
  };

  const seleccionarProducto = async (uid, producto, costoPreferido = null) => {
    actualizarFila(uid, {
      producto,
      busqueda: producto.nombre,
      resultados: [],
      loading: true,
      error: "",
    });

    try {
      const lotes = await cargarLotes(producto.id_producto);
      const destino = resolverDestino(
        lotes,
        costoPreferido,
        producto.precio_compra
      );

      actualizarFila(uid, {
        producto,
        busqueda: producto.nombre,
        resultados: [],
        lotes,
        destino: destino.destino,
        precio: destino.precio,
        loading: false,
        error: "",
      });

      if (lotes.length > 1 && !destino.destino) {
        enfocar(uid, "destino");
      } else {
        enfocar(uid, "cantidad");
      }
    } catch (error) {
      actualizarFila(uid, {
        loading: false,
        error: error.message || "No se pudieron cargar los lotes",
      });
    }
  };

  const buscarProducto = (uid, valor) => {
    actualizarFila(uid, {
      busqueda: valor,
      producto: null,
      lotes: [],
      destino: "",
      resultados: [],
      indiceResultado: 0,
      error: "",
    });

    clearTimeout(timers.current[uid]);

    if (!valor.trim()) {
      return;
    }

    timers.current[uid] = setTimeout(async () => {
      try {
        const response = await apiFetch(
          `/inventario/search?q=${encodeURIComponent(valor.trim())}`
        );
        const data = await response.json().catch(() => null);

        actualizarFila(uid, {
          resultados: response.ok && Array.isArray(data) ? data : [],
          indiceResultado: 0,
        });
      } catch {
        actualizarFila(uid, { resultados: [] });
      }
    }, 240);
  };

  const cambiarDestino = (uid, value) => {
    setFilas((prev) =>
      prev.map((fila) => {
        if (fila.uid !== uid) return fila;

        if (value === "nuevo") {
          return {
            ...fila,
            destino: "nuevo",
            precio: fila.destino === "nuevo" ? fila.precio : "",
            error: "",
          };
        }

        const lote = fila.lotes.find(
          (item) => String(item.id_lote) === String(value)
        );

        return {
          ...fila,
          destino: value,
          precio: lote ? String(lote.precio_compra || "") : fila.precio,
          error: "",
        };
      })
    );
  };

  const moverEntreCampos = (event, index, campo) => {
    const fila = filas[index];
    if (!fila) return;

    const campos = ["producto", "destino", "cantidad", "precio"];
    const posicion = campos.indexOf(campo);

    if (event.key === "ArrowLeft" && posicion > 0) {
      event.preventDefault();
      enfocar(fila.uid, campos[posicion - 1]);
      return;
    }

    if (event.key === "ArrowRight") {
      event.preventDefault();

      if (posicion < campos.length - 1) {
        enfocar(fila.uid, campos[posicion + 1]);
      }
      return;
    }

    if (event.key === "ArrowUp" && campo !== "destino" && index > 0) {
      event.preventDefault();
      enfocar(filas[index - 1].uid, campo);
      return;
    }

    if (
      event.key === "ArrowDown" &&
      campo !== "destino" &&
      index < filas.length - 1
    ) {
      event.preventDefault();
      enfocar(filas[index + 1].uid, campo);
      return;
    }

    if (event.key !== "Enter") return;

    event.preventDefault();

    if (campo === "precio" && index === filas.length - 1) {
      agregarFila(true);
      return;
    }

    if (campo === "precio" && index < filas.length - 1) {
      enfocar(filas[index + 1].uid, "producto");
      return;
    }

    enfocar(fila.uid, campos[posicion + 1]);
  };

  const tecladoProducto = (event, fila, index) => {
    if (fila.resultados.length > 0) {
      if (event.key === "ArrowDown") {
        event.preventDefault();
        actualizarFila(fila.uid, {
          indiceResultado: Math.min(
            fila.indiceResultado + 1,
            fila.resultados.length - 1
          ),
        });
        return;
      }

      if (event.key === "ArrowUp") {
        event.preventDefault();
        actualizarFila(fila.uid, {
          indiceResultado: Math.max(fila.indiceResultado - 1, 0),
        });
        return;
      }

      if (event.key === "Enter") {
        event.preventDefault();
        const seleccionado = fila.resultados[fila.indiceResultado];
        if (seleccionado) seleccionarProducto(fila.uid, seleccionado);
        return;
      }

      if (event.key === "Escape") {
        event.preventDefault();
        actualizarFila(fila.uid, { resultados: [] });
        return;
      }
    }

    if (event.key === "Enter" && fila.producto) {
      event.preventDefault();
      enfocar(fila.uid, fila.destino ? "cantidad" : "destino");
      return;
    }

    moverEntreCampos(event, index, "producto");
  };

  const errorFila = (fila) => {
    const tieneContenido =
      fila.producto ||
      fila.busqueda.trim() ||
      fila.cantidad ||
      fila.precio ||
      fila.destino;

    if (!tieneContenido) return "";
    if (!fila.producto) return "Selecciona un producto de la lista";
    if (!fila.destino) return "Selecciona el lote de destino";
    if (numero(fila.cantidad) <= 0) return "Cantidad invalida";
    if (numero(fila.precio) <= 0) return "Costo invalido";
    return "";
  };

  const resumen = useMemo(() => {
    const conDatos = filas.filter(
      (fila) =>
        fila.producto ||
        fila.busqueda.trim() ||
        fila.cantidad ||
        fila.precio ||
        fila.destino
    );
    const validas = conDatos.filter((fila) => !errorFila(fila));
    const unidades = validas.reduce(
      (total, fila) => total + numero(fila.cantidad),
      0
    );
    const total = validas.reduce(
      (acumulado, fila) =>
        acumulado + numero(fila.cantidad) * numero(fila.precio),
      0
    );

    return {
      conDatos: conDatos.length,
      validas: validas.length,
      errores: conDatos.length - validas.length,
      unidades,
      total,
    };
  }, [filas]);

  const analizarLineaPegada = async (linea) => {
    const separador = linea.includes("\t")
      ? "\t"
      : linea.includes(";")
      ? ";"
      : null;
    const partes = separador
      ? linea.split(separador)
      : linea.trim().split(/\s{2,}/);

    const nombre = String(partes[0] || "").trim();
    const cantidad = String(partes[1] || "").replace(/\s/g, "").replace(",", ".");
    const costo = String(partes[2] || "")
      .replace(/[$.\s]/g, "")
      .replace(",", ".");
    const fila = nuevaFila({
      busqueda: nombre,
      cantidad,
      precio: costo,
    });

    if (!nombre) {
      return { ...fila, error: "Nombre de producto vacio" };
    }

    try {
      const response = await apiFetch(
        `/inventario/search?q=${encodeURIComponent(nombre)}`
      );
      const productos = await response.json().catch(() => []);
      const producto = Array.isArray(productos)
        ? productos.find(
            (item) => normalizarTexto(item.nombre) === normalizarTexto(nombre)
          ) || productos[0]
        : null;

      if (!producto) {
        return { ...fila, error: "Producto no encontrado" };
      }

      const lotes = await cargarLotes(producto.id_producto);
      const destino = resolverDestino(lotes, costo, producto.precio_compra);

      return {
        ...fila,
        busqueda: producto.nombre,
        producto,
        lotes,
        destino: destino.destino,
        precio: destino.precio,
        error: destino.destino ? "" : "Selecciona el lote de destino",
      };
    } catch (error) {
      return {
        ...fila,
        error: error.message || "No fue posible procesar el producto",
      };
    }
  };

  const procesarPegado = async () => {
    const lineas = textoPegado
      .split(/\r?\n/)
      .map((linea) => linea.trim())
      .filter(Boolean)
      .filter((linea, index) => {
        if (index !== 0) return true;
        return !normalizarTexto(linea).includes("producto");
      });

    if (lineas.length === 0) {
      mostrarToast?.("No hay filas para procesar", "err");
      return;
    }

    if (lineas.length > 300) {
      mostrarToast?.("El maximo es de 300 filas por operacion", "err");
      return;
    }

    try {
      setProcesandoPegado(true);
      const procesadas = [];

      for (const linea of lineas) {
        // Procesamiento secuencial para no saturar el backend local.
        // eslint-disable-next-line no-await-in-loop
        procesadas.push(await analizarLineaPegada(linea));
      }

      setFilas(procesadas.length > 0 ? procesadas : [nuevaFila()]);
      setMostrarPegado(false);
      setTextoPegado("");

      const errores = procesadas.filter((fila) => fila.error).length;
      mostrarToast?.(
        errores > 0
          ? `${procesadas.length} filas cargadas; ${errores} requieren revision`
          : `${procesadas.length} filas cargadas correctamente`,
        errores > 0 ? "info" : "ok"
      );
    } finally {
      setProcesandoPegado(false);
    }
  };

  const limpiarTodo = () => {
    setIdCompra("");
    setFechaCompra(hoy);
    setFilas([nuevaFila()]);
    setTextoPegado("");
    setMostrarPegado(false);
  };

  const construirItems = () =>
    filas
      .filter(
        (fila) =>
          fila.producto ||
          fila.busqueda.trim() ||
          fila.cantidad ||
          fila.precio ||
          fila.destino
      )
      .map((fila) => ({
        id_producto: Number(fila.producto?.id_producto),
        id_lote_seleccionado:
          fila.destino && fila.destino !== "nuevo"
            ? Number(fila.destino)
            : null,
        crear_nuevo_lote: fila.destino === "nuevo",
        cantidad_entrada: numero(fila.cantidad),
        precio_compra_lote: numero(fila.precio),
      }));

  const enviarFactura = async (modoFactura = "nueva") => {
    const response = await apiFetch("/inventario/entrada-masiva", {
      method: "POST",
      body: JSON.stringify({
        id_compra: Number(idCompra),
        fecha_compra: fechaCompra,
        modo_factura: modoFactura,
        items: construirItems(),
      }),
    });
    const data = await response.json().catch(() => null);

    return { response, data };
  };

  const guardar = async () => {
    if (!Number.isInteger(Number(idCompra)) || Number(idCompra) <= 0) {
      mostrarToast?.("Ingresa un numero de factura valido", "err");
      return;
    }

    if (!fechaCompra) {
      mostrarToast?.("Selecciona la fecha de compra", "err");
      return;
    }

    if (resumen.conDatos === 0) {
      mostrarToast?.("Agrega al menos un producto", "err");
      return;
    }

    const errores = filas
      .map((fila, index) => ({ index, error: errorFila(fila) }))
      .filter((item) => item.error);

    if (errores.length > 0) {
      const primero = filas[errores[0].index];
      actualizarFila(primero.uid, { error: errores[0].error });
      enfocar(
        primero.uid,
        !primero.producto
          ? "producto"
          : !primero.destino
          ? "destino"
          : numero(primero.cantidad) <= 0
          ? "cantidad"
          : "precio"
      );
      mostrarToast?.(
        `Revisa ${errores.length} fila(s) antes de guardar`,
        "err"
      );
      return;
    }

    try {
      setGuardando(true);
      let { response, data } = await enviarFactura("nueva");

      if (
        response.status === 409 &&
        data?.code === "FACTURA_COMPRA_EXISTENTE"
      ) {
        const confirmar = window.confirm(
          `${data.message}\n\n¿Deseas agregar estos productos a la factura existente?`
        );

        if (!confirmar) return;

        ({ response, data } = await enviarFactura("agregar"));
      }

      if (!response.ok || data?.success === false) {
        mostrarToast?.(
          data?.message || data?.error || "No se pudo registrar la factura",
          "err"
        );
        return;
      }

      mostrarToast?.(
        `${data.message}. Total: ${formatearMoneda?.(data.costo_total || 0)}`,
        "ok"
      );
      limpiarTodo();
      await onCompletado?.();
    } catch (error) {
      console.error("ERROR ENTRADA MASIVA:", error);
      mostrarToast?.("No se pudo conectar con el servidor", "err");
    } finally {
      setGuardando(false);
    }
  };

  return (
    <section className="inv-panel inv-bulk-panel">
      <div className="inv-panel-header inv-bulk-header">
        <div>
          <h3>Ingreso multiple por factura</h3>
          <p>
            Registra varios productos con el mismo numero de factura en una sola
            operacion segura.
          </p>
        </div>

        <div className="inv-keyboard-help">
          <span>Enter: avanzar</span>
          <span>Flechas: desplazarse</span>
          <span>Esc: cerrar busqueda</span>
        </div>
      </div>

      <div className="inv-bulk-body">
        <div className="inv-bulk-document">
          <div className="inv-form-item">
            <label>N. factura de compra</label>
            <input
              type="number"
              min="1"
              value={idCompra}
              onChange={(event) => setIdCompra(event.target.value)}
              placeholder="Ej: 10254"
            />
          </div>

          <div className="inv-form-item">
            <label>Fecha de compra</label>
            <input
              type="date"
              value={fechaCompra}
              onChange={(event) => setFechaCompra(event.target.value)}
            />
          </div>

          <div className="inv-bulk-document-note">
            <strong>Una factura, muchas lineas</strong>
            <span>
              La base guardara el mismo numero de factura en cada item, sin
              reemplazar los demas productos.
            </span>
          </div>
        </div>

        <div className="inv-bulk-toolbar">
          <button
            type="button"
            className="inv-secondary-btn"
            onClick={() => agregarFila(true)}
          >
            + Agregar fila
          </button>

          <button
            type="button"
            className="inv-secondary-btn"
            onClick={() => setMostrarPegado((prev) => !prev)}
          >
            Pegar desde Excel
          </button>

          <button
            type="button"
            className="inv-link-btn"
            onClick={limpiarTodo}
          >
            Limpiar formulario
          </button>
        </div>

        {mostrarPegado && (
          <div className="inv-paste-panel">
            <div>
              <h4>Pegar filas desde Excel</h4>
              <p>
                Copia tres columnas en este orden: Producto, Cantidad y Costo
                unitario. La primera fila puede contener encabezados.
              </p>
            </div>

            <textarea
              value={textoPegado}
              onChange={(event) => setTextoPegado(event.target.value)}
              placeholder={"Producto\tCantidad\tCosto unitario\nManguera 1/2\t50\t15000"}
            />

            <div className="inv-form-actions">
              <button
                type="button"
                className="inv-secondary-btn"
                onClick={() => setMostrarPegado(false)}
              >
                Cancelar
              </button>
              <button
                type="button"
                className="inv-primary-btn"
                onClick={procesarPegado}
                disabled={procesandoPegado}
              >
                {procesandoPegado ? "Procesando..." : "Cargar filas"}
              </button>
            </div>
          </div>
        )}

        <div className="inv-bulk-table-wrap">
          <table className="inv-bulk-table">
            <thead>
              <tr>
                <th>#</th>
                <th>Producto</th>
                <th>Destino del ingreso</th>
                <th>Cantidad</th>
                <th>Costo unitario</th>
                <th>Subtotal</th>
                <th></th>
              </tr>
            </thead>

            <tbody>
              {filas.map((fila, index) => {
                const loteSeleccionado = fila.lotes.find(
                  (lote) => String(lote.id_lote) === String(fila.destino)
                );
                const error = fila.error || errorFila(fila);
                const precioBloqueado =
                  Boolean(fila.destino) && fila.destino !== "nuevo";

                return (
                  <tr key={fila.uid} className={error ? "has-error" : ""}>
                    <td className="inv-bulk-index">{index + 1}</td>

                    <td className="inv-bulk-product-cell">
                      <div className="inv-bulk-search">
                        <input
                          ref={registrarRef(fila.uid, "producto")}
                          type="text"
                          value={fila.busqueda}
                          onChange={(event) =>
                            buscarProducto(fila.uid, event.target.value)
                          }
                          onKeyDown={(event) =>
                            tecladoProducto(event, fila, index)
                          }
                          placeholder="Buscar producto..."
                          autoComplete="off"
                        />

                        {fila.loading && <small>Cargando lotes...</small>}

                        {fila.resultados.length > 0 && (
                          <ul className="inv-search-results inv-bulk-results">
                            {fila.resultados.map((producto, resultIndex) => (
                              <li
                                key={producto.id_producto}
                                className={
                                  resultIndex === fila.indiceResultado
                                    ? "active"
                                    : ""
                                }
                                onMouseDown={(event) => event.preventDefault()}
                                onClick={() =>
                                  seleccionarProducto(fila.uid, producto)
                                }
                              >
                                <span>{producto.nombre}</span>
                                <small>
                                  {formatearMoneda?.(
                                    producto.precio_compra || 0
                                  )}
                                </small>
                              </li>
                            ))}
                          </ul>
                        )}
                      </div>

                      {fila.producto && (
                        <small className="inv-bulk-product-ok">
                          ID {fila.producto.id_producto} · {fila.lotes.length}{" "}
                          lote(s)
                        </small>
                      )}
                      {error && <small className="inv-bulk-error">{error}</small>}
                    </td>

                    <td>
                      <select
                        ref={registrarRef(fila.uid, "destino")}
                        value={fila.destino}
                        onChange={(event) =>
                          cambiarDestino(fila.uid, event.target.value)
                        }
                        onKeyDown={(event) => {
                          if (event.key === "Enter") {
                            event.preventDefault();
                            enfocar(fila.uid, "cantidad");
                            return;
                          }
                          moverEntreCampos(event, index, "destino");
                        }}
                        disabled={!fila.producto || fila.loading}
                      >
                        <option value="">Seleccionar...</option>
                        {fila.lotes.map((lote) => (
                          <option key={lote.id_lote} value={lote.id_lote}>
                            Lote #{lote.id_lote} · {formatearMoneda?.(
                              lote.precio_compra || 0
                            )} · Stock {numero(lote.cantidad_actual).toLocaleString(
                              "es-CO"
                            )}
                          </option>
                        ))}
                        <option value="nuevo">+ Crear nuevo lote</option>
                      </select>

                      {fila.lotes.length === 1 && fila.destino !== "nuevo" && (
                        <small className="inv-bulk-auto">
                          Lote unico asignado automaticamente
                        </small>
                      )}
                      {loteSeleccionado && (
                        <small className="inv-bulk-muted">
                          Factura anterior: {loteSeleccionado.id_compra || "N/A"}
                        </small>
                      )}
                    </td>

                    <td>
                      <input
                        ref={registrarRef(fila.uid, "cantidad")}
                        type="number"
                        min="0.01"
                        step="0.01"
                        value={fila.cantidad}
                        onChange={(event) =>
                          actualizarFila(fila.uid, {
                            cantidad: event.target.value,
                            error: "",
                          })
                        }
                        onKeyDown={(event) =>
                          moverEntreCampos(event, index, "cantidad")
                        }
                        placeholder="0"
                      />
                    </td>

                    <td>
                      <input
                        ref={registrarRef(fila.uid, "precio")}
                        type="number"
                        min="0.01"
                        step="0.01"
                        value={fila.precio}
                        readOnly={precioBloqueado}
                        onChange={(event) =>
                          actualizarFila(fila.uid, {
                            precio: event.target.value,
                            error: "",
                          })
                        }
                        onKeyDown={(event) =>
                          moverEntreCampos(event, index, "precio")
                        }
                        placeholder="0"
                        title={
                          precioBloqueado
                            ? "El costo pertenece al lote seleccionado. Escoge nuevo lote para usar otro costo."
                            : "Costo del nuevo lote"
                        }
                      />
                      {precioBloqueado && (
                        <small className="inv-bulk-muted">
                          Costo del lote seleccionado
                        </small>
                      )}
                    </td>

                    <td className="inv-bulk-subtotal">
                      {formatearMoneda?.(
                        numero(fila.cantidad) * numero(fila.precio)
                      )}
                    </td>

                    <td>
                      <button
                        type="button"
                        className="inv-bulk-remove"
                        onClick={() => eliminarFila(fila.uid)}
                        aria-label={`Eliminar fila ${index + 1}`}
                      >
                        ×
                      </button>
                    </td>
                  </tr>
                );
              })}
            </tbody>
          </table>
        </div>

        <div className="inv-bulk-summary">
          <article>
            <span>Filas listas</span>
            <strong>{resumen.validas}</strong>
          </article>
          <article>
            <span>Filas por revisar</span>
            <strong className={resumen.errores > 0 ? "stock-negativo" : ""}>
              {resumen.errores}
            </strong>
          </article>
          <article>
            <span>Unidades</span>
            <strong>{resumen.unidades.toLocaleString("es-CO")}</strong>
          </article>
          <article>
            <span>Total compra</span>
            <strong>{formatearMoneda?.(resumen.total)}</strong>
          </article>
        </div>

        <div className="inv-bulk-footer">
          <p>
            Todos los items se guardan dentro de una sola transaccion: si una fila
            falla, no se registra ninguna.
          </p>
          <button
            type="button"
            className="inv-primary-btn inv-bulk-save"
            onClick={guardar}
            disabled={guardando || resumen.validas === 0}
          >
            {guardando ? "Registrando factura..." : "Confirmar ingreso multiple"}
          </button>
        </div>
      </div>
    </section>
  );
}

export default IngresoMasivoInventario;
