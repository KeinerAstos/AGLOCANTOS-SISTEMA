import { useState } from "react";
import "../styles/graficas.css";

// Gráficas SVG de Trazo (sin librerías). Siguen la guía dataviz:
//  · un solo eje (nunca dos escalas), barras delgadas con 4 px de radio en la punta y 2 px de separación,
//  · paleta categórica validada (azul, naranja, aqua) en orden fijo; colores por CSS (--g-s1…--g-s3) según el tema,
//  · tooltip al pasar el mouse o con el teclado, zona de clic más grande que la barra, leyenda si hay 2+ series
//    y "Ver tabla" como alternativa accesible (el aqua claro queda bajo 3:1 de contraste).

function pasoRedondo(max) {
  const bruto = Math.max(1e-9, max / 3);
  const mag = 10 ** Math.floor(Math.log10(bruto));
  return [1, 2, 2.5, 5, 10].map((k) => k * mag).find((v) => v >= bruto) || bruto;
}

function escala(valores) {
  const max = Math.max(0, ...valores);
  const min = Math.min(0, ...valores);
  const paso = pasoRedondo(Math.max(max - min, 1));
  const tope = Math.ceil(max / paso) * paso || paso;
  const piso = Math.floor(min / paso) * paso;
  const guias = [];
  for (let v = piso; v <= tope + paso / 2; v += paso) guias.push(Math.round(v * 1e6) / 1e6);
  return { tope, piso, guias };
}

// barra con 4 px de radio solo en la punta (arriba si es positiva, abajo si es negativa)
function barra(x, yBase, w, h) {
  const neg = h < 0;
  const alto = Math.abs(h);
  const r = Math.min(4, w / 2, alto);
  if (alto <= 0) return "";
  if (!neg) {
    const y = yBase - alto;
    return `M${x},${yBase}V${y + r}Q${x},${y} ${x + r},${y}H${x + w - r}Q${x + w},${y} ${x + w},${y + r}V${yBase}Z`;
  }
  const y = yBase + alto;
  return `M${x},${yBase}V${y - r}Q${x},${y} ${x + r},${y}H${x + w - r}Q${x + w},${y} ${x + w},${y - r}V${yBase}Z`;
}

function Leyenda({ series, verTabla, setVerTabla }) {
  return (
    <div className="g-leyenda">
      {series.length > 1 ? series.map((s) => <span key={s.k}><i className={`g-${s.color}`} /> {s.nombre}</span>) : null}
      <button type="button" className="g-link" onClick={() => setVerTabla((v) => !v)} aria-pressed={verTabla}>
        {verTabla ? "Ver gráfica" : "Ver tabla"}
      </button>
    </div>
  );
}

function TablaDatos({ datos, series, formato, extra = [] }) {
  return (
    <div className="g-tabla-wrap">
      <table className="rp-tabla g-tabla">
        <thead><tr><th>Periodo</th>{series.map((s) => <th key={s.k} className="num">{s.nombre}</th>)}{extra.map((e) => <th key={e.nombre} className="num">{e.nombre}</th>)}</tr></thead>
        <tbody>
          {datos.map((d) => (
            <tr key={d.clave}>
              <td>{d.etiquetaLarga || d.etiqueta}</td>
              {series.map((s) => <td key={s.k} className="num">{formato(d[s.k])}</td>)}
              {extra.map((e) => <td key={e.nombre} className="num">{e.valor(d)}</td>)}
            </tr>
          ))}
        </tbody>
      </table>
    </div>
  );
}

/**
 * Barras verticales agrupadas (1 a 3 series) sobre un eje.
 * datos: [{ clave, etiqueta, etiquetaLarga, [serie.k]: número }]
 * series: [{ k, nombre, color: "s1"|"s2"|"s3" }]
 * activo / onElegir: resalta y permite elegir una barra (p. ej. el día del detalle).
 * extraTooltip: [{ nombre, valor: (d) => texto }] líneas adicionales del tooltip y la tabla.
 */
export function BarrasAgrupadas({ titulo, subtitulo, datos, series, formato, formatoEje, activo, onElegir, extraTooltip = [], alto = 240, cargando = false, vacio = "Sin datos para este periodo." }) {
  const [hover, setHover] = useState(null);
  const [verTabla, setVerTabla] = useState(false);
  const W = 760, H = alto, IZQ = 58, ABAJO = 26, ARRIBA = 12;
  const valores = datos.flatMap((d) => series.map((s) => Number(d[s.k]) || 0));
  const { tope, piso, guias } = escala(valores);
  const altoUtil = H - ABAJO - ARRIBA;
  const y = (v) => ARRIBA + ((tope - v) / (tope - piso || 1)) * altoUtil;
  const ancho = (W - IZQ) / Math.max(1, datos.length);
  const grupo = Math.min(series.length * 22, ancho * 0.7);
  const anchoBarra = Math.max(3, (grupo - (series.length - 1) * 2) / series.length);
  const cada = Math.max(1, Math.ceil(datos.length / 16));          // cuántas etiquetas del eje se saltan
  const elegible = typeof onElegir === "function";

  return (
    <div className="g-caja">
      <div className="g-cabeza">
        <div>{titulo ? <h3>{titulo}</h3> : null}{subtitulo ? <p>{subtitulo}</p> : null}</div>
        <Leyenda series={series} verTabla={verTabla} setVerTabla={setVerTabla} />
      </div>
      {!datos.length ? <p className="g-vacio">{cargando ? "Cargando…" : vacio}</p> : verTabla ? (
        <TablaDatos datos={datos} series={series} formato={formato} extra={extraTooltip} />
      ) : (
        <div className={`g-lienzo${cargando ? " is-cargando" : ""}`} onMouseLeave={() => setHover(null)}>
          <svg viewBox={`0 0 ${W} ${H}`} preserveAspectRatio="none" role="img" aria-label={titulo || "Gráfica de barras"}>
            {guias.map((v) => (
              <g key={v}>
                <line x1={IZQ} x2={W} y1={y(v)} y2={y(v)} className={v === 0 ? "g-base" : "g-guia"} />
                <text x={IZQ - 8} y={y(v) + 4} className="g-eje" textAnchor="end">{formatoEje(v)}</text>
              </g>
            ))}
            {datos.map((d, i) => {
              const x0 = IZQ + ancho * i + (ancho - grupo) / 2;
              const esActivo = activo !== undefined && activo !== null && activo === d.clave;
              const atenuar = hover !== null && hover !== i;
              return (
                <g key={d.clave} className={`g-grupo${atenuar ? " is-atenuado" : ""}${esActivo ? " is-activo" : ""}`}>
                  {esActivo ? <rect x={IZQ + ancho * i + 1} y={ARRIBA} width={ancho - 2} height={altoUtil} rx="4" className="g-activo-fondo" /> : null}
                  {series.map((s, j) => {
                    const v = Number(d[s.k]) || 0;
                    const h = y(0) - y(v);
                    return <path key={s.k} className={`g-${s.color} g-barra`} d={barra(x0 + j * (anchoBarra + 2), y(0), anchoBarra, Math.abs(h) < 1.5 && v !== 0 ? Math.sign(h) * 1.5 : h)} />;
                  })}
                  {i % cada === 0 || esActivo ? <text x={IZQ + ancho * i + ancho / 2} y={H - 8} textAnchor="middle" className={`g-eje${esActivo ? " is-fuerte" : ""}`}>{d.etiqueta}</text> : null}
                  <rect x={IZQ + ancho * i} y={ARRIBA} width={ancho} height={altoUtil + ABAJO} className="g-zona"
                        onMouseEnter={() => setHover(i)} onFocus={() => setHover(i)} onBlur={() => setHover(null)}
                        {...(elegible ? {
                          role: "button", tabIndex: 0, "aria-label": `${d.etiquetaLarga || d.etiqueta}: ${series.map((s) => `${s.nombre} ${formato(d[s.k])}`).join(", ")}`,
                          onClick: () => onElegir(d),
                          onKeyDown: (e) => { if (e.key === "Enter" || e.key === " ") { e.preventDefault(); onElegir(d); } },
                        } : { tabIndex: 0, "aria-label": `${d.etiquetaLarga || d.etiqueta}: ${series.map((s) => `${s.nombre} ${formato(d[s.k])}`).join(", ")}` })} />
                </g>
              );
            })}
          </svg>
          {hover !== null && datos[hover] ? (
            <div className={`g-tooltip${hover > datos.length * 0.7 ? " a-la-izquierda" : ""}`} style={{ left: `${((IZQ + ancho * hover + ancho / 2) / W) * 100}%` }}>
              <strong>{datos[hover].etiquetaLarga || datos[hover].etiqueta}</strong>
              {series.map((s) => <span key={s.k}><i className={`g-${s.color}`} /> {s.nombre} <b>{formato(datos[hover][s.k])}</b></span>)}
              {extraTooltip.map((e) => <span key={e.nombre} className="g-extra">{e.nombre} <b>{e.valor(datos[hover])}</b></span>)}
              {elegible ? <small>Clic para ver el detalle</small> : null}
            </div>
          ) : null}
        </div>
      )}
    </div>
  );
}

/** Línea simple (una serie), p. ej. margen % por periodo. Marca el último punto con su valor. */
export function LineaSimple({ titulo, subtitulo, datos, k, nombre, formato, formatoEje, color = "s1", alto = 170 }) {
  const [hover, setHover] = useState(null);
  const [verTabla, setVerTabla] = useState(false);
  const W = 400, H = alto, IZQ = 40, ABAJO = 22, ARRIBA = 16, DER = 12;
  const valores = datos.map((d) => Number(d[k]) || 0);
  const { tope, piso, guias } = escala(valores);
  const altoUtil = H - ABAJO - ARRIBA;
  const y = (v) => ARRIBA + ((tope - v) / (tope - piso || 1)) * altoUtil;
  const paso = (W - IZQ - DER) / Math.max(1, datos.length - 1);
  const x = (i) => IZQ + (datos.length === 1 ? (W - IZQ - DER) / 2 : paso * i);
  const puntos = datos.map((d, i) => `${x(i)},${y(Number(d[k]) || 0)}`).join(" ");
  const ultimo = datos.length - 1;
  const cada = Math.max(1, Math.ceil(datos.length / 6));

  return (
    <div className="g-caja">
      <div className="g-cabeza">
        <div>{titulo ? <h3>{titulo}</h3> : null}{subtitulo ? <p>{subtitulo}</p> : null}</div>
        <Leyenda series={[{ k, nombre, color }]} verTabla={verTabla} setVerTabla={setVerTabla} />
      </div>
      {!datos.length ? <p className="g-vacio">Sin datos.</p> : verTabla ? (
        <TablaDatos datos={datos} series={[{ k, nombre, color }]} formato={formato} />
      ) : (
        <div className="g-lienzo" onMouseLeave={() => setHover(null)}>
          <svg viewBox={`0 0 ${W} ${H}`} preserveAspectRatio="none" role="img" aria-label={titulo || nombre}>
            {guias.map((v) => (
              <g key={v}>
                <line x1={IZQ} x2={W - DER} y1={y(v)} y2={y(v)} className={v === 0 ? "g-base" : "g-guia"} />
                <text x={IZQ - 6} y={y(v) + 4} className="g-eje" textAnchor="end">{formatoEje(v)}</text>
              </g>
            ))}
            <polyline points={puntos} className={`g-linea g-${color}-linea`} />
            {hover !== null ? <line x1={x(hover)} x2={x(hover)} y1={ARRIBA} y2={ARRIBA + altoUtil} className="g-cruz" /> : null}
            {datos.map((d, i) => (
              <g key={d.clave}>
                {(i === ultimo || i === hover) ? <circle cx={x(i)} cy={y(Number(d[k]) || 0)} r="4.5" className={`g-punto g-${color}`} /> : null}
                {i % cada === 0 || i === ultimo ? <text x={x(i)} y={H - 7} textAnchor="middle" className="g-eje">{d.etiqueta}</text> : null}
                <rect x={x(i) - paso / 2} y={ARRIBA} width={Math.max(paso, 12)} height={altoUtil} className="g-zona" tabIndex={0}
                      aria-label={`${d.etiquetaLarga || d.etiqueta}: ${formato(d[k])}`}
                      onMouseEnter={() => setHover(i)} onFocus={() => setHover(i)} onBlur={() => setHover(null)} />
              </g>
            ))}
            {hover === null && datos.length ? (
              <text x={x(ultimo) - 6} y={y(Number(datos[ultimo][k]) || 0) - 10} textAnchor="end" className="g-etiqueta">{formato(datos[ultimo][k])}</text>
            ) : null}
          </svg>
          {hover !== null && datos[hover] ? (
            <div className={`g-tooltip${hover > datos.length * 0.6 ? " a-la-izquierda" : ""}`} style={{ left: `${(x(hover) / W) * 100}%` }}>
              <strong>{datos[hover].etiquetaLarga || datos[hover].etiqueta}</strong>
              <span><i className={`g-${color}`} /> {nombre} <b>{formato(datos[hover][k])}</b></span>
            </div>
          ) : null}
        </div>
      )}
    </div>
  );
}

/**
 * Barras horizontales con etiqueta directa (nombre, valor y participación). Una barra por categoría;
 * color por categoría en orden fijo (s1, s2, s3…). Sirve para "ventas por tipo".
 */
export function BarrasHorizontales({ titulo, subtitulo, datos, formato, detalle }) {
  const total = datos.reduce((t, d) => t + Math.max(0, Number(d.valor) || 0), 0);
  const max = Math.max(1, ...datos.map((d) => Math.abs(Number(d.valor) || 0)));
  return (
    <div className="g-caja">
      <div className="g-cabeza"><div>{titulo ? <h3>{titulo}</h3> : null}{subtitulo ? <p>{subtitulo}</p> : null}</div></div>
      {!datos.length ? <p className="g-vacio">Sin datos.</p> : (
        <ul className="g-horiz">
          {datos.map((d, i) => {
            const v = Number(d.valor) || 0;
            const part = total ? (Math.max(0, v) / total) * 100 : 0;
            const color = d.color || `s${(i % 3) + 1}`;            // el color sigue a la categoría si viene dado
            return (
              <li key={d.clave} title={`${d.nombre}: ${formato(v)}`}>
                <div className="g-horiz-fila">
                  <span className="g-horiz-nombre"><i className={`g-${color}`} />{d.nombre}</span>
                  <b>{formato(v)}</b>
                  <small>{part.toLocaleString("es-CO", { minimumFractionDigits: 1, maximumFractionDigits: 1 })} %</small>
                </div>
                <div className="g-horiz-pista"><span className={`g-${color}`} style={{ width: `${Math.max(1.5, (Math.abs(v) / max) * 100)}%` }} /></div>
                {detalle ? <p className="g-horiz-detalle">{detalle(d)}</p> : null}
              </li>
            );
          })}
        </ul>
      )}
    </div>
  );
}
