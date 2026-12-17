import { useCallback, useEffect, useMemo, useState } from "react";
import { apiFetch } from "../api/client.js";
import "../produccion-despieces.css";
import "../styles/optimizador.css";
import ImportarFotoModal from "../components/ImportarFotoModal.jsx";
import PlanoLamina, { SecuenciaCortes, useControlesPlano } from "../components/PlanoLamina.jsx";

const EMPTY_PROJECT = {
  id_despiece: null,
  codigo: "",
  nombre: "",
  cliente: "",
  material: "MDF RH",
  espesor_mm: 15,
  lamina_largo_mm: 2440,
  lamina_ancho_mm: 1830,
  kerf_mm: 3.2,
  margen_mm: 10,
  retal_min_largo_mm: 300,
  retal_min_ancho_mm: 200,
  notas: "",
  estado: "BORRADOR",
};

function emptyPiece(index = 0) {
  const code = String(index + 1);
  return {
    id_pieza: null,
    codigo_pieza: code,
    descripcion: `Pieza ${code}`,
    largo_mm: "",
    ancho_mm: "",
    cantidad: 1,
    rotar: true,
    veta: "LIBRE",
    canto_largo_1: "NINGUNO",
    canto_largo_2: "NINGUNO",
    canto_ancho_1: "NINGUNO",
    canto_ancho_2: "NINGUNO",
    canto: "",
  };
}

const EXAMPLE_PIECES = [
  { codigo_pieza: "LAT-01", descripcion: "Lateral", largo_mm: 2100, ancho_mm: 580, cantidad: 2, rotar: false, veta: "FIJA", canto_largo_1: "NINGUNO", canto_largo_2: "NINGUNO", canto_ancho_1: "NINGUNO", canto_ancho_2: "NINGUNO", canto: "" },
  { codigo_pieza: "PUE-01", descripcion: "Puerta superior", largo_mm: 720, ancho_mm: 350, cantidad: 4, rotar: false, veta: "FIJA", canto_largo_1: "NINGUNO", canto_largo_2: "NINGUNO", canto_ancho_1: "NINGUNO", canto_ancho_2: "NINGUNO", canto: "" },
  { codigo_pieza: "ENT-01", descripcion: "Entrepaño", largo_mm: 750, ancho_mm: 550, cantidad: 6, rotar: true, veta: "LIBRE", canto_largo_1: "NINGUNO", canto_largo_2: "NINGUNO", canto_ancho_1: "NINGUNO", canto_ancho_2: "NINGUNO", canto: "" },
  { codigo_pieza: "FON-01", descripcion: "Fondo", largo_mm: 760, ancho_mm: 400, cantidad: 2, rotar: true, veta: "LIBRE", canto: "" },
  { codigo_pieza: "ZOC-01", descripcion: "Zócalo", largo_mm: 1600, ancho_mm: 120, cantidad: 2, rotar: true, veta: "LIBRE", canto_largo_1: "NINGUNO", canto_largo_2: "NINGUNO", canto_ancho_1: "NINGUNO", canto_ancho_2: "NINGUNO", canto: "" },
];

function number(value, fallback = 0) {
  const parsed = Number(value);
  return Number.isFinite(parsed) ? parsed : fallback;
}

function fmt(value, digits = 1) {
  return number(value).toLocaleString("es-CO", {
    maximumFractionDigits: digits,
  });
}

function dateText(value) {
  if (!value) return "—";
  const [date] = String(value).split("T");
  const parts = date.split("-");
  return parts.length === 3 ? `${parts[2]}/${parts[1]}/${parts[0]}` : date;
}

const CANTO_STATES = ["NINGUNO", "FLEXIBLE", "RIGIDO"];
const CANTO_FIELDS = [
  ["canto_largo_1", "L1", "Largo 1"],
  ["canto_largo_2", "L2", "Largo 2"],
  ["canto_ancho_1", "A1", "Ancho 1"],
  ["canto_ancho_2", "A2", "Ancho 2"],
];

function normalizeCanto(value) {
  // IMPORTADOR_CSV_MAESTRO_V1
  // Acepta F/R, Flexible/Rigido y descripciones completas exportadas por Maestro.
  const text = String(value || "")
    .trim()
    .normalize("NFD")
    .replace(/[\u0300-\u036f]/g, "")
    .toUpperCase();

  if (!text) return "NINGUNO";
  if (text === "R" || text.includes("RIGID")) return "RIGIDO";
  if (text === "F" || text.includes("FLEX")) return "FLEXIBLE";
  return "NINGUNO";
}

function nextCanto(value) {
  const current = normalizeCanto(value);
  const index = CANTO_STATES.indexOf(current);
  return CANTO_STATES[(index + 1) % CANTO_STATES.length];
}

function cantoShort(value) {
  const state = normalizeCanto(value);
  if (state === "RIGIDO") return "R";
  if (state === "FLEXIBLE") return "F";
  return "—";
}

function parseCantoSerialized(value) {
  const result = { L1: "NINGUNO", L2: "NINGUNO", A1: "NINGUNO", A2: "NINGUNO" };
  String(value || "").split(/[;|]/).forEach((chunk) => {
    const match = chunk.trim().match(/^(L1|L2|A1|A2)\s*[:=]\s*(.+)$/i);
    if (!match) return;
    result[match[1].toUpperCase()] = normalizeCanto(match[2]);
  });
  return result;
}

function placementCantos(piece = {}) {
  const spec = parseCantoSerialized(piece.canto);
  if (!piece.rotated) {
    return { top: spec.L1, bottom: spec.L2, left: spec.A1, right: spec.A2 };
  }
  return { top: spec.A1, right: spec.L1, bottom: spec.A2, left: spec.L2 };
}

function cantoDescription(piece = {}) {
  const spec = piece.canto_largo_1 !== undefined
    ? {
        L1: normalizeCanto(piece.canto_largo_1),
        L2: normalizeCanto(piece.canto_largo_2),
        A1: normalizeCanto(piece.canto_ancho_1),
        A2: normalizeCanto(piece.canto_ancho_2),
      }
    : parseCantoSerialized(piece.canto);

  const active = Object.entries(spec).filter(([, value]) => value !== "NINGUNO");
  if (!active.length) return "Sin canto";
  return active.map(([side, value]) => `${side} ${value === "RIGIDO" ? "Rígido" : "Flexible"}`).join(" · ");
}

const CANTO_TEXTO = { NINGUNO: "Sin canto", FLEXIBLE: "Flexible", RIGIDO: "Rígido" };

// Editor visual de canto: la pieza dibujada a escala (largo × ancho); clic en un borde cambia su canto
// (sin canto -> flexible -> rígido) y clic en el centro cambia los cuatro a la vez. También con teclado.
function CantoSelector({ piece, onChange }) {
  const L = number(piece.largo_mm) || 600;
  const A = number(piece.ancho_mm) || 400;
  const escala = Math.min(60 / L, 30 / A);
  const w = Math.max(24, L * escala);
  const h = Math.max(12, A * escala);
  const x0 = (78 - w) / 2;
  const y0 = (44 - h) / 2;
  const bordes = {
    canto_largo_1: [x0, y0, x0 + w, y0],
    canto_largo_2: [x0, y0 + h, x0 + w, y0 + h],
    canto_ancho_1: [x0, y0, x0, y0 + h],
    canto_ancho_2: [x0 + w, y0, x0 + w, y0 + h],
  };
  const estados = CANTO_FIELDS.map(([field]) => normalizeCanto(piece[field]));
  const todosIguales = estados.every((s) => s === estados[0]);
  const cambiarTodos = () => {
    const siguiente = todosIguales ? nextCanto(estados[0]) : "FLEXIBLE";
    CANTO_FIELDS.forEach(([field]) => onChange(field, siguiente));
  };
  // solo los bordes con canto: "L1 F · A1 R"; si los cuatro son iguales, "4 × Flexible"
  const activos = CANTO_FIELDS.map(([, corto], i) => [corto, estados[i]]).filter(([, s]) => s !== "NINGUNO");
  const resumen = !activos.length
    ? "Sin canto"
    : activos.length === 4 && todosIguales
      ? `4 × ${CANTO_TEXTO[estados[0]]}`
      : activos.map(([corto, s]) => `${corto} ${cantoShort(s)}`).join(" · ");
  const conTeclado = (accion) => (e) => {
    if (e.key === "Enter" || e.key === " ") { e.preventDefault(); accion(); }
  };

  return (
    <div className="canto-visual" role="group" aria-label={`Canto de la pieza: ${resumen}`}>
      <svg viewBox="0 0 78 44" width="78" height="44">
        <rect x={x0} y={y0} width={w} height={h} className="canto-visual-pieza" rx="1.5"
              onClick={cambiarTodos} role="button" tabIndex={0} onKeyDown={conTeclado(cambiarTodos)}
              aria-label="Cambiar los cuatro cantos a la vez">
          <title>Clic: cambiar los 4 cantos a la vez</title>
        </rect>
        {CANTO_FIELDS.map(([field, corto, largo], i) => {
          const [xa, ya, xb, yb] = bordes[field];
          const estado = estados[i];
          const cambiar = () => onChange(field, nextCanto(estado));
          return (
            <g key={field}>
              <line x1={xa} y1={ya} x2={xb} y2={yb} className={`canto-visual-borde state-${estado.toLowerCase()}`} />
              {/* zona de clic de 10 px alrededor del borde (más fácil de acertar que la línea) */}
              <rect x={ya === yb ? xa : xa - 5} y={ya === yb ? ya - 5 : ya} width={ya === yb ? xb - xa : 10} height={ya === yb ? 10 : yb - ya}
                    className="canto-visual-zona" onClick={cambiar} rx="3"
                    role="button" tabIndex={0} onKeyDown={conTeclado(cambiar)} aria-label={`${largo}: ${CANTO_TEXTO[estado]}. Cambiar`}>
                <title>{`${largo} (${corto}): ${CANTO_TEXTO[estado]} · clic para cambiar`}</title>
              </rect>
            </g>
          );
        })}
      </svg>
      <small className={resumen === "Sin canto" ? "is-vacio" : ""}>{resumen}</small>
    </div>
  );
}

function detectDelimitedSeparator(text) {
  const source = String(text || "").replace(/^\uFEFF/, "");
  const firstLine = source.split(/\r?\n/).find((line) => line.trim()) || "";
  const candidates = ["\t", ";", ","];

  const countOutsideQuotes = (separator) => {
    let quoted = false;
    let count = 0;
    for (let index = 0; index < firstLine.length; index += 1) {
      const char = firstLine[index];
      if (char === '"') {
        if (quoted && firstLine[index + 1] === '"') {
          index += 1;
        } else {
          quoted = !quoted;
        }
      } else if (!quoted && char === separator) {
        count += 1;
      }
    }
    return count;
  };

  return candidates
    .map((separator) => ({ separator, count: countOutsideQuotes(separator) }))
    .sort((a, b) => b.count - a.count)[0]?.separator || "\t";
}

function parseDelimitedRows(text) {
  const source = String(text || "").replace(/^\uFEFF/, "");
  if (!source.trim()) return [];

  const separator = detectDelimitedSeparator(source);
  const rows = [];
  let row = [];
  let cell = "";
  let quoted = false;

  const pushCell = () => {
    row.push(cell.trim());
    cell = "";
  };

  const pushRow = () => {
    pushCell();
    if (row.some((value) => String(value || "").trim())) rows.push(row);
    row = [];
  };

  for (let index = 0; index < source.length; index += 1) {
    const char = source[index];

    if (char === '"') {
      if (quoted && source[index + 1] === '"') {
        cell += '"';
        index += 1;
      } else {
        quoted = !quoted;
      }
      continue;
    }

    if (!quoted && char === separator) {
      pushCell();
      continue;
    }

    if (!quoted && (char === "\n" || char === "\r")) {
      if (char === "\r" && source[index + 1] === "\n") index += 1;
      pushRow();
      continue;
    }

    cell += char;
  }

  if (cell.length || row.length) pushRow();
  return rows;
}

function normalizeImportHeader(value) {
  return String(value || "")
    .replace(/^\uFEFF/, "")
    .trim()
    .toLowerCase()
    .normalize("NFD")
    .replace(/[\u0300-\u036f]/g, "");
}

function parseMeasurement(value, fallback = 0) {
  const text = String(value ?? "")
    .trim()
    .replace(",", ".");
  const match = text.match(/-?\d+(?:\.\d+)?/);
  if (!match) return fallback;
  const parsed = Number(match[0]);
  return Number.isFinite(parsed) ? parsed : fallback;
}

function parseMaestroCsv(text) {
  // IMPORTADOR_CSV_MAESTRO_V2
  const rows = parseDelimitedRows(text);
  if (rows.length < 2) return null;

  const headers = rows[0].map(normalizeImportHeader);

  const findExact = (...names) => {
    for (const name of names) {
      const idx = headers.indexOf(normalizeImportHeader(name));
      if (idx >= 0) return idx;
    }
    return -1;
  };

  const indexes = {
    cantidad: findExact("Cantidad"),
    longitud: findExact("Longitud"),
    anchura: findExact("Anchura"),
    grosor: findExact("Grosor"),
    tipoMaterial: findExact("Tipo de material"),
    nombreMaterial: findExact("Nombre del material"),
    l1: findExact("Longitud del borde 1"),
    l2: findExact("Longitud del borde 2"),
    a1: findExact("Ancho del borde 1"),
    a2: findExact("Ancho de borde 2", "Ancho del borde 2"),
  };

  const required = [
    indexes.cantidad,
    indexes.longitud,
    indexes.anchura,
    indexes.grosor,
    indexes.tipoMaterial,
    indexes.nombreMaterial,
  ];

  if (required.some((idx) => idx < 0)) return null;

  const groups = new Map();
  let boardRows = 0;
  let edgeRows = 0;
  let ignoredRows = 0;

  rows.slice(1).forEach((cells, rowIndex) => {
    const tipo = String(cells[indexes.tipoMaterial] || "").trim();
    const tipoKey = normalizeImportHeader(tipo);

    if (tipoKey === "canto") {
      edgeRows += 1;
      return;
    }

    if (tipoKey !== "tablero") {
      ignoredRows += 1;
      return;
    }

    const largo = parseMeasurement(cells[indexes.longitud]);
    const ancho = parseMeasurement(cells[indexes.anchura]);
    const espesor = parseMeasurement(cells[indexes.grosor]);
    const cantidad = Math.max(
      1,
      Math.floor(parseMeasurement(cells[indexes.cantidad], 1))
    );
    const material = String(
      cells[indexes.nombreMaterial] || "Material sin nombre"
    ).trim();

    if (!(largo > 0) || !(ancho > 0) || !(espesor > 0)) {
      ignoredRows += 1;
      return;
    }

    boardRows += 1;

    const rawL1 =
      indexes.l1 >= 0 ? String(cells[indexes.l1] || "").trim() : "";
    const rawL2 =
      indexes.l2 >= 0 ? String(cells[indexes.l2] || "").trim() : "";
    const rawA1 =
      indexes.a1 >= 0 ? String(cells[indexes.a1] || "").trim() : "";
    const rawA2 =
      indexes.a2 >= 0 ? String(cells[indexes.a2] || "").trim() : "";

    const codigo =
      String(cells[0] || rowIndex + 1).trim() || String(rowIndex + 1);

    const piece = {
      id_pieza: null,
      codigo_pieza: codigo,
      descripcion: `Pieza ${codigo}`,
      largo_mm: largo,
      ancho_mm: ancho,
      cantidad,
      veta: "LIBRE",
      rotar: true,
      canto_largo_1: normalizeCanto(rawL1),
      canto_largo_2: normalizeCanto(rawL2),
      canto_ancho_1: normalizeCanto(rawA1),
      canto_ancho_2: normalizeCanto(rawA2),
      canto: "",
    };

    const key = `${material}||${espesor}`;

    if (!groups.has(key)) {
      groups.set(key, {
        key,
        selected: true,
        material,
        espesor_mm: espesor,
        lamina_largo_mm: 2440,
        lamina_ancho_mm: 1830,
        pieces: [],
      });
    }

    groups.get(key).pieces.push(piece);
  });

  const resultGroups = Array.from(groups.values()).map((group) => ({
    ...group,
    referencias: group.pieces.length,
    unidades: group.pieces.reduce(
      (sum, piece) => sum + Math.max(0, Number(piece.cantidad || 0)),
      0
    ),
    referenciasConCanto: group.pieces.filter((piece) =>
      [
        piece.canto_largo_1,
        piece.canto_largo_2,
        piece.canto_ancho_1,
        piece.canto_ancho_2,
      ].some((value) => value !== "NINGUNO")
    ).length,
  }));

  return {
    groups: resultGroups,
    boardRows,
    edgeRows,
    ignoredRows,
  };
}
function parsePaste(text) {
  const parsed = parseDelimitedRows(text);
  if (!parsed.length) return [];

  const first = parsed[0].map(normalizeImportHeader);
  const hasHeader = first.some((value) => /pieza|codigo|descrip|largo|longitud|ancho|anchura|cant|borde/.test(value));
  const dataRows = hasHeader ? parsed.slice(1) : parsed;

  let indexes = {
    codigo: 0,
    descripcion: 1,
    largo: 2,
    ancho: 3,
    cantidad: 4,
    veta: 5,
    rotar: 6,
    canto: 7,
    l1: 8,
    l2: 9,
    a1: 10,
    a2: 11,
  };

  if (hasHeader) {
    const find = (pattern, fallback) => {
      const idx = first.findIndex((value) => pattern.test(value));
      return idx >= 0 ? idx : fallback;
    };
    indexes = {

      codigo: find(/codigo|cod|ref/, 0),
      descripcion: find(/descrip|pieza|nombre/, 1),
      largo: find(/^largo$|^longitud$|length/, 2),
      ancho: find(/^ancho$|^anchura$|width/, 3),
      cantidad: find(/cant|qty|cantidad/, 4),
      veta: find(/veta|grain/, 5),
      rotar: find(/girar|rotar|rotate/, 6),
      canto: find(/^canto$|edge/, 7),
      l1: find(/^l1$|largo\s*1|canto.*l1|longitud.*borde\s*1|borde.*longitud.*1/, -1),
      l2: find(/^l2$|largo\s*2|canto.*l2|longitud.*borde\s*2|borde.*longitud.*2/, -1),
      a1: find(/^a1$|ancho\s*1|canto.*a1|ancho.*borde\s*1|borde.*ancho.*1/, -1),
      a2: find(/^a2$|ancho\s*2|canto.*a2|ancho.*borde\s*2|borde.*ancho.*2/, -1),
    };
  }

  return dataRows
    .map((cells, index) => {
      const largo = parseMeasurement(cells[indexes.largo]);
      const ancho = parseMeasurement(cells[indexes.ancho]);
      const cantidad = Math.max(1, Math.floor(number(cells[indexes.cantidad], 1)));
      if (!largo || !ancho) return null;

      const vetaRaw = String(cells[indexes.veta] || "").toLowerCase();
      const rotateRaw = String(cells[indexes.rotar] || "").toLowerCase();
      const veta = /fija|si|sí|veta|largo/.test(vetaRaw) ? "FIJA" : "LIBRE";
      const rotar = veta === "FIJA" ? false : !/no|false|0/.test(rotateRaw);

      const codigo = cells[indexes.codigo] || String(index + 1);
      const legacy = parseCantoSerialized(indexes.canto >= 0 ? cells[indexes.canto] : "");
      const readStructured = (columnIndex, fallback) => columnIndex >= 0
        ? normalizeCanto(cells[columnIndex])
        : fallback;

      return {
        id_pieza: null,
        codigo_pieza: codigo,
        descripcion: cells[indexes.descripcion] || `Pieza ${codigo}`,
        largo_mm: largo,
        ancho_mm: ancho,
        cantidad,
        veta,
        rotar,
        canto_largo_1: readStructured(indexes.l1, legacy.L1),
        canto_largo_2: readStructured(indexes.l2, legacy.L2),
        canto_ancho_1: readStructured(indexes.a1, legacy.A1),
        canto_ancho_2: readStructured(indexes.a2, legacy.A2),
        canto: "",
      };
    })
    .filter(Boolean);
}

function colorIndexForCode(value, length) {
  const text = String(value ?? "");
  let hash = 0;
  for (let index = 0; index < text.length; index += 1) {
    hash = ((hash << 5) - hash + text.charCodeAt(index)) | 0;
  }
  return Math.abs(hash) % Math.max(1, length);
}

function BoardDiagram({ board, project, selectedPiece, onSelectPiece, overlay = null }) {
  const boardWidth = number(project.lamina_largo_mm, 2440);
  const boardHeight = number(project.lamina_ancho_mm, 1830);
  const palette = ["oak", "ember", "sage", "slate", "sand", "plum", "sky", "olive"];

  return (
    <div className="cut-board-shell">
      <div
        className="cut-board"
        style={{ aspectRatio: `${boardWidth} / ${boardHeight}` }}
      >
        {(board.placements || []).map((piece, index) => {
          const left = (number(piece.x) / boardWidth) * 100;
          const top = (number(piece.y) / boardHeight) * 100;
          const width = (number(piece.width) / boardWidth) * 100;
          const height = (number(piece.height) / boardHeight) * 100;
          const active = selectedPiece === piece.instanceId;
          const tag = piece.veta === "FIJA" ? "V" : piece.rotated ? "↻" : "";
          const cantos = placementCantos(piece);

          return (
            <button
              type="button"
              key={piece.instanceId || `${piece.codigo}-${index}`}
              className={`cut-piece tone-${palette[colorIndexForCode(piece.codigo, palette.length)]} ${active ? "active" : ""}`}
              style={{ left: `${left}%`, top: `${top}%`, width: `${width}%`, height: `${height}%` }}
              onClick={() => onSelectPiece(piece.instanceId)}
              title={`${piece.descripcion} · ${piece.width} × ${piece.height} mm`}
            >
              <strong className="piece-code">#{piece.codigo}</strong>
              <span className="piece-dim-x">{Math.round(piece.width)}</span>
              <span className="piece-dim-y">{Math.round(piece.height)}</span>
              {tag ? <small className="piece-tag">{tag}</small> : null}
              {Object.entries(cantos).map(([edge, state]) => state !== "NINGUNO" ? (
                <i key={edge} className={`piece-canto edge-${edge} state-${state.toLowerCase()}`} />
              ) : null)}
            </button>
          );
        })}
        {overlay}
      </div>
      <div className="cut-board-legend">
        <span>Haz clic en una pieza para inspeccionarla.</span>
        <div className="cut-board-legend-items">
          <span><b>V</b> Veta fija</span>
          <span><b>↻</b> Pieza rotada</span>
          <span className="legend-canto rigid"><i /> Rígido</span>
          <span className="legend-canto flexible"><i /> Flexible</span>
        </div>
      </div>
    </div>
  );
}

function MaestroImportModal({ plan, busy, onClose, onChange, onCreate }) {
  if (!plan) return null;

  return (
    <div
      className="production-modal-backdrop"
      onMouseDown={() => !busy && onClose()}
    >
      <section
        className="production-paste-modal"
        style={{ maxWidth: "980px", width: "min(980px, 94vw)" }}
        onMouseDown={(event) => event.stopPropagation()}
      >
        <header>
          <div>
            <span>IMPORTADOR MAESTRO · MULTI-MATERIAL</span>
            <h3>Crear despieces separados por material</h3>
          </div>
          <button type="button" disabled={Boolean(busy)} onClick={onClose}>
            ×
          </button>
        </header>

        <p>
          <strong>{plan.fileName}</strong> · {plan.boardRows} referencias de
          tablero · {plan.edgeRows} filas de canto detectadas.
        </p>

        <p>
          Las filas cuyo tipo es <strong>Canto</strong> no se envian al
          optimizador como piezas. El canto de cada pieza se toma de sus cuatro
          columnas de borde: L1, L2, A1 y A2.
        </p>

        <div style={{ display: "grid", gap: "10px", marginTop: "16px" }}>
          {plan.groups.map((group) => (
            <div
              key={group.key}
              style={{
                display: "grid",
                gridTemplateColumns:
                  "36px minmax(220px, 1fr) 100px 125px 125px 105px",
                gap: "10px",
                alignItems: "center",
                border: "1px solid #294158",
                borderRadius: "12px",
                padding: "12px",
              }}
            >
              <input
                type="checkbox"
                checked={Boolean(group.selected)}
                onChange={(event) =>
                  onChange(group.key, "selected", event.target.checked)
                }
              />

              <div>
                <strong style={{ display: "block" }}>{group.material}</strong>
                <small>
                  {group.referencias} referencias · {group.unidades} piezas
                </small>
              </div>

              <div>
                <small>Espesor</small>
                <strong style={{ display: "block" }}>
                  {group.espesor_mm} mm
                </strong>
              </div>

              <label>
                <small>Lamina largo</small>
                <input
                  type="number"
                  min="1"
                  value={group.lamina_largo_mm}
                  onChange={(event) =>
                    onChange(
                      group.key,
                      "lamina_largo_mm",
                      event.target.value
                    )
                  }
                />
              </label>

              <label>
                <small>Lamina ancho</small>
                <input
                  type="number"
                  min="1"
                  value={group.lamina_ancho_mm}
                  onChange={(event) =>
                    onChange(
                      group.key,
                      "lamina_ancho_mm",
                      event.target.value
                    )
                  }
                />
              </label>

              <div>
                <small>Con canto</small>
                <strong style={{ display: "block" }}>
                  {group.referenciasConCanto} ref.
                </strong>
              </div>
            </div>
          ))}
        </div>

        {plan.ignoredRows ? (
          <p style={{ marginTop: "12px" }}>
            Aviso: {plan.ignoredRows} filas no pudieron clasificarse y no se
            importaran.
          </p>
        ) : null}

        <footer>
          <button
            type="button"
            className="secondary"
            disabled={Boolean(busy)}
            onClick={onClose}
          >
            Cancelar
          </button>

          <button
            type="button"
            className="primary"
            disabled={Boolean(busy)}
            onClick={onCreate}
          >
            {busy === "csv-create"
              ? "Creando despieces..."
              : "Crear despieces por material"}
          </button>
        </footer>
      </section>
    </div>
  );
}
function ProduccionDespieces() {
  const [tab, setTab] = useState("editor");
  const [step, setStep] = useState(1);
  const [project, setProject] = useState(EMPTY_PROJECT);
  const [pieces, setPieces] = useState([emptyPiece(0)]);
  const [projects, setProjects] = useState([]);
  const [result, setResult] = useState(null);
  const [alternatives, setAlternatives] = useState([]);
  const [boardIndex, setBoardIndex] = useState(0);
  const [selectedPiece, setSelectedPiece] = useState(null);
  const [pasteOpen, setPasteOpen] = useState(false);
  const [pasteText, setPasteText] = useState("");
  const [busy, setBusy] = useState("");
  const [message, setMessage] = useState(null);
  const [historySearch, setHistorySearch] = useState("");
  const [pdfMode, setPdfMode] = useState("color");
  const [csvImportPlan, setCsvImportPlan] = useState(null);
  const [fotoOpen, setFotoOpen] = useState(false);
  const controlesPlano = useControlesPlano();

  const notify = (text, type = "ok") => {
    setMessage({ text, type });
    window.setTimeout(() => setMessage(null), 3500);
  };

  const loadProjects = useCallback(async () => {
    try {
      const response = await apiFetch("/produccion/despieces");
      const data = await response.json().catch(() => null);
      if (!response.ok || !data?.ok) throw new Error(data?.message || "No se pudieron cargar los despieces.");
      setProjects(data.proyectos || []);
    } catch (error) {
      notify(error.message, "err");
    }
  }, []);

  useEffect(() => {
    loadProjects();
  }, [loadProjects]);

  const totalUnits = useMemo(
    () => pieces.reduce((sum, piece) => sum + Math.max(0, Math.floor(number(piece.cantidad))), 0),
    [pieces]
  );

  const estimatedArea = useMemo(
    () => pieces.reduce((sum, piece) => sum + number(piece.largo_mm) * number(piece.ancho_mm) * Math.max(0, number(piece.cantidad)), 0),
    [pieces]
  );

  // lámina útil (sin el margen exterior) para avisar antes de optimizar qué piezas no caben
  const laminaUtil = {
    largo: number(project.lamina_largo_mm) - 2 * number(project.margen_mm),
    ancho: number(project.lamina_ancho_mm) - 2 * number(project.margen_mm),
  };
  const problemaPieza = (piece) => {
    const L = number(piece.largo_mm);
    const A = number(piece.ancho_mm);
    if (!L || !A) return { tipo: "vacia", texto: "Faltan medidas" };
    if (L < 0 || A < 0) return { tipo: "grande", texto: "Medidas negativas" };
    if (!(Math.floor(number(piece.cantidad)) >= 1)) return { tipo: "vacia", texto: "Cantidad en 0" };
    const gira = Boolean(piece.rotar) && piece.veta !== "FIJA";
    const cabe = (L <= laminaUtil.largo && A <= laminaUtil.ancho) || (gira && L <= laminaUtil.ancho && A <= laminaUtil.largo);
    if (!cabe) {
      return {
        tipo: "grande",
        texto: `No cabe en la lámina útil (${fmt(laminaUtil.largo, 0)} × ${fmt(laminaUtil.ancho, 0)} mm)${!gira && L <= laminaUtil.ancho && A <= laminaUtil.largo ? ": cabría girada" : ""}`,
      };
    }
    return null;
  };
  const problemas = pieces.map(problemaPieza);
  const piezasQueNoCaben = problemas.filter((p) => p?.tipo === "grande").length;
  const piezasIncompletas = problemas.filter((p) => p?.tipo === "vacia").length;

  // metros de canto por tipo (largo de cada borde con canto × cantidad)
  const metrosCanto = useMemo(() => {
    const t = { FLEXIBLE: 0, RIGIDO: 0 };
    pieces.forEach((p) => {
      const q = Math.max(0, Math.floor(number(p.cantidad)));
      const L = number(p.largo_mm);
      const A = number(p.ancho_mm);
      [["canto_largo_1", L], ["canto_largo_2", L], ["canto_ancho_1", A], ["canto_ancho_2", A]].forEach(([campo, medida]) => {
        const estado = normalizeCanto(p[campo] ?? parseCantoSerialized(p.canto)[campo.replace("canto_largo_", "L").replace("canto_ancho_", "A")]);
        if (estado !== "NINGUNO") t[estado] += medida * q;
      });
    });
    return { flexible: t.FLEXIBLE / 1000, rigido: t.RIGIDO / 1000 };
  }, [pieces]);

  // totales de la orden de producción (paso 4)
  const orden = useMemo(() => {
    const boards = result?.boards || [];
    return {
      laminas: boards.length,
      cortes: boards.reduce((t, b) => t + (b.cutPlan?.steps?.length || 0), 0),
      metrosCorte: boards.reduce((t, b) => t + number(b.cutPlan?.totalCutLengthMm), 0) / 1000,
      retales: boards.reduce((t, b) => t + (b.cutPlan?.reusable?.length || 0), 0),
      areaRetales: boards.reduce((t, b) => t + (b.cutPlan?.reusable || []).reduce((s, r) => s + number(r.areaM2), 0), 0),
    };
  }, [result]);

  const duplicatePiece = (index) => {
    setPieces((current) => {
      const original = current[index];
      const copia = { ...original, id_pieza: null, codigo_pieza: `${original.codigo_pieza || index + 1}-B` };
      return [...current.slice(0, index + 1), copia, ...current.slice(index + 1)];
    });
  };

  const currentBoard = result?.boards?.[boardIndex] || null;
  const currentSelectedPiece = currentBoard?.placements?.find((piece) => piece.instanceId === selectedPiece) || null;

  const setProjectField = (field, value) => {
    setProject((current) => ({ ...current, [field]: value }));
  };

  const setPieceField = (index, field, value) => {
    setPieces((current) => current.map((piece, pieceIndex) => {
      if (pieceIndex !== index) return piece;

      const previousCode = String(piece.codigo_pieza || pieceIndex + 1);
      const previousDescription = String(piece.descripcion || "").trim();
      const wasAutomaticDescription = !previousDescription ||
        previousDescription === `Pieza ${previousCode}` ||
        previousDescription === `Pieza ${pieceIndex + 1}`;

      const next = { ...piece, [field]: value };

      if (field === "codigo_pieza" && wasAutomaticDescription) {
        next.descripcion = `Pieza ${String(value || pieceIndex + 1)}`;
      }

      if (field === "veta" && value === "FIJA") next.rotar = false;
      return next;
    }));
  };

  const addPiece = () => {
    setPieces((current) => [...current, emptyPiece(current.length)]);
    window.setTimeout(() => {   // el foco va al largo de la fila nueva para seguir escribiendo con el teclado
      const filas = document.querySelectorAll(".pieces-step table tbody tr");
      filas[filas.length - 1]?.querySelector("input")?.focus();
    }, 60);
  };

  // Atajos de esta pantalla: Alt+←/→ cambia de paso, [ y ] cambian de lámina, Alt+N agrega pieza, Alt+F importa desde foto
  useEffect(() => {
    const alTeclear = (e) => {
      const escribiendo = ["INPUT", "TEXTAREA", "SELECT"].includes(e.target?.tagName);
      if (e.altKey && e.key === "ArrowRight") { e.preventDefault(); setStep((v) => Math.min(4, v + 1)); }
      else if (e.altKey && e.key === "ArrowLeft") { e.preventDefault(); setStep((v) => Math.max(1, v - 1)); }
      else if (e.altKey && e.key.toLowerCase() === "n") { e.preventDefault(); setStep(2); addPiece(); }
      else if (e.altKey && e.key.toLowerCase() === "f") { e.preventDefault(); setStep(2); setFotoOpen(true); }
      else if (!escribiendo && step === 3 && (e.key === "[" || e.key === "]")) {
        const total = result?.boards?.length || 0;
        setBoardIndex((v) => Math.max(0, Math.min(total - 1, v + (e.key === "]" ? 1 : -1))));
        setSelectedPiece(null);
      }
    };
    window.addEventListener("keydown", alTeclear);
    return () => window.removeEventListener("keydown", alTeclear);
  });

  const removePiece = (index) => {
    setPieces((current) => current.filter((_, pieceIndex) => pieceIndex !== index));
  };

  const newProject = () => {
    setProject(EMPTY_PROJECT);
    setPieces([emptyPiece(0)]);
    setResult(null);
    setAlternatives([]);
    setBoardIndex(0);
    setSelectedPiece(null);
    setStep(1);
    setTab("editor");
    setPdfMode("color");
  };

  const loadExample = () => {
    setProject((current) => ({
      ...current,
      nombre: current.nombre || "Cocina ejemplo · Optimización inicial",
      cliente: current.cliente || "Proyecto demostrativo",
      material: "MDF RH Blanco",
      espesor_mm: 15,
      lamina_largo_mm: 2440,
      lamina_ancho_mm: 1830,
      kerf_mm: 3.2,
      margen_mm: 10,
    }));
    setPieces(EXAMPLE_PIECES.map((piece) => ({ ...piece })));
    setResult(null);
    setStep(2);
    notify("Ejemplo cargado. Puedes editarlo o pulsar Optimizar.");
  };

  const payload = () => ({
    ...project,
    piezas: pieces.map((piece) => ({
      ...piece,
      largo_mm: number(piece.largo_mm),
      ancho_mm: number(piece.ancho_mm),
      cantidad: Math.max(0, Math.floor(number(piece.cantidad, 1))),
      canto_largo_1: normalizeCanto(piece.canto_largo_1),
      canto_largo_2: normalizeCanto(piece.canto_largo_2),
      canto_ancho_1: normalizeCanto(piece.canto_ancho_1),
      canto_ancho_2: normalizeCanto(piece.canto_ancho_2),
    })),
  });

  const save = async () => {
    setBusy("save");
    try {
      const response = await apiFetch("/produccion/despieces", {
        method: "POST",
        body: JSON.stringify(payload()),
      });
      const data = await response.json().catch(() => null);
      if (!response.ok || !data?.ok) throw new Error(data?.message || "No se pudo guardar el proyecto.");

      setProject((current) => ({ ...current, ...data.proyecto }));
      setPieces(data.piezas || pieces);
      notify("Proyecto guardado.");
      await loadProjects();
      return data;
    } catch (error) {
      notify(error.message, "err");
      return null;
    } finally {
      setBusy("");
    }
  };

  const optimize = async () => {
    setBusy("optimize");
    try {
      const response = await apiFetch("/produccion/despieces/optimizar", {
        method: "POST",
        body: JSON.stringify(payload()),
      });
      const data = await response.json().catch(() => null);
      if (!response.ok || !data?.ok) throw new Error(data?.message || "No se pudo optimizar el despiece.");

      setProject((current) => ({
        ...current,
        id_despiece: data.id_despiece,
        codigo: data.codigo,
        estado: "OPTIMIZADO",
      }));
      setResult(data.resultado || null);
      setAlternatives(data.alternativas || []);
      setBoardIndex(0);
      setSelectedPiece(null);
      setStep(3);
      notify("Optimización terminada.");
      await loadProjects();
    } catch (error) {
      notify(error.message, "err");
    } finally {
      setBusy("");
    }
  };

  const approve = async () => {
    if (!project.id_despiece) return;
    setBusy("approve");
    try {
      const response = await apiFetch(`/produccion/despieces/${project.id_despiece}/aprobar`, { method: "POST" });
      const data = await response.json().catch(() => null);
      if (!response.ok || !data?.ok) throw new Error(data?.message || "No se pudo aprobar el despiece.");
      setProject((current) => ({ ...current, estado: "APROBADO" }));
      setStep(4);
      notify("Despiece aprobado para producción.");
      await loadProjects();
    } catch (error) {
      notify(error.message, "err");
    } finally {
      setBusy("");
    }
  };

  const downloadPdf = async (modeOverride = pdfMode) => {
    if (!project.id_despiece) return;
    const selectedMode = modeOverride === "bn" ? "bn" : "color";
    setPdfMode(selectedMode);
    setBusy(selectedMode === "bn" ? "pdf-bn" : "pdf-color");
    try {
      const response = await apiFetch(`/produccion/despieces/${project.id_despiece}/pdf?modo=${selectedMode}`);
      if (!response.ok) {
        const data = await response.json().catch(() => null);
        throw new Error(data?.message || "No se pudo generar el PDF.");
      }
      const blob = await response.blob();
      const url = URL.createObjectURL(blob);
      const anchor = document.createElement("a");
      anchor.href = url;
      anchor.download = `${project.codigo || "despiece"}_produccion_${selectedMode}.pdf`;
      document.body.appendChild(anchor);
      anchor.click();
      anchor.remove();
      URL.revokeObjectURL(url);
      notify(selectedMode === "bn" ? "PDF en blanco y negro generado." : "PDF a color generado.");
    } catch (error) {
      notify(error.message, "err");
    } finally {
      setBusy("");
    }
  };

  const openSaved = async (id) => {
    setBusy("open");
    try {
      const response = await apiFetch(`/produccion/despieces/${id}`);
      const data = await response.json().catch(() => null);
      if (!response.ok || !data?.ok) throw new Error(data?.message || "No se pudo abrir el despiece.");

      setProject({ ...EMPTY_PROJECT, ...data.proyecto });
      setPieces((data.piezas || []).length ? data.piezas : [emptyPiece(0)]);
      setResult(data.resultado?.resultado || null);
      setAlternatives([]);
      setBoardIndex(0);
      setSelectedPiece(null);
      setStep(data.proyecto.estado === "APROBADO" ? 4 : data.resultado ? 3 : 2);
      setTab("editor");
    } catch (error) {
      notify(error.message, "err");
    } finally {
      setBusy("");
    }
  };

  const deleteSaved = async (item) => {
    if (!window.confirm(`¿Eliminar ${item.codigo} · ${item.nombre}?`)) return;
    try {
      const response = await apiFetch(`/produccion/despieces/${item.id_despiece}`, { method: "DELETE" });
      const data = await response.json().catch(() => null);
      if (!response.ok || !data?.ok) throw new Error(data?.message || "No se pudo eliminar.");
      if (Number(project.id_despiece) === Number(item.id_despiece)) newProject();
      notify("Despiece eliminado.");
      await loadProjects();
    } catch (error) {
      notify(error.message, "err");
    }
  };

  const applyPaste = () => {
    const parsed = parsePaste(pasteText);
    if (!parsed.length) {
      notify("No encontré filas válidas. Usa columnas: código, descripción, largo, ancho, cantidad, veta, rotar, canto.", "err");
      return;
    }
    setPieces(parsed);
    setPasteText("");
    setPasteOpen(false);
    setStep(2);
    notify(`${parsed.length} referencias importadas desde el portapapeles.`);
  };
  const importCsvFile = async (event) => {
    const file = event.target.files?.[0] || null;
    event.target.value = "";
    if (!file) return;

    try {
      const text = await file.text();
      const maestro = parseMaestroCsv(text);

      if (maestro?.groups?.length) {
        setCsvImportPlan({
          fileName: file.name,
          ...maestro,
        });
        notify(
          `${maestro.boardRows} referencias de tablero detectadas en ${maestro.groups.length} grupos de material.`
        );
        return;
      }

      const parsed = parsePaste(text);

      if (!parsed.length) {
        notify("No encontre filas validas en el CSV.", "err");
        return;
      }

      setPieces(parsed);
      setPasteText("");
      setPasteOpen(false);
      setResult(null);
      setAlternatives([]);
      setBoardIndex(0);
      setSelectedPiece(null);
      setStep(2);
      notify(`${parsed.length} referencias importadas desde ${file.name}.`);
    } catch (error) {
      notify(error.message || "No se pudo importar el archivo CSV.", "err");
    }
  };

  const setCsvGroupField = (key, field, value) => {
    setCsvImportPlan((current) => {
      if (!current) return current;

      return {
        ...current,
        groups: current.groups.map((group) =>
          group.key === key ? { ...group, [field]: value } : group
        ),
      };
    });
  };

  const createCsvProjects = async () => {
    const selectedGroups = (csvImportPlan?.groups || []).filter(
      (group) => group.selected
    );

    if (!selectedGroups.length) {
      notify("Selecciona al menos un material.", "err");
      return;
    }

    setBusy("csv-create");

    try {
      const created = [];
      const baseName =
        String(project.nombre || "").trim() ||
        String(csvImportPlan.fileName || "Maestro").replace(/\.csv$/i, "");

      for (const group of selectedGroups) {
        const body = {
          ...project,
          id_despiece: null,
          codigo: "",
          nombre: `${baseName} · ${group.material}`,
          material: group.material,
          espesor_mm: Number(group.espesor_mm),
          lamina_largo_mm: Math.max(
            1,
            parseMeasurement(group.lamina_largo_mm, 2440)
          ),
          lamina_ancho_mm: Math.max(
            1,
            parseMeasurement(group.lamina_ancho_mm, 1830)
          ),
          notas: [
            String(project.notas || "").trim(),
            `Importado desde ${csvImportPlan.fileName}.`,
            `Grupo automatico: ${group.material} · ${group.espesor_mm} mm.`,
          ]
            .filter(Boolean)
            .join("\n"),
          piezas: group.pieces,
        };

        const response = await apiFetch("/produccion/despieces", {
          method: "POST",
          body: JSON.stringify(body),
        });

        const data = await response.json().catch(() => null);

        if (!response.ok || !data?.ok) {
          throw new Error(
            `No se pudo crear el despiece de ${group.material}: ${
              data?.message || "respuesta invalida"
            }`
          );
        }

        created.push(data);
      }

      setCsvImportPlan(null);
      await loadProjects();

      const first = created[0];

      if (first?.proyecto) {
        setProject({ ...EMPTY_PROJECT, ...first.proyecto });
        setPieces(
          (first.piezas || []).length ? first.piezas : [emptyPiece(0)]
        );
        setResult(null);
        setAlternatives([]);
        setBoardIndex(0);
        setSelectedPiece(null);
        setStep(2);
        setTab("editor");
      }

      notify(
        `${created.length} despieces creados por material. Los demas estan en Despieces guardados.`
      );
    } catch (error) {
      notify(
        error.message || "No se pudieron crear los despieces del CSV.",
        "err"
      );
    } finally {
      setBusy("");
    }
  };

  const elegirAlternativa = (alternative) => {
    setResult({
      strategy: alternative.strategy,
      strategyLabel: alternative.strategyLabel,
      summary: alternative.summary,
      boards: alternative.boards,
      rejected: alternative.rejected,
      project: result?.project,
    });
    setBoardIndex(0);
    setSelectedPiece(null);
  };

  const filteredProjects = useMemo(() => {
    const term = historySearch.trim().toLowerCase();
    if (!term) return projects;
    return projects.filter((item) => [item.codigo, item.nombre, item.cliente, item.material, item.estado]
      .filter(Boolean)
      .some((value) => String(value).toLowerCase().includes(term)));
  }, [projects, historySearch]);

  return (
    <div className="production-cut-page">
      <section className="production-hero">
        <div>
          <span className="production-eyebrow">PRODUCCIÓN · OPTIMIZADOR 2D</span>
          <h2>Optimizador de corte</h2>
          <p>
            Crea despieces desde cero, respeta kerf, márgenes, rotación y veta, compara estrategias y genera el PDF operativo en color o en blanco y negro.
          </p>
        </div>
        <div className="production-hero-actions">
          <button type="button" className="ghost" onClick={() => setTab(tab === "guardados" ? "editor" : "guardados") }>
            {tab === "guardados" ? "Volver al editor" : "Despieces guardados"}
          </button>
          <button type="button" className="primary" onClick={newProject}>+ Nuevo despiece</button>
        </div>
      </section>

      {message ? <div className={`production-message ${message.type}`}>{message.text}</div> : null}

      {tab === "guardados" ? (
        <section className="production-history-card">
          <div className="production-section-head">
            <div><span>HISTORIAL</span><h3>Despieces guardados</h3><p>Abre proyectos, revisa su estado y continúa trabajando.</p></div>
            <input type="search" value={historySearch} onChange={(event) => setHistorySearch(event.target.value)} placeholder="Buscar código, proyecto, cliente o material" />
          </div>

          <div className="production-history-table-wrap">
            <table className="production-history-table">
              <thead><tr><th>Código</th><th>Proyecto</th><th>Material</th><th>Piezas</th><th>Láminas</th><th>Aprovech.</th><th>Estado</th><th>Actualizado</th><th /></tr></thead>
              <tbody>
                {filteredProjects.map((item) => (
                  <tr key={item.id_despiece}>
                    <td><strong>{item.codigo}</strong></td>
                    <td><span>{item.nombre}</span><small>{item.cliente || "Sin cliente"}</small></td>
                    <td>{item.material || "—"}<small>{fmt(item.espesor_mm)} mm</small></td>
                    <td>{fmt(item.piezas, 0)}</td>
                    <td>{item.laminas ?? "—"}</td>
                    <td>{item.aprovechamiento_pct != null ? `${fmt(item.aprovechamiento_pct)} %` : "—"}</td>
                    <td><span className={`production-status ${String(item.estado || "").toLowerCase()}`}>{item.estado}</span></td>
                    <td>{dateText(item.actualizado_en)}</td>
                    <td><div className="production-row-actions"><button type="button" onClick={() => openSaved(item.id_despiece)}>Abrir</button><button type="button" className="danger" onClick={() => deleteSaved(item)}>Eliminar</button></div></td>
                  </tr>
                ))}
                {!filteredProjects.length ? <tr><td colSpan="9" className="empty">No hay despieces guardados.</td></tr> : null}
              </tbody>
            </table>
          </div>
        </section>
      ) : (
        <>
          <section className="production-steps">
            {["Proyecto", "Piezas", "Optimización", "Producción"].map((label, index) => {
              const value = index + 1;
              return <button type="button" key={label} className={`${step === value ? "active" : ""} ${step > value ? "done" : ""}`} onClick={() => setStep(value)}><span>{String(value).padStart(2, "0")}</span><strong>{label}</strong></button>;
            })}
          </section>

          {step === 1 ? (
            <section className="production-work-grid project-step">
              <div className="production-card">
                <div className="production-section-head compact"><div><span>01 · PROYECTO</span><h3>Datos del trabajo</h3><p>Define la lámina real que usará producción.</p></div></div>
                <div className="production-form-grid">
                  <label className="wide"><span>Nombre del proyecto *</span><input value={project.nombre || ""} onChange={(e) => setProjectField("nombre", e.target.value)} placeholder="Ej: Cocina Palermo · Torre 3" /></label>
                  <label><span>Cliente / referencia</span><input value={project.cliente || ""} onChange={(e) => setProjectField("cliente", e.target.value)} placeholder="Opcional" /></label>
                  <label><span>Material</span><input value={project.material || ""} onChange={(e) => setProjectField("material", e.target.value)} placeholder="MDF RH Blanco" /></label>
                  <label><span>Espesor (mm)</span><input type="number" step="0.1" value={project.espesor_mm} onChange={(e) => setProjectField("espesor_mm", e.target.value)} /></label>
                  <label><span>Lámina largo (mm)</span><input type="number" value={project.lamina_largo_mm} onChange={(e) => setProjectField("lamina_largo_mm", e.target.value)} /></label>
                  <label><span>Lámina ancho (mm)</span><input type="number" value={project.lamina_ancho_mm} onChange={(e) => setProjectField("lamina_ancho_mm", e.target.value)} /></label>
                  <label><span>Kerf / disco (mm)</span><input type="number" step="0.1" value={project.kerf_mm} onChange={(e) => setProjectField("kerf_mm", e.target.value)} /></label>
                  <label><span>Margen exterior (mm)</span><input type="number" step="0.1" value={project.margen_mm} onChange={(e) => setProjectField("margen_mm", e.target.value)} /></label>
                  <label><span>Retal mínimo largo (mm)</span><input type="number" value={project.retal_min_largo_mm} onChange={(e) => setProjectField("retal_min_largo_mm", e.target.value)} /></label>
                  <label><span>Retal mínimo ancho (mm)</span><input type="number" value={project.retal_min_ancho_mm} onChange={(e) => setProjectField("retal_min_ancho_mm", e.target.value)} /></label>
                  <label className="wide"><span>Notas</span><textarea rows="3" value={project.notas || ""} onChange={(e) => setProjectField("notas", e.target.value)} placeholder="Indicaciones generales de producción" /></label>
                </div>
                <div className="production-form-actions"><button type="button" className="secondary" onClick={loadExample}>Cargar ejemplo</button><button type="button" className="primary" onClick={() => setStep(2)}>Continuar a piezas →</button></div>
              </div>

              <aside className="production-card production-board-preview">
                <span>FORMATO ACTUAL</span><strong>{fmt(project.lamina_largo_mm, 0)} × {fmt(project.lamina_ancho_mm, 0)} mm</strong>
                <div className="mini-board"><i style={{ inset: `${Math.min(18, (number(project.margen_mm) / Math.max(1, number(project.lamina_ancho_mm))) * 100)}%` }} /></div>
                <dl><div><dt>Área bruta</dt><dd>{fmt((number(project.lamina_largo_mm) * number(project.lamina_ancho_mm)) / 1000000, 2)} m²</dd></div><div><dt>Kerf</dt><dd>{fmt(project.kerf_mm)} mm</dd></div><div><dt>Margen</dt><dd>{fmt(project.margen_mm)} mm</dd></div></dl>
              </aside>
            </section>
          ) : null}

          {step === 2 ? (
            <section className="production-card pieces-step">
              <div className="production-section-head">
                <div><span>02 · PIEZAS</span><h3>Lista de corte</h3><p>Edita como una tabla. Puedes pegar directamente filas copiadas desde Excel.</p></div>
                <div className="production-piece-actions">
                  <button type="button" className="ghost" onClick={() => setPasteOpen(true)}>Pegar desde Excel</button>
                  <button type="button" className="ghost" onClick={() => setFotoOpen(true)} title="Leer una lista escrita a mano (Alt+F)">📷 Importar desde foto</button>
                  <input
                    id="production-csv-import"
                    type="file"
                    accept=".csv,text/csv"
                    hidden
                    onChange={importCsvFile}
                  />
                  <button
                    type="button"
                    className="ghost"
                    onClick={() => document.getElementById("production-csv-import")?.click()}
                  >
                    Importar CSV
                  </button>
                  <button type="button" className="ghost" onClick={loadExample}>Cargar ejemplo</button>
                  <button type="button" className="secondary" onClick={addPiece}>+ Agregar pieza</button>
                </div>
              </div>

              <div className="production-piece-summary opt-resumen">
                <article><span>Referencias</span><strong>{pieces.length}</strong></article>
                <article><span>Piezas</span><strong>{totalUnits}</strong></article>
                <article><span>Área piezas</span><strong>{fmt(estimatedArea / 1000000, 2)} m²</strong><small>≈ {fmt(Math.ceil((estimatedArea / Math.max(1, laminaUtil.largo * laminaUtil.ancho)) * 10) / 10, 1)} láminas mínimo</small></article>
                <article><span>Canto flexible</span><strong>{fmt(metrosCanto.flexible, 1)} m</strong></article>
                <article><span>Canto rígido</span><strong>{fmt(metrosCanto.rigido, 1)} m</strong></article>
                <article className={piezasQueNoCaben ? "is-alerta" : piezasIncompletas ? "is-aviso" : "is-ok"}>
                  <span>Revisión</span>
                  <strong>{piezasQueNoCaben ? `${piezasQueNoCaben} no caben` : piezasIncompletas ? `${piezasIncompletas} incompletas` : "Todo listo"}</strong>
                  <small>Lámina útil {fmt(laminaUtil.largo, 0)} × {fmt(laminaUtil.ancho, 0)} mm</small>
                </article>
              </div>

              <div className="canto-helpbar opt-ayuda-canto">
                <div><strong>CANTO</strong><span>Clic en un borde de la pieza para cambiarlo · clic en el centro cambia los 4.</span></div>
                <div className="canto-helpbar-legend"><span><i className="opt-l empty" /> Sin canto</span><span><i className="opt-l flexible" /> Flexible</span><span><i className="opt-l rigid" /> Rígido</span><small>L = lados largos · A = lados anchos</small></div>
              </div>

              <div className="production-piece-table-wrap">
                <table className="production-piece-table">
                  <thead><tr><th>#</th><th>Código</th><th>Descripción</th><th>Largo mm</th><th>Ancho mm</th><th>Cant.</th><th>Veta</th><th>Girar</th><th className="canto-column-head"><span>Canto / Madecanto</span><small>L1 · L2 · A1 · A2</small></th><th /></tr></thead>
                  <tbody>
                    {pieces.map((piece, index) => (
                      <tr key={`${piece.id_pieza || "new"}-${index}`} className={problemas[index] ? `opt-fila-${problemas[index].tipo}` : ""}>
                        <td>{String(index + 1).padStart(2, "0")}</td>
                        <td><input value={piece.codigo_pieza || ""} onChange={(e) => setPieceField(index, "codigo_pieza", e.target.value)} /></td>
                        <td>
                          <input value={piece.descripcion || ""} onChange={(e) => setPieceField(index, "descripcion", e.target.value)} placeholder="Nombre de la pieza" />
                          {problemas[index] ? <small className={`opt-aviso is-${problemas[index].tipo}`}>{problemas[index].tipo === "grande" ? "⚠ " : ""}{problemas[index].texto}</small> : null}
                        </td>
                        <td><input type="number" step="0.1" value={piece.largo_mm} onChange={(e) => setPieceField(index, "largo_mm", e.target.value)} /></td>
                        <td><input type="number" step="0.1" value={piece.ancho_mm} onChange={(e) => setPieceField(index, "ancho_mm", e.target.value)} /></td>
                        <td><input type="number" min="1" value={piece.cantidad} onChange={(e) => setPieceField(index, "cantidad", e.target.value)} /></td>
                        <td><select value={piece.veta || "LIBRE"} onChange={(e) => setPieceField(index, "veta", e.target.value)}><option value="LIBRE">Libre</option><option value="FIJA">Fija</option></select></td>
                        <td className="center"><input type="checkbox" checked={Boolean(piece.rotar)} disabled={piece.veta === "FIJA"} onChange={(e) => setPieceField(index, "rotar", e.target.checked)} /></td>
                        <td className="canto-cell"><CantoSelector piece={piece} onChange={(field, value) => setPieceField(index, field, value)} /></td>
                        <td>
                          <div className="opt-fila-acciones">
                            <button type="button" className="opt-duplicar" onClick={() => duplicatePiece(index)} title="Duplicar fila" aria-label={`Duplicar ${piece.codigo_pieza || index + 1}`}>⧉</button>
                            <button type="button" className="remove" onClick={() => removePiece(index)} title="Quitar fila" aria-label={`Quitar ${piece.codigo_pieza || index + 1}`}>×</button>
                          </div>
                        </td>
                      </tr>
                    ))}
                  </tbody>
                </table>
              </div>

              <div className="production-form-actions opt-barra-fija">
                <div className="opt-barra-info">
                  <strong>{totalUnits} piezas · {fmt(estimatedArea / 1000000, 2)} m²</strong>
                  <span className={piezasQueNoCaben ? "is-alerta" : ""}>
                    {piezasQueNoCaben ? `${piezasQueNoCaben} referencia(s) no caben en la lámina` : `Canto: ${fmt(metrosCanto.flexible, 1)} m flexible · ${fmt(metrosCanto.rigido, 1)} m rígido`}
                  </span>
                </div>
                <button type="button" className="secondary" onClick={() => setStep(1)}>← Proyecto</button>
                <button type="button" className="secondary" data-atajo="guardar" onClick={save} disabled={Boolean(busy)}>{busy === "save" ? "Guardando..." : "Guardar borrador"}</button>
                <button type="button" className="primary optimize" data-atajo="principal" onClick={optimize} disabled={Boolean(busy)} title="Ctrl+Enter">{busy === "optimize" ? "Calculando alternativas..." : "Optimizar despiece →"}</button>
              </div>
            </section>
          ) : null}

          {step === 4 ? (
            !result ? (
              <section className="production-card opt-orden-vacia">
                <h3>Todavía no hay orden de producción</h3>
                <p>Optimiza el despiece para generar las láminas, los cortes y el listado del taller.</p>
                <button type="button" className="primary" onClick={() => setStep(2)}>Ir a las piezas</button>
              </section>
            ) : (
              <section className="opt-orden">
                <div className="production-card opt-orden-cabeza">
                  <div>
                    <span className="opt-kicker">Orden de producción · {project.codigo || "sin código"}</span>
                    <h3>{project.nombre || "Proyecto sin nombre"}</h3>
                    <p>{project.cliente || "Sin cliente"} · {project.material || "Material"} {fmt(project.espesor_mm)} mm · lámina {fmt(project.lamina_largo_mm, 0)} × {fmt(project.lamina_ancho_mm, 0)} mm</p>
                  </div>
                  <span className={`opt-estado is-${String(project.estado || "").toLowerCase()}`}>{project.estado === "APROBADO" ? "✓ Aprobado" : project.estado === "OPTIMIZADO" ? "Optimizado · por aprobar" : project.estado || "Borrador"}</span>
                  <div className="opt-orden-acciones">
                    <button type="button" className="opt-btn-aprobar" onClick={approve} disabled={Boolean(busy) || project.estado === "APROBADO"}>{busy === "approve" ? "Aprobando..." : project.estado === "APROBADO" ? "✓ Aprobado para producción" : "Aprobar para producción"}</button>
                    <button type="button" className="opt-btn" onClick={() => downloadPdf("color")} disabled={Boolean(busy)}>{busy === "pdf-color" ? "Generando…" : "PDF a color"}</button>
                    <button type="button" className="opt-btn" onClick={() => downloadPdf("bn")} disabled={Boolean(busy)}>{busy === "pdf-bn" ? "Generando…" : "PDF B/N"}</button>
                    <button type="button" className="opt-btn" onClick={() => window.print()}>Imprimir</button>
                  </div>
                </div>

                <div className="opt-orden-kpis">
                  <article className="is-principal"><span>Láminas a cortar</span><strong>{orden.laminas}</strong><small>{project.material || "Material"} {fmt(project.espesor_mm)} mm</small></article>
                  <article><span>Piezas</span><strong>{result.summary?.pieceCount ?? totalUnits}</strong><small>{result.summary?.rejectedCount ? `${result.summary.rejectedCount} sin ubicar` : "todas ubicadas"}</small></article>
                  <article><span>Aprovechamiento</span><strong>{fmt(result.summary?.efficiencyPct)} %</strong><i className="opt-barrita"><b style={{ width: `${Math.min(100, number(result.summary?.efficiencyPct))}%` }} /></i></article>
                  <article><span>Cortes</span><strong>{orden.cortes}</strong><small>{fmt(orden.metrosCorte, 1)} m de corte</small></article>
                  <article><span>Retales aprovechables</span><strong>{orden.retales}</strong><small>{fmt(orden.areaRetales, 2)} m²</small></article>
                  <article><span>Canto flexible</span><strong>{fmt(metrosCanto.flexible, 1)} m</strong><small>compra sugerida {fmt(Math.ceil(metrosCanto.flexible * 1.1), 0)} m (+10 %)</small></article>
                  <article><span>Canto rígido</span><strong>{fmt(metrosCanto.rigido, 1)} m</strong><small>compra sugerida {fmt(Math.ceil(metrosCanto.rigido * 1.1), 0)} m (+10 %)</small></article>
                </div>

                {result.rejected?.length ? <div className="production-warning"><strong>Piezas sin ubicar</strong><span>{result.rejected.map((piece) => `${piece.codigo} (${piece.width}×${piece.height})`).join(", ")}</span></div> : null}

                <div className="opt-orden-grid">
                  <div className="production-card">
                    <div className="opt-seccion"><h4>Láminas</h4><small>Clic para ver el plano y la secuencia de cortes</small></div>
                    <div className="opt-miniaturas">
                      {(result.boards || []).map((board, i) => {
                        const W = number(project.lamina_largo_mm, 2440);
                        const H = number(project.lamina_ancho_mm, 1830);
                        const usada = (board.placements || []).reduce((t, pz) => t + number(pz.width) * number(pz.height), 0);
                        return (
                          <button type="button" key={board.index || i} className="opt-mini" onClick={() => { setBoardIndex(i); setSelectedPiece(null); setStep(3); }}>
                            <svg viewBox={`0 0 ${W} ${H}`} preserveAspectRatio="xMidYMid meet" aria-hidden="true">
                              <rect x="0" y="0" width={W} height={H} className="opt-mini-lamina" />
                              {(board.placements || []).map((pz, k) => (
                                <rect key={pz.instanceId || k} x={pz.x} y={pz.y} width={pz.width} height={pz.height}
                                      className={`opt-mini-pieza tono-${colorIndexForCode(pz.codigo, 8)}`} />
                              ))}
                            </svg>
                            <span><strong>Lámina {i + 1}</strong><small>{board.placements?.length || 0} piezas · {board.cutPlan?.steps?.length || 0} cortes · {fmt((usada / (W * H)) * 100, 0)} %</small></span>
                          </button>
                        );
                      })}
                    </div>
                  </div>

                  <div className="production-card">
                    <div className="opt-seccion"><h4>Listado de piezas</h4><small>{pieces.length} referencias · {totalUnits} piezas</small></div>
                    <div className="production-piece-table-wrap">
                      <table className="opt-tabla-orden">
                        <thead><tr><th>Código</th><th>Descripción</th><th>Medida (mm)</th><th>Cant.</th><th>Veta</th><th>Canto</th></tr></thead>
                        <tbody>
                          {pieces.map((pz, i) => (
                            <tr key={`${pz.codigo_pieza}-${i}`}>
                              <td><strong>{pz.codigo_pieza}</strong></td>
                              <td>{pz.descripcion}</td>
                              <td className="is-num">{fmt(pz.largo_mm, 1)} × {fmt(pz.ancho_mm, 1)}</td>
                              <td className="is-num">{fmt(pz.cantidad, 0)}</td>
                              <td>{pz.veta === "FIJA" ? "Fija" : "Libre"}</td>
                              <td><small>{cantoDescription(pz)}</small></td>
                            </tr>
                          ))}
                        </tbody>
                      </table>
                    </div>
                  </div>
                </div>
              </section>
            )
          ) : null}

          {step === 3 ? (
            <section className="production-results-layout">
              <div className="production-results-main">
                <div className="production-result-kpis">
                  <article className="accent"><span>Láminas</span><strong>{result?.summary?.boardCount ?? 0}</strong><small>{result?.strategyLabel || "Sin calcular"}</small></article>
                  <article><span>Piezas colocadas</span><strong>{result?.summary?.pieceCount ?? 0}</strong><small>{result?.summary?.rejectedCount ? `${result.summary.rejectedCount} rechazadas` : "Todas ubicadas"}</small></article>
                  <article><span>Aprovechamiento</span><strong>{fmt(result?.summary?.efficiencyPct)}%</strong><small>Área geométrica</small></article>
                  <article><span>Desperdicio</span><strong>{fmt(result?.summary?.wastePct)}%</strong><small>Incluye márgenes</small></article>
                  <article><span>Corte estimado</span><strong>{fmt(number(result?.summary?.cutLengthMmEstimated) / 1000, 1)} m</strong><small>Referencia operativa</small></article>
                </div>

                {alternatives.length > 1 ? (() => {
                  // la mejor: menos láminas y, a igual número, más aprovechamiento
                  const mejor = [...alternatives].sort((a, b) => a.summary.boardCount - b.summary.boardCount || b.summary.efficiencyPct - a.summary.efficiencyPct)[0];
                  return (
                    <div className="production-alternatives opt-alternativas"><span>ALTERNATIVAS CALCULADAS · elige la que prefieras</span><div>{alternatives.map((alternative) => (
                      <button type="button" key={alternative.strategy} className={result?.strategy === alternative.strategy ? "active" : ""} onClick={() => elegirAlternativa(alternative)} aria-pressed={result?.strategy === alternative.strategy}>
                        <strong>{alternative.strategyLabel}{alternative.strategy === mejor.strategy ? <em>Recomendada</em> : null}</strong>
                        <small>{alternative.summary.boardCount} láminas · {fmt(alternative.summary.efficiencyPct)} % aprovechado</small>
                        <i className="opt-barrita"><b style={{ width: `${Math.min(100, number(alternative.summary.efficiencyPct))}%` }} /></i>
                      </button>
                    ))}</div></div>
                  );
                })() : null}

                {result?.rejected?.length ? <div className="production-warning"><strong>Piezas que no caben</strong><span>{result.rejected.map((piece) => `${piece.codigo} (${piece.width}×${piece.height})`).join(", ")}</span></div> : null}

                <div className="production-card board-workspace">
                  <div className="production-section-head compact"><div><span>03 · DISTRIBUCIÓN</span><h3>Lámina {boardIndex + 1} de {result?.boards?.length || 0}</h3><p>{fmt(project.lamina_largo_mm, 0)} × {fmt(project.lamina_ancho_mm, 0)} mm · {project.material || "Material"}</p></div><div className="board-nav"><button type="button" onClick={() => setBoardIndex((current) => Math.max(0, current - 1))} disabled={boardIndex <= 0}>←</button><select value={boardIndex} onChange={(e) => { setBoardIndex(Number(e.target.value)); setSelectedPiece(null); }}>{(result?.boards || []).map((board, index) => <option key={board.index || index} value={index}>Lámina {index + 1}</option>)}</select><button type="button" onClick={() => setBoardIndex((current) => Math.min((result?.boards?.length || 1) - 1, current + 1))} disabled={boardIndex >= (result?.boards?.length || 1) - 1}>→</button></div></div>
                  {currentBoard ? <PlanoLamina board={currentBoard} project={project} controles={controlesPlano}>{(capa) => <BoardDiagram board={currentBoard} project={project} selectedPiece={selectedPiece} onSelectPiece={setSelectedPiece} overlay={capa} />}</PlanoLamina> : <div className="production-empty">Optimiza el proyecto para ver las láminas.</div>}
                </div>
              </div>

              <aside className="production-result-side">
                <div className="production-card piece-inspector">
                  <span>INSPECTOR</span>
                  {currentSelectedPiece ? <><h3>{currentSelectedPiece.codigo}</h3><p>{currentSelectedPiece.descripcion}</p><dl><div><dt>Medida</dt><dd>{fmt(currentSelectedPiece.width, 0)} × {fmt(currentSelectedPiece.height, 0)} mm</dd></div><div><dt>Rotada</dt><dd>{currentSelectedPiece.rotated ? "Sí" : "No"}</dd></div><div><dt>Veta</dt><dd>{currentSelectedPiece.veta === "FIJA" ? "Fija" : "Libre"}</dd></div><div className="inspector-canto"><dt>Canto</dt><dd>{cantoDescription(currentSelectedPiece)}</dd></div></dl></> : <p>Haz clic en una pieza del plano para inspeccionarla.</p>}
                </div>

                {currentBoard?.cutPlan ? <SecuenciaCortes board={currentBoard} index={boardIndex} /> : <div className="production-card cut-sequence"><span>CORTES SUGERIDOS</span><h3>Lámina {boardIndex + 1}</h3><div><strong>Verticales</strong><p>{currentBoard?.cuts?.verticalCuts?.length ? currentBoard.cuts.verticalCuts.map((value) => `${Math.round(value)} mm`).join(" · ") : "Sin líneas internas"}</p></div><div><strong>Horizontales</strong><p>{currentBoard?.cuts?.horizontalCuts?.length ? currentBoard.cuts.horizontalCuts.map((value) => `${Math.round(value)} mm`).join(" · ") : "Sin líneas internas"}</p></div><small>Secuencia orientativa. Debe validarse con la máquina, estabilidad y veta antes de ejecutar.</small></div>}

                <div className="production-card approval-card"><span>04 · PRODUCCIÓN Y PDF</span><h3>{project.estado === "APROBADO" ? "Aprobado" : "Listo para revisar"}</h3><p>Cuando confirmes el resultado, congela esta revisión y descarga el PDF operativo con el estilo que necesites.</p><button type="button" className="approve" onClick={approve} disabled={!result || Boolean(busy)}>{busy === "approve" ? "Aprobando..." : project.estado === "APROBADO" ? "✓ Aprobado para producción" : "Aprobar para producción"}</button><div className="pdf-style-switch"><button type="button" className={pdfMode === "color" ? "active" : ""} onClick={() => setPdfMode("color")}>Modo color</button><button type="button" className={pdfMode === "bn" ? "active" : ""} onClick={() => setPdfMode("bn")}>Modo B/N</button></div><div className="pdf-actions-grid"><button type="button" className={`pdf ${pdfMode === "color" ? "is-active" : ""}`} onClick={() => downloadPdf("color")} disabled={!result || Boolean(busy)}>{busy === "pdf-color" ? "Generando color..." : "Descargar PDF a color"}</button><button type="button" className={`pdf pdf-bn ${pdfMode === "bn" ? "is-active" : ""}`} onClick={() => downloadPdf("bn")} disabled={!result || Boolean(busy)}>{busy === "pdf-bn" ? "Generando B/N..." : "Descargar PDF B/N"}</button></div><small className="approval-note">El PDF a color ayuda a identificar piezas más rápido. El B/N está pensado para impresión económica o fotocopia.</small><button type="button" className="opt-ver-orden" onClick={() => setStep(4)} disabled={!result}>Ver orden de producción →</button><button type="button" className="reopt" onClick={() => setStep(2)}>Editar piezas / recalcular</button></div>
              </aside>
            </section>
          ) : null}
        </>
      )}

      {csvImportPlan ? (
        <MaestroImportModal
          plan={csvImportPlan}
          busy={busy}
          onClose={() => setCsvImportPlan(null)}
          onChange={setCsvGroupField}
          onCreate={createCsvProjects}
        />
      ) : null}
      {fotoOpen ? (
        <ImportarFotoModal
          onClose={() => setFotoOpen(false)}
          onUsar={(lista) => {
            setPieces((current) => {
              const vacias = current.every((p) => !number(p.largo_mm) && !number(p.ancho_mm));
              const base = vacias ? [] : current;
              return [...base, ...lista.map((p, i) => ({ ...p, codigo_pieza: String(base.length + i + 1) }))];
            });
            setFotoOpen(false);
            setStep(2);
            notify(`${lista.length} piezas importadas desde la foto. Revísalas y pulsa Ctrl+Enter para optimizar.`);
          }}
        />
      ) : null}
      {pasteOpen ? (
        <div className="production-modal-backdrop" onMouseDown={() => setPasteOpen(false)}>
          <section className="production-paste-modal" onMouseDown={(event) => event.stopPropagation()}>
            <header><div><span>IMPORTAR DESDE EXCEL</span><h3>Pega las filas copiadas</h3></div><button type="button" onClick={() => setPasteOpen(false)}>×</button></header>
            <p>Copia desde Excel: <strong>Código · Descripción · Largo · Ancho · Cantidad · Veta · Rotar</strong>. Opcionalmente agrega <strong>L1 · L2 · A1 · A2</strong> con valores R, F o vacío. Si la descripción viene vacía, STR crea “Pieza + código” automáticamente.</p>
            <textarea rows="12" value={pasteText} onChange={(event) => setPasteText(event.target.value)} placeholder={"Código\tDescripción\tLargo\tAncho\tCantidad\tVeta\tRotar\tL1\tL2\tA1\tA2\n27\t\t780\t1175\t2\tLibre\tNo\tR\tF\t\tR"} />
            <footer><button type="button" className="secondary" onClick={() => setPasteOpen(false)}>Cancelar</button><button type="button" className="primary" onClick={applyPaste}>Importar filas</button></footer>
          </section>
        </div>
      ) : null}
    </div>
  );
}

export default ProduccionDespieces;
