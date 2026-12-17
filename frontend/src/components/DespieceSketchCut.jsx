import {
  forwardRef,
  useEffect,
  useImperativeHandle,
  useMemo,
  useRef,
  useState,
} from "react";
import { apiFetch } from "../api/client.js";

const DespieceSketchCut = forwardRef(function DespieceSketchCut(
  {
    documentoTipo,
    documentoId,
    clienteNombre = "",
    titulo = "Despiece de corte SketchCut",
  },
  ref
) {
  const inputRef = useRef(null);
  const [archivo, setArchivo] = useState(null);
  const [previewUrl, setPreviewUrl] = useState("");
  const [analisis, setAnalisis] = useState(null);
  const [laminas, setLaminas] = useState([]);
  const [laminaActiva, setLaminaActiva] = useState(1);
  const [material, setMaterial] = useState("");
  const [espesor, setEspesor] = useState("");
  const [descripcionGeneral, setDescripcionGeneral] = useState("");
  const [despieceGuardado, setDespieceGuardado] = useState(null);
  const [analizando, setAnalizando] = useState(false);
  const [guardando, setGuardando] = useState(false);
  const [cargandoExistente, setCargandoExistente] = useState(false);
  const [mensaje, setMensaje] = useState(null);

  const documentIdNumber = Number(documentoId || 0);
  const tienePdfExistente = Boolean(despieceGuardado?.id_despiece);
  const advertenciaSobrescritura = tienePdfExistente
    ? "Esta factura ya tiene un PDF asociado. Si adjuntas un PDF nuevo y lo guardas, se sobrescribirá el archivo actual."
    : "";

  const mostrarMensaje = (texto, tipo = "info") => {
    setMensaje({ texto, tipo });
  };

  const limpiarPreviewUrl = () => {
    setPreviewUrl((actual) => {
      if (actual) URL.revokeObjectURL(actual);
      return "";
    });
  };

  const reset = () => {
    limpiarPreviewUrl();
    setArchivo(null);
    setAnalisis(null);
    setLaminas([]);
    setLaminaActiva(1);
    setMaterial("");
    setEspesor("");
    setDescripcionGeneral("");
    setDespieceGuardado(null);
    setMensaje(null);
    if (inputRef.current) inputRef.current.value = "";
  };

  useEffect(() => {
    return () => {
      if (previewUrl) URL.revokeObjectURL(previewUrl);
    };
  }, [previewUrl]);

  useEffect(() => {
    if (!documentIdNumber || archivo || analizando) return undefined;

    let cancelled = false;
    const timer = window.setTimeout(async () => {
      try {
        setCargandoExistente(true);
        const response = await apiFetch(
          `/despieces/documento/${documentoTipo}/${documentIdNumber}`
        );

        if (response.status === 404) {
          if (!cancelled) {
            setDespieceGuardado(null);
            setAnalisis(null);
            setLaminas([]);
            setMaterial("");
            setEspesor("");
            setDescripcionGeneral("");
            setMensaje(null);
          }
          return;
        }

        const data = await response.json().catch(() => null);
        if (!response.ok || !data?.despiece) return;
        if (cancelled) return;

        const saved = data.despiece;
        setDespieceGuardado(saved);
        setMaterial(saved.material || "");
        setEspesor(saved.espesor || "");
        setDescripcionGeneral(saved.descripcion_general || "");
        setLaminas(
          (saved.laminas || []).map((lamina) => ({
            ...lamina,
            descripcion:
              saved.descripcion_general ||
              lamina.descripcion ||
              "",
            observaciones: "",
          }))
        );
        setAnalisis({
          archivo: saved.archivo_original,
          total_paginas: saved.total_paginas,
          tablero_largo: saved.tablero_largo,
          tablero_ancho: saved.tablero_ancho,
          cantidad_tableros: saved.cantidad_tableros,
          cantidad_piezas: saved.cantidad_piezas,
          cantidad_piezas_extraidas: (saved.piezas || []).reduce(
            (total, pieza) => total + Number(pieza.cantidad || 0),
            0
          ),
          piezas: saved.piezas || [],
          laminas: saved.laminas || [],
          advertencias: [],
        });
        setLaminaActiva(Number(saved.laminas?.[0]?.numero_lamina || 1));
        mostrarMensaje("Esta factura ya tiene un despiece guardado.", "ok");
      } catch (error) {
        console.error("Error consultando despiece existente:", error);
      } finally {
        if (!cancelled) setCargandoExistente(false);
      }
    }, 450);

    return () => {
      cancelled = true;
      window.clearTimeout(timer);
    };
  }, [documentIdNumber, documentoTipo, archivo, analizando]);

  const seleccionarArchivo = async (event) => {
    const file = event.target.files?.[0];
    if (!file) return;

    if (file.type !== "application/pdf" && !file.name.toLowerCase().endsWith(".pdf")) {
      mostrarMensaje("Selecciona un archivo PDF de SketchCut.", "err");
      event.target.value = "";
      return;
    }

    if (tienePdfExistente) {
      const facturaActual = documentIdNumber || despieceGuardado?.documento_id || "";
      const confirmar = window.confirm(
        `La factura #${facturaActual} ya tiene un PDF asociado.\n\nSi continúas y luego guardas el nuevo archivo, el PDF actual se sobrescribirá.\n\n¿Deseas continuar?`
      );

      if (!confirmar) {
        event.target.value = "";
        return;
      }
    }

    limpiarPreviewUrl();
    const localUrl = URL.createObjectURL(file);
    setPreviewUrl(localUrl);
    setArchivo(file);
    setAnalisis(null);
    setLaminas([]);
    setDespieceGuardado(null);
    setMensaje(null);

    const formData = new FormData();
    formData.append("archivo", file);

    try {
      setAnalizando(true);
      const response = await apiFetch("/despieces/analizar", {
        method: "POST",
        body: formData,
      });
      const data = await response.json().catch(() => null);

      if (!response.ok || !data?.analisis) {
        throw new Error(data?.message || "No se pudo analizar el PDF.");
      }

      const result = data.analisis;
      const defaultDescription = clienteNombre.trim();
      setAnalisis(result);
      setMaterial(result.material || "");
      setEspesor(result.espesor || "");
      setDescripcionGeneral(defaultDescription);
      setLaminas(
        (result.laminas || []).map((lamina) => ({
          ...lamina,
          descripcion: defaultDescription,
          observaciones: "",
        }))
      );
      setLaminaActiva(Number(result.laminas?.[0]?.numero_lamina || 1));
      mostrarMensaje(
        `PDF analizado: ${result.laminas?.length || 0} láminas y ${result.cantidad_piezas || 0} piezas.`,
        "ok"
      );
    } catch (error) {
      console.error("Error analizando PDF:", error);
      setAnalisis(null);
      setLaminas([]);
      mostrarMensaje(error.message || "No se pudo analizar el PDF.", "err");
    } finally {
      setAnalizando(false);
    }
  };

  const actualizarLamina = (numeroLamina, cambios) => {
    setLaminas((actuales) =>
      actuales.map((lamina) =>
        Number(lamina.numero_lamina) === Number(numeroLamina)
          ? { ...lamina, ...cambios }
          : lamina
      )
    );
  };

  const actualizarDescripcionUnica = (value) => {
    setDescripcionGeneral(value);

    setLaminas((actuales) =>
      actuales.map((lamina) => ({
        ...lamina,
        descripcion: value,
        observaciones: "",
      }))
    );
  };

  const guardar = async (documentIdOverride) => {
    const resolvedId = Number(documentIdOverride || documentIdNumber || 0);

    if (!archivo) {
      return despieceGuardado;
    }

    if (!resolvedId) {
      const error = new Error("Guarda primero la factura para asociar el despiece.");
      mostrarMensaje(error.message, "err");
      throw error;
    }

    if (!analisis || laminas.length === 0) {
      const error = new Error("El PDF todavía no tiene un análisis válido.");
      mostrarMensaje(error.message, "err");
      throw error;
    }

    // antes se leía una variable de otra función (ReferenceError si el servidor no mandaba mensaje)
    const sobrescribiendoPdf = Boolean(despieceGuardado?.id_despiece);

    const formData = new FormData();
    formData.append("archivo", archivo);
    formData.append("documento_tipo", documentoTipo);
    formData.append("documento_id", String(resolvedId));
    formData.append("material", "");
    formData.append("espesor", espesor);
    formData.append("descripcion_general", descripcionGeneral);
    formData.append(
      "laminas_json",
      JSON.stringify(
        laminas.map((lamina) => ({
          numero_lamina: Number(lamina.numero_lamina),
          descripcion:
            descripcionGeneral.trim() ||
            clienteNombre.trim() ||
            "",
          observaciones: "",
        }))
      )
    );

    try {
      setGuardando(true);
      const response = await apiFetch("/despieces", {
        method: "POST",
        body: formData,
      });
      const data = await response.json().catch(() => null);

      if (!response.ok || !data?.despiece) {
        throw new Error(data?.message || "No se pudo guardar el despiece.");
      }

      setDespieceGuardado(data.despiece);
      setLaminas(data.despiece.laminas || laminas);
      mostrarMensaje(
        data.message ||
          (sobrescribiendoPdf
            ? "Despiece actualizado. El PDF anterior fue sobrescrito correctamente."
            : "Despiece guardado correctamente."),
        "ok"
      );
      return data.despiece;
    } catch (error) {
      console.error("Error guardando despiece:", error);
      mostrarMensaje(error.message || "No se pudo guardar el despiece.", "err");
      throw error;
    } finally {
      setGuardando(false);
    }
  };

  useImperativeHandle(ref, () => ({
    tienePendiente: () => Boolean(archivo && analisis),
    guardar,
    reset,
    obtenerGuardado: () => despieceGuardado,
  }));

  const activeBoard = useMemo(
    () =>
      laminas.find(
        (lamina) => Number(lamina.numero_lamina) === Number(laminaActiva)
      ) || laminas[0],
    [laminas, laminaActiva]
  );

  const hasData = Boolean(analisis || despieceGuardado);

  return (
    <section className="despiece-card">
      <div className="despiece-card-head">
        <div>
          <span className="despiece-eyebrow">AUTOMATIZACIÓN DE CORTE</span>
          <h3>{titulo}</h3>
          <p>
            Adjunta el PDF original. STR extrae las medidas, detecta cada lámina y
            genera los dos documentos listos para imprimir.
          </p>
        </div>
        {despieceGuardado && (
          <span className="despiece-saved-badge">✓ Asociado a factura</span>
        )}
      </div>

      <div className="despiece-upload-row">
        <label className="despiece-file-label">
          <span>{analizando ? "Analizando PDF..." : "Adjuntar PDF de SketchCut"}</span>
          <input
            ref={inputRef}
            type="file"
            accept="application/pdf,.pdf"
            onChange={seleccionarArchivo}
            disabled={analizando || guardando}
          />
        </label>
        <div className="despiece-file-name">
          {archivo?.name || despieceGuardado?.archivo_original || "Ningún archivo seleccionado"}
        </div>
        {hasData && (
          <button type="button" className="despiece-reset-btn" onClick={reset}>
            Quitar
          </button>
        )}
      </div>

      {cargandoExistente && (
        <div className="despiece-message info">Consultando despiece existente...</div>
      )}

      {mensaje && (
        <div className={`despiece-message ${mensaje.tipo}`}>{mensaje.texto}</div>
      )}

      {tienePdfExistente && !archivo && (
        <div className="despiece-message info">
          {advertenciaSobrescritura}
        </div>
      )}

      {tienePdfExistente && archivo && (
        <div className="despiece-message info">
          Ya seleccionaste un PDF nuevo para esta factura. Cuando pulses “Guardar / actualizar despiece”, el PDF anterior se sobrescribirá.
        </div>
      )}

      {analisis?.advertencias?.length > 0 && (
        <div className="despiece-warning-list">
          {analisis.advertencias.map((warning) => (
            <div key={warning}>⚠ {warning}</div>
          ))}
        </div>
      )}

      {hasData && (
        <>
          <div className="despiece-stats">
            <article>
              <span>Láminas</span>
              <strong>{analisis?.laminas?.length || despieceGuardado?.total_laminas || 0}</strong>
            </article>
            <article>
              <span>Piezas</span>
              <strong>{analisis?.cantidad_piezas || despieceGuardado?.cantidad_piezas || 0}</strong>
            </article>
            <article>
              <span>Tablero</span>
              <strong>
                {analisis?.tablero_largo || despieceGuardado?.tablero_largo || "—"} ×{" "}
                {analisis?.tablero_ancho || despieceGuardado?.tablero_ancho || "—"}
              </strong>
            </article>
            <article>
              <span>Páginas PDF</span>
              <strong>{analisis?.total_paginas || despieceGuardado?.total_paginas || 0}</strong>
            </article>
          </div>

          <div className="despiece-fields-grid despiece-fields-grid-single">
            <label className="despiece-description-field">
              <span>Descripción del despiece</span>
              <input
                type="text"
                value={descripcionGeneral}
                onChange={(event) =>
                  actualizarDescripcionUnica(event.target.value)
                }
                placeholder="Ej: MDF blanco 15 mm · Cocina Andrés"
              />
            </label>

            <label>
              <span>Espesor opcional</span>
              <input
                type="text"
                value={espesor}
                onChange={(event) => setEspesor(event.target.value)}
                placeholder="Ej: 15 mm"
              />
            </label>
          </div>

          <div className="despiece-workspace">
            <div className="despiece-board-list">
              <div className="despiece-board-list-head">
                <strong>Descripción por lámina</strong>
                <small>{laminas.length} planos</small>
              </div>
              {laminas.map((lamina) => (
                <button
                  type="button"
                  key={`${lamina.numero_lamina}-${lamina.pagina_pdf}`}
                  className={
                    Number(laminaActiva) === Number(lamina.numero_lamina)
                      ? "despiece-board-item active"
                      : "despiece-board-item"
                  }
                  onClick={() => setLaminaActiva(Number(lamina.numero_lamina))}
                >
                  <span className="despiece-board-number">
                    {lamina.numero_lamina}
                  </span>
                  <span>
                    <strong>Lámina {lamina.numero_lamina}</strong>
                    <small>Página {lamina.pagina_pdf} del PDF</small>
                  </span>
                </button>
              ))}
            </div>

            <div className="despiece-board-editor">
              {activeBoard ? (
                <>
                  <div className="despiece-board-editor-head">
                    <div>
                      <span>Lámina {activeBoard.numero_lamina}</span>
                      <strong>{activeBoard.titulo || "Plano de corte"}</strong>
                    </div>
                    <span>Página PDF {activeBoard.pagina_pdf}</span>
                  </div>

                  <div className="despiece-single-description-note">
                    La descripción utilizada en todas las láminas es:
                    <strong>
                      {descripcionGeneral || clienteNombre || "Sin descripción"}
                    </strong>
                  </div>

                  {previewUrl ? (
                    <iframe
                      key={`${previewUrl}-${activeBoard.pagina_pdf}`}
                      className="despiece-pdf-preview"
                      title={`Vista previa lámina ${activeBoard.numero_lamina}`}
                      src={`${previewUrl}#page=${activeBoard.pagina_pdf}&zoom=page-fit&toolbar=0&navpanes=0`}
                    />
                  ) : (
                    <div className="despiece-preview-empty">
                      El PDF original ya está guardado. Usa “PDF original” para
                      consultar el plano completo.
                    </div>
                  )}
                </>
              ) : (
                <div className="despiece-preview-empty">
                  No se detectaron láminas para editar.
                </div>
              )}
            </div>
          </div>

          <div className="despiece-actions despiece-actions-save-only">
            {archivo && (
              <button
                type="button"
                className="despiece-save-btn"
                disabled={guardando || !documentIdNumber}
                onClick={() => guardar(documentIdNumber)}
                title={!documentIdNumber ? "Guarda primero la factura" : ""}
              >
                {guardando
                  ? "Guardando despiece..."
                  : "Guardar / actualizar despiece"}
              </button>
            )}
          </div>
        </>
      )}
    </section>
  );
});

export default DespieceSketchCut;
