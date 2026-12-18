import { Link, useNavigate } from "react-router-dom";
import { useState } from "react";
import { apiFetch } from "../api/client.js";
import Icono from "../components/Icono.jsx";

const CLAVE_CORREO = "trazo_correo_recordado";
// en pantallas táctiles no se abre el teclado solo al entrar (taparía media pantalla)
const esTactil = typeof window !== "undefined" && window.matchMedia?.("(hover: none) and (pointer: coarse)").matches;

const MailIcon = () => (
  <svg className="auth-campo-icono" viewBox="0 0 24 24" aria-hidden="true"><rect x="3" y="5" width="18" height="14" rx="2" /><path d="M3.5 6.5l8.5 6 8.5-6" /></svg>
);
const LockIcon = () => (
  <svg className="auth-campo-icono" viewBox="0 0 24 24" aria-hidden="true"><rect x="4.5" y="10.5" width="15" height="10" rx="2" /><path d="M8 10.5V7.5a4 4 0 0 1 8 0v3" /></svg>
);

function EyeIcon({ hidden }) {
  return hidden ? (
    <svg viewBox="0 0 24 24" aria-hidden="true">
      <path d="M3 3l18 18" />
      <path d="M10.6 10.6a2 2 0 0 0 2.8 2.8" />
      <path d="M9.9 4.2A10.7 10.7 0 0 1 12 4c5.2 0 8.7 4.5 9.8 6.3a3.2 3.2 0 0 1 0 3.4 18 18 0 0 1-2.2 2.8" />
      <path d="M6.7 6.7a17.4 17.4 0 0 0-4.5 3.6 3.2 3.2 0 0 0 0 3.4C3.3 15.5 6.8 20 12 20a10.7 10.7 0 0 0 4.4-.9" />
    </svg>
  ) : (
    <svg viewBox="0 0 24 24" aria-hidden="true">
      <path d="M2.2 10.3a3.2 3.2 0 0 0 0 3.4C3.3 15.5 6.8 20 12 20s8.7-4.5 9.8-6.3a3.2 3.2 0 0 0 0-3.4C20.7 8.5 17.2 4 12 4s-8.7 4.5-9.8 6.3Z" />
      <circle cx="12" cy="12" r="3" />
    </svg>
  );
}

function Login() {
  const navigate = useNavigate();

  // "Recordar mi correo": solo el correo (nunca la contraseña) queda en este navegador
  const correoGuardado = (() => { try { return localStorage.getItem(CLAVE_CORREO) || ""; } catch { return ""; } })();
  const [recordar, setRecordar] = useState(Boolean(correoGuardado));
  const [form, setForm] = useState({
    email: correoGuardado,
    password: "",
  });

  const [mensaje, setMensaje] = useState("");
  const [loading, setLoading] = useState(false);
  const [verPassword, setVerPassword] = useState(false);
  const [mayus, setMayus] = useState(false);

  const handleChange = (e) => {
    setForm({
      ...form,
      [e.target.name]: e.target.value,
    });

    setMensaje("");
  };

  const handleSubmit = async (e) => {
    e.preventDefault();

    if (!form.email || !form.password) {
      setMensaje("Ingresa correo y contraseña");
      return;
    }

    try {
      setLoading(true);
      setMensaje("");

      const response = await apiFetch(`/auth/login`, {
        method: "POST",
        body: JSON.stringify({
          email: form.email.trim(),
          password: form.password,
        }),
      });

      const data = await response.json();

      if (!response.ok || !data.ok) {
        setMensaje(data.message || "No se pudo iniciar sesión");
        return;
      }

      try {
        if (recordar) localStorage.setItem(CLAVE_CORREO, form.email.trim());
        else localStorage.removeItem(CLAVE_CORREO);
      } catch { /* sin almacenamiento: no pasa nada */ }
      localStorage.setItem("token", data.token);
      localStorage.setItem("usuario", JSON.stringify(data.usuario));

      navigate("/app", { replace: true });
    } catch (error) {
      console.error("Error en login:", error);
      setMensaje("No se pudo conectar con el servidor");
    } finally {
      setLoading(false);
    }
  };

  const fecha = new Date().toLocaleDateString("es-CO", { weekday: "long", day: "numeric", month: "long" });
  const hoy = fecha.charAt(0).toUpperCase() + fecha.slice(1);   // "Viernes, 18 de diciembre"

  return (
    <section className="auth-card app-card">
      <div className="auth-card-glow" />

      <div className="auth-card-head">
        <div className="auth-card-top">
          <span className="auth-kicker">Bienvenido</span>
          <span className="auth-hoy" title="Fecha de hoy"><Icono nombre="calendario" tam={14} /> {hoy}</span>
        </div>
        <h2>Inicia sesión</h2>
        <p>Entra para vender, revisar inventario y preparar los cortes del día.</p>
      </div>

      <form onSubmit={handleSubmit} className="auth-form" noValidate>
        <div className="auth-field">
          <label className="app-label" htmlFor="login-email">
            Correo electrónico
          </label>

          <div className="auth-input-icono">
            <MailIcon />
            <input
              id="login-email"
              type="email"
              name="email"
              value={form.email}
              onChange={handleChange}
              placeholder="ejemplo@correo.com"
              className="app-input"
              autoComplete="username email"
              inputMode="email"
              autoCapitalize="none"
              autoCorrect="off"
              spellCheck={false}
              enterKeyHint="next"
              onKeyDown={(e) => { if (e.key === "Enter" && !form.password) { e.preventDefault(); document.getElementById("login-password")?.focus(); } }}
              autoFocus={!esTactil && !correoGuardado}
            />
          </div>
        </div>

        <div className="auth-field">
          <label className="app-label" htmlFor="login-password">
            Contraseña
          </label>

          <div className="password-field auth-input-icono">
            <LockIcon />
            <input
              id="login-password"
              type={verPassword ? "text" : "password"}
              name="password"
              value={form.password}
              onChange={handleChange}
              onKeyUp={(e) => setMayus(e.getModifierState?.("CapsLock") || false)}
              onBlur={() => setMayus(false)}
              placeholder="••••••••"
              className="app-input"
              autoComplete="current-password"
              autoCapitalize="none"
              autoCorrect="off"
              spellCheck={false}
              enterKeyHint="go"
              autoFocus={!esTactil && Boolean(correoGuardado)}
            />

            <button
              type="button"
              onClick={() => setVerPassword((prev) => !prev)}
              aria-label={verPassword ? "Ocultar contraseña" : "Mostrar contraseña"}
              title={verPassword ? "Ocultar contraseña" : "Mostrar contraseña"}
            >
              <EyeIcon hidden={verPassword} />
            </button>
          </div>
          {mayus ? <small className="auth-mayus" role="status">Bloq Mayús está activado</small> : null}
        </div>

        <label className="auth-recordar">
          <input type="checkbox" checked={recordar} onChange={(e) => setRecordar(e.target.checked)} />
          <span>Recordar mi correo en este equipo</span>
        </label>

        {mensaje && (
          <p className="auth-message auth-message-error" role="alert">
            {mensaje}
          </p>
        )}

        <button type="submit" className="app-button auth-submit" disabled={loading}>
          <span>{loading ? "Validando…" : "Entrar"}</span>
          {!loading ? <svg viewBox="0 0 24 24" aria-hidden="true"><path d="M5 12h13M13 6l6 6-6 6" /></svg> : <i className="auth-spinner" />}
        </button>
        <p className="auth-atajo">Presiona <kbd>Enter</kbd> para entrar</p>
      </form>

      <p className="auth-link-text">
        ¿No tienes cuenta?{" "}
        <Link to="/registro" className="auth-inline-link">
          Crear cuenta
        </Link>
      </p>
    </section>
  );
}

export default Login;
