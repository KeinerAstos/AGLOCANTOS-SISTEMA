import { Outlet } from "react-router-dom";
import Logo from "../components/Logo.jsx";
import Icono from "../components/Icono.jsx";
import ThemeToggle from "../components/ThemeToggle.jsx";

// Pantalla de acceso de Trazo: punto de venta + optimizador de corte en un solo sistema.
// Izquierda: la "mesa de trabajo" (ticket del POS y una lámina al estilo SketchCut). Derecha: el formulario (Outlet).
const MODULOS = [
  { icono: "recibo", t: "Punto de venta", d: "Contado, facturada y crédito" },
  { icono: "caja", t: "Inventario", d: "Lotes, bodegas y traslados" },
  { icono: "tijeras", t: "Optimizador", d: "Láminas, cantos y retales" },
  { icono: "documento", t: "Lector de fotos", d: "Del cuaderno a las piezas" },
];

function Ticket() {
  const lineas = [["Melamina blanca 15 mm", "2", "463.000"], ["Canto PVC roble 22 mm", "34", "98.600"], ["Bisagra cazoleta 35 mm", "12", "84.000"]];
  return (
    <div className="mesa-ticket" aria-hidden="true">
      <div className="mesa-ticket-cabeza"><b>Venta facturada</b><span>Hoy</span></div>
      {lineas.map(([n, c, v]) => (
        <div key={n} className="mesa-linea"><span>{n}</span><i>×{c}</i><b>$ {v}</b></div>
      ))}
      <div className="mesa-total"><span>Total</span><b>$ 645.600</b></div>
      <div className="mesa-cobrar">Cobrar <kbd>F9</kbd></div>
    </div>
  );
}

function Lamina() {
  // mini lámina con el lenguaje del tablero (pastel, medidas azules, sobrante rayado)
  const piezas = [
    [6, 6, 118, 64, "#ffd98a", "750"], [128, 6, 118, 64, "#ffd98a", "750"],
    [6, 74, 80, 70, "#d9f7a6", "550"], [90, 74, 80, 70, "#d9f7a6", "550"],
    [174, 74, 72, 33, "#ffc4c4", "420"], [174, 111, 72, 33, "#ffc4c4", "420"],
  ];
  return (
    <svg className="mesa-lamina" viewBox="0 0 280 150" aria-hidden="true">
      <defs>
        <pattern id="mesa-rayas" width="7" height="7" patternUnits="userSpaceOnUse" patternTransform="rotate(-45)">
          <rect width="7" height="7" fill="#fff" /><line x1="0" y1="0" x2="0" y2="7" stroke="#e0413a" strokeWidth="1" />
        </pattern>
      </defs>
      <rect x="0" y="0" width="280" height="150" rx="3" fill="#8d8d8d" />
      <rect x="250" y="6" width="24" height="138" fill="url(#mesa-rayas)" />
      {piezas.map(([x, y, w, h, c, m], i) => (
        <g key={i}>
          <rect x={x} y={y} width={w} height={h} fill={c} stroke="#262626" strokeWidth=".8" />
          <text x={x + w / 2} y={y + 11} textAnchor="middle" fontSize="9" fill="#1f3fd8">{m}</text>
          <text x={x + w - 3} y={y + h - 4} textAnchor="end" fontSize="8" fill="#111">#{i < 2 ? 1 : i < 4 ? 2 : 3}</text>
        </g>
      ))}
    </svg>
  );
}

function AuthLayout() {
  return (
    <main className="auth-shell auth-v2">
      <div className="auth-tema"><ThemeToggle /></div>

      <section className="auth-showcase">
        <div className="auth-rejilla" aria-hidden="true" />
        <Logo subtitulo="POS · Optimizador de corte" />

        <div className="auth-showcase-copy">
          <span>Aglocantos · STR</span>
          <h1>Vende, corta y controla tu taller <em>en un solo lugar.</em></h1>
          <p>Cobra en segundos, descuenta inventario por lote y convierte la lista del cliente en láminas optimizadas, listas para la sierra.</p>
        </div>

        <div className="auth-mesa" aria-hidden="true">
          <Ticket />
          <div className="mesa-plano">
            <div className="mesa-plano-cabeza"><b>Lámina 1 de 2</b><span>2440 × 1830</span></div>
            <Lamina />
          </div>
          <div className="mesa-chip chip-a"><Icono nombre="check" tam={14} /> Venta registrada</div>
          <div className="mesa-chip chip-b"><b>84 %</b> aprovechamiento</div>
        </div>

        <ul className="auth-modulos">
          {MODULOS.map((m) => (
            <li key={m.t}><span><Icono nombre={m.icono} tam={18} /></span><div><b>{m.t}</b><small>{m.d}</small></div></li>
          ))}
        </ul>
      </section>

      <section className="auth-panel">
        <Outlet />
        <p className="auth-pie">Trazo · Aglocantos STR · {new Date().getFullYear()}</p>
      </section>
    </main>
  );
}

export default AuthLayout;
