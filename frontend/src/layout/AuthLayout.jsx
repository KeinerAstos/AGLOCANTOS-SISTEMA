import { Outlet } from "react-router-dom";
import Logo from "../components/Logo.jsx";
import ThemeToggle from "../components/ThemeToggle.jsx";

// Ilustración: una lámina con cortes de guillotina y una pieza marcada, en el estilo del logo.
function PlanoIlustracion() {
  return (
    <svg className="auth-plano" viewBox="0 0 320 210" role="img" aria-label="Plano de corte">
      <rect x="4" y="4" width="312" height="202" rx="14" className="plano-fondo" />
      <g className="plano-piezas">
        <rect x="16" y="16" width="130" height="100" rx="5" />
        <rect x="152" y="16" width="76" height="100" rx="5" className="alt" />
        <rect x="234" y="16" width="70" height="46" rx="5" />
        <rect x="234" y="68" width="70" height="48" rx="5" className="alt2" />
        <rect x="16" y="122" width="96" height="72" rx="5" className="alt" />
        <rect x="118" y="122" width="110" height="34" rx="5" />
        <rect x="118" y="160" width="110" height="34" rx="5" className="alt2" />
      </g>
      <g className="plano-cortes">
        <line x1="149" y1="10" x2="149" y2="116" /><line x1="231" y1="10" x2="231" y2="116" />
        <line x1="10" y1="119" x2="310" y2="119" /><line x1="115" y1="119" x2="115" y2="200" />
        <line x1="231" y1="65" x2="310" y2="65" />
      </g>
      <path className="plano-lapiz" d="M236 176c10-14 22-6 34-18s20-18 36-14" />
    </svg>
  );
}

function AuthLayout() {
  return (
    <main className="auth-shell">
      <div className="auth-tema"><ThemeToggle /></div>

      <section className="auth-showcase">
        <Logo subtitulo="Del cuaderno al corte" />

        <div className="auth-showcase-copy">
          <span>Aglocantos · STR</span>
          <h1>De la lista escrita a mano al plano de corte.</h1>
          <p>
            Trazo lee tus fotos, arma el despiece y optimiza las láminas
            para que cada corte salga a la primera.
          </p>
        </div>

        <ul className="auth-puntos">
          <li><b>1</b><span>Sube la foto de la lista y revisa lo que leyó</span></li>
          <li><b>2</b><span>Optimiza láminas, retales y orden de cortes</span></li>
          <li><b>3</b><span>Trabaja todo con el teclado: <kbd>Ctrl</kbd>+<kbd>K</kbd></span></li>
        </ul>

        <PlanoIlustracion />
      </section>

      <section className="auth-panel">
        <Outlet />
      </section>
    </main>
  );
}

export default AuthLayout;
