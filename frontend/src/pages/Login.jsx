import { Link, useNavigate } from "react-router-dom";
import { useState } from "react";
import { apiFetch } from "../api/client.js";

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

  const [form, setForm] = useState({
    email: "",
    password: "",
  });

  const [mensaje, setMensaje] = useState("");
  const [loading, setLoading] = useState(false);
  const [verPassword, setVerPassword] = useState(false);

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

  return (
    <section className="auth-card app-card">
      <div className="auth-card-glow" />

      <div className="auth-card-head">
        <span className="auth-kicker">Bienvenido</span>
        <h2>Entrar a Trazo</h2>
        <p>Ingresa para administrar ventas, inventario, despieces y reportes.</p>
      </div>

      <form onSubmit={handleSubmit} className="auth-form">
        <div className="auth-field">
          <label className="app-label">
            Correo electrónico
          </label>

          <input
            type="email"
            name="email"
            value={form.email}
            onChange={handleChange}
            placeholder="ejemplo@correo.com"
            className="app-input"
            autoComplete="email"
            autoFocus
          />
        </div>

        <div className="auth-field">
          <label className="app-label">
            Contraseña
          </label>

          <div className="password-field">
            <input
              type={verPassword ? "text" : "password"}
              name="password"
              value={form.password}
              onChange={handleChange}
              placeholder="••••••••"
              className="app-input"
              autoComplete="current-password"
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
        </div>

        <button type="submit" className="app-button auth-submit" disabled={loading}>
          {loading ? "Validando..." : "Entrar"}
        </button>
      </form>

      {mensaje && (
        <p className="auth-message auth-message-error">
          {mensaje}
        </p>
      )}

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
