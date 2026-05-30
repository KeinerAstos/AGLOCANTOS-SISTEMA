import { Link, useNavigate } from "react-router-dom";
import { useState } from "react";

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

function Registro() {
  const navigate = useNavigate();

  const [form, setForm] = useState({
    nombre: "",
    email: "",
    password: "",
  });

  const [mensaje, setMensaje] = useState({
    texto: "",
    tipo: "",
  });
  const [verPassword, setVerPassword] = useState(false);

  const handleChange = (e) => {
    setForm({
      ...form,
      [e.target.name]: e.target.value,
    });
  };

  const handleSubmit = (e) => {
    e.preventDefault();

    if (!form.nombre || !form.email || !form.password) {
      setMensaje({
        texto: "Completa todos los campos",
        tipo: "error",
      });
      return;
    }

    setMensaje({
      texto: "Usuario registrado correctamente",
      tipo: "success",
    });

    setTimeout(() => {
      navigate("/");
    }, 900);
  };

  return (
    <section className="auth-card app-card">
      <div className="auth-card-glow" />

      <div className="auth-card-head">
        <span className="auth-kicker">Alta de usuario</span>
        <h2>Crear cuenta</h2>
        <p>Registra un acceso para operar inventario, ventas y reportes.</p>
      </div>

      <form onSubmit={handleSubmit} className="auth-form">
        <div className="auth-field">
          <label className="app-label">
            Nombre completo
          </label>
          <input
            type="text"
            name="nombre"
            value={form.nombre}
            onChange={handleChange}
            placeholder="Tu nombre"
            className="app-input"
            autoComplete="name"
          />
        </div>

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
              autoComplete="new-password"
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

        <button type="submit" className="app-button auth-submit">
          Crear cuenta
        </button>
      </form>

      {mensaje.texto && (
        <p
          className={`auth-message ${
            mensaje.tipo === "success"
              ? "auth-message-success"
              : "auth-message-error"
          }`}
        >
          {mensaje.texto}
        </p>
      )}

      <p className="auth-link-text">
        ¿Ya tienes cuenta?{" "}
        <Link to="/" className="auth-inline-link">
          Iniciar sesión
        </Link>
      </p>
    </section>
  );
}

export default Registro;
