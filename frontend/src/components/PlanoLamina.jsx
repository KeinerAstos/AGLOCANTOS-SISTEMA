import { useEffect, useMemo, useState } from "react";

// Plano de una lámina: piezas (las pinta BoardDiagram), cortes numerados, retales, reglas de medida y zoom.
// Atajos (cuando no se escribe en un campo): C cortes · R retales · + / - / 0 zoom · [ ] cambiar de lámina (lo maneja la pantalla).
export function useControlesPlano() {
  const [verCortes, setVerCortes] = useState(false);   // de entrada el plano se ve como SketchCut; C muestra la secuencia
  const [verRetales, setVerRetales] = useState(true);
  const [zoom, setZoom] = useState(1);
  useEffect(() => {
    const alTeclear = (e) => {
      if (["INPUT", "TEXTAREA", "SELECT"].includes(e.target?.tagName) || e.ctrlKey || e.altKey || e.metaKey) return;
      const k = e.key.toLowerCase();
      if (k === "c") setVerCortes((v) => !v);
      else if (k === "r") setVerRetales((v) => !v);
      else if (k === "+" || k === "=") setZoom((z) => Math.min(3, +(z + 0.25).toFixed(2)));
      else if (k === "-") setZoom((z) => Math.max(0.5, +(z - 0.25).toFixed(2)));
      else if (k === "0") setZoom(1);
    };
    window.addEventListener("keydown", alTeclear);
    return () => window.removeEventListener("keydown", alTeclear);
  }, []);
  return { verCortes, setVerCortes, verRetales, setVerRetales, zoom, setZoom };
}

export function CapaCortes({ plan, ancho, alto, verCortes, verRetales }) {
  if (!plan) return null;
  const grosor = Math.max(ancho, alto) / 900;
  return (
    <svg className="plano-capa" viewBox={`0 0 ${ancho} ${alto}`} preserveAspectRatio="none" aria-hidden="true">
      <defs>
        <pattern id="trama-retal" width="40" height="40" patternUnits="userSpaceOnUse" patternTransform="rotate(45)">
          <rect width="40" height="40" fill="rgba(66,214,154,.10)" /><line x1="0" y1="0" x2="0" y2="40" stroke="rgba(66,214,154,.55)" strokeWidth="6" />
        </pattern>
        <pattern id="trama-merma" width="40" height="40" patternUnits="userSpaceOnUse" patternTransform="rotate(-45)">
          <line x1="0" y1="0" x2="0" y2="40" stroke="rgba(239,106,106,.35)" strokeWidth="4" />
        </pattern>
      </defs>
      {/* los sobrantes ya salen rayados en rojo en el tablero (estilo SketchCut); aquí solo se resaltan los aprovechables */}
      {verRetales && (plan.reusable || []).map((r, i) => (
        <rect key={`o${i}`} x={r.x} y={r.y} width={r.w} height={r.h} fill="rgba(20,150,106,.08)" stroke="rgba(20,150,106,.9)" strokeWidth="7" strokeDasharray="30 16" />
      ))}
      {verCortes && (plan.steps || []).map((s) => {
        const r = s.region;
        const [x1, y1, x2, y2] = s.axis === "V" ? [s.position, r.y, s.position, r.y + r.h] : [r.x, s.position, r.x + r.w, s.position];
        const cx = s.axis === "V" ? s.position : r.x + 40 + ((s.n * 97) % Math.max(60, r.w - 120));
        const cy = s.axis === "V" ? r.y + 40 + ((s.n * 83) % Math.max(60, r.h - 120)) : s.position;
        return (
          <g key={s.n}>
            <line x1={x1} y1={y1} x2={x2} y2={y2} stroke="#ff4d6d" strokeWidth="1.6" strokeDasharray="7 5" vectorEffect="non-scaling-stroke" />
            <circle cx={cx} cy={cy} r={grosor * 11} fill="#ff4d6d" /><text x={cx} y={cy + grosor * 4} textAnchor="middle" fontSize={grosor * 12} fontWeight="700" fill="#fff">{s.n}</text>
          </g>
        );
      })}
    </svg>
  );
}

export default function PlanoLamina({ board, project, controles, children }) {
  const ancho = Number(project.lamina_largo_mm) || 2440;
  const alto = Number(project.lamina_ancho_mm) || 1830;
  const plan = board?.cutPlan || null;
  const { verCortes, setVerCortes, verRetales, setVerRetales, zoom, setZoom } = controles;
  const marcas = useMemo(() => {
    const paso = ancho > 1500 ? 500 : 250;
    return Array.from({ length: Math.floor(ancho / paso) + 1 }, (_, i) => i * paso);
  }, [ancho]);
  const marcasY = useMemo(() => {
    const paso = alto > 1500 ? 500 : 250;
    return Array.from({ length: Math.floor(alto / paso) + 1 }, (_, i) => i * paso);
  }, [alto]);

  return (
    <div className="plano-lamina">
      <div className="plano-barra" role="toolbar" aria-label="Controles del plano">
        <button type="button" className={verCortes ? "on" : ""} onClick={() => setVerCortes((v) => !v)} aria-pressed={verCortes}>Cortes <span className="kbd">C</span></button>
        <button type="button" className={verRetales ? "on" : ""} onClick={() => setVerRetales((v) => !v)} aria-pressed={verRetales}>Retales <span className="kbd">R</span></button>
        <span className="plano-zoom">
          <button type="button" onClick={() => setZoom((z) => Math.max(0.5, +(z - 0.25).toFixed(2)))} aria-label="Alejar">−</button>
          <button type="button" onClick={() => setZoom(1)} title="Restablecer (0)">{Math.round(zoom * 100)}%</button>
          <button type="button" onClick={() => setZoom((z) => Math.min(3, +(z + 0.25).toFixed(2)))} aria-label="Acercar">+</button>
        </span>
        {plan ? <span className={`plano-estado ${plan.guillotine ? "ok" : "alerta"}`}>{plan.guillotine ? "✓ Cortable con escuadradora" : "⚠ Requiere cortes especiales"}</span> : null}
      </div>
      <div className="plano-scroll">
        <div className="plano-marco" style={{ width: `${zoom * 100}%` }}>
          <div className="regla regla-x">{marcas.map((m) => <span key={m} style={{ left: `${(m / ancho) * 100}%` }}>{m}</span>)}<b>{Math.round(ancho)} mm</b></div>
          <div className="regla regla-y">{marcasY.map((m) => <span key={m} style={{ top: `${(m / alto) * 100}%` }}>{m}</span>)}<b>{Math.round(alto)} mm</b></div>
          <div className="plano-contenido">{children(<CapaCortes plan={plan} ancho={ancho} alto={alto} verCortes={verCortes} verRetales={verRetales} />)}</div>
        </div>
      </div>
    </div>
  );
}

export function SecuenciaCortes({ board, index }) {
  const plan = board?.cutPlan;
  if (!plan) return null;
  return (
    // Plegada: se usa poco. Una línea con el resumen; al abrirla, la lista con altura limitada.
    <details className="production-card cut-sequence secuencia-plegable">
      <summary><span>SECUENCIA DE CORTES</span><b>{plan.steps.length} cortes · {(plan.totalCutLengthMm / 1000).toFixed(1)} m{plan.reusable?.length ? ` · ${plan.reusable.length} retal${plan.reusable.length > 1 ? "es" : ""}` : ""}</b></summary>
      <ol className="pasos-corte">
        {plan.steps.map((s) => (
          <li key={s.n}><b>{s.n}</b><span>{s.axis === "V" ? "Corte vertical" : "Corte horizontal"} a <strong>{Math.round(s.position)} mm</strong></span><small>{Math.round(s.length)} mm de largo</small></li>
        ))}
      </ol>
      {plan.reusable?.length ? (
        <div className="retales-lista"><strong>Retales aprovechables</strong>
          <ul>{plan.reusable.map((r, i) => <li key={i}>{r.w} × {r.h} mm <small>({r.areaM2} m²)</small></li>)}</ul>
        </div>
      ) : <small>No quedan retales aprovechables en esta lámina.</small>}
      <small>Lámina {index + 1}. Kerf de {plan.kerf} mm ya incluido. Los cortes se numeran del más general al más fino (en el plano: tecla C).</small>
    </details>
  );
}
