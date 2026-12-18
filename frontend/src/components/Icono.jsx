// Íconos de línea monocromos (heredan el color del texto con currentColor).
// Uso: <Icono nombre="caja" />  ·  tamaño con la prop "tam" (px) o con CSS (width/height del svg).
const TRAZOS = {
  // grupos del menú
  carrito: <><path d="M3 4h2l2.4 11h11l2-8H6.2" /><circle cx="9.5" cy="19.5" r="1.3" /><circle cx="17" cy="19.5" r="1.3" /></>,
  capas: <><path d="M12 3l9 5-9 5-9-5z" /><path d="M3 13l9 5 9-5" /></>,
  plano: <><rect x="3" y="3" width="18" height="18" rx="2" /><path d="M9 3v18M9 12h12M15 12v9" /></>,
  etiqueta: <><path d="M3 12V4a1 1 0 0 1 1-1h8l9 9-9 9z" /><circle cx="7.5" cy="7.5" r="1.4" /></>,
  pulso: <path d="M3 12h4l3-8 4 16 3-8h4" />,
  // módulos
  recibo: <><path d="M6 2.5h12v19l-3-2-3 2-3-2-3 2z" /><path d="M9 7.5h6M9 11h6M9 14.5h4" /></>,
  tarjeta: <><rect x="2.5" y="5" width="19" height="14" rx="2" /><path d="M2.5 10h19M6.5 15h4" /></>,
  verificado: <><circle cx="12" cy="12" r="9" /><path d="M8 12.5l2.6 2.6L16 9.6" /></>,
  usuarios: <><circle cx="9" cy="8" r="3.4" /><path d="M2.8 20c0-3.5 2.8-6 6.2-6s6.2 2.5 6.2 6" /><path d="M16 4.7a3.4 3.4 0 0 1 0 6.6M18 14.4c2 .8 3.3 2.8 3.3 5.6" /></>,
  caja: <><path d="M3 7.5L12 3l9 4.5v9L12 21l-9-4.5z" /><path d="M3 7.5l9 4.5 9-4.5M12 12v9" /></>,
  bodega: <><path d="M3 21V9l9-5 9 5v12" /><path d="M7.5 21v-8h9v8M7.5 17h9" /></>,
  camion: <><path d="M2.5 6h11v10h-11z" /><path d="M13.5 9.5h4l3 3.4V16h-7" /><circle cx="6.5" cy="17.5" r="1.8" /><circle cx="17" cy="17.5" r="1.8" /></>,
  tendencia: <><path d="M3 17l6-6 4 4 8-8" /><path d="M15 7h6v6" /></>,
  tijeras: <><circle cx="6" cy="6" r="2.6" /><circle cx="6" cy="18" r="2.6" /><path d="M8.2 7.6L20 18M8.2 16.4L20 6" /></>,
  sofa: <><path d="M4.5 11V8a2 2 0 0 1 2-2h11a2 2 0 0 1 2 2v3" /><path d="M2.5 13a2 2 0 0 1 4 0v2h11v-2a2 2 0 0 1 4 0v5h-19z" /><path d="M5 18v2M19 18v2" /></>,
  externo: <><path d="M14 4h6v6M20 4l-9 9" /><path d="M18 14v5a1 1 0 0 1-1 1H5a1 1 0 0 1-1-1V7a1 1 0 0 1 1-1h5" /></>,
  barras: <><path d="M4 20h16" /><path d="M7 16v-5M12 16V5.5M17 16V9" /></>,
  calendario: <><rect x="3" y="5" width="18" height="16" rx="2" /><path d="M3 10h18M8 3v4M16 3v4" /></>,
  engranaje: <><circle cx="12" cy="12" r="3.2" /><path d="M12 2.8v2.6M12 18.6v2.6M2.8 12h2.6M18.6 12h2.6M5.5 5.5l1.8 1.8M16.7 16.7l1.8 1.8M5.5 18.5l1.8-1.8M16.7 7.3l1.8-1.8" /><circle cx="12" cy="12" r="6.6" /></>,
  empresa: <><path d="M4 21V5.5L12 3v18" /><path d="M12 9l8 2.5V21" /><path d="M7 8h2M7 11.5h2M7 15h2M15 14h2M15 17.5h2M2.5 21h19" /></>,
  impresora: <><path d="M7 9V3.5h10V9" /><rect x="3" y="9" width="18" height="8" rx="2" /><path d="M7 14h10v6.5H7z" /><path d="M17.5 12h.01" /></>,
  // interfaz
  panel: <><rect x="3" y="4" width="18" height="16" rx="2" /><path d="M9 4v16M15.5 10l-2 2 2 2" /></>,
  sol: <><circle cx="12" cy="12" r="4" /><path d="M12 2.5v2M12 19.5v2M4.6 4.6L6 6M18 18l1.4 1.4M2.5 12h2M19.5 12h2M4.6 19.4L6 18M18 6l1.4-1.4" /></>,
  luna: <path d="M20 14.5A8 8 0 0 1 9.5 4a8 8 0 1 0 10.5 10.5z" />,
  buscar: <><circle cx="11" cy="11" r="6.5" /><path d="M20 20l-4.2-4.2" /></>,
  salir: <><path d="M9 20H6a2 2 0 0 1-2-2V6a2 2 0 0 1 2-2h3" /><path d="M16 16l4-4-4-4M20 12H10" /></>,
  chevron: <path d="M9 6l6 6-6 6" />,
  mas: <path d="M12 5v14M5 12h14" />,
  menos: <path d="M5 12h14" />,
  cerrar: <path d="M6 6l12 12M18 6L6 18" />,
  basura: <><path d="M4 7h16M10 11v6M14 11v6" /><path d="M6 7l1 13h10l1-13M9 7V4h6v3" /></>,
  usuario: <><circle cx="12" cy="8" r="4" /><path d="M4 21c0-4.4 3.6-7 8-7s8 2.6 8 7" /></>,
  reloj: <><circle cx="12" cy="12" r="9" /><path d="M12 7v5l3 2" /></>,
  check: <path d="M5 12.5l4.5 4.5L19 7.5" />,
  descarga: <><path d="M12 4v11M7 10l5 5 5-5" /><path d="M5 20h14" /></>,
  documento: <><path d="M14 3H6a1 1 0 0 0-1 1v16a1 1 0 0 0 1 1h12a1 1 0 0 0 1-1V8z" /><path d="M14 3v5h5M9 13h6M9 17h6" /></>,
  rayo: <path d="M13 2L4 14h7l-1 8 9-12h-7z" />,
  ticket: <><path d="M4 5h16v4a3 3 0 0 0 0 6v4H4v-4a3 3 0 0 0 0-6z" /><path d="M9 9h6M9 15h6" /></>,
};

export default function Icono({ nombre, tam, className = "", ...resto }) {
  return (
    <svg className={`icono ${className}`} viewBox="0 0 24 24" width={tam} height={tam} fill="none" stroke="currentColor"
         strokeWidth="1.8" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true" focusable="false" {...resto}>
      {TRAZOS[nombre] || TRAZOS.caja}
    </svg>
  );
}
