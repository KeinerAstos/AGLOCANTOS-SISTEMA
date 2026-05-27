import { Link, useNavigate } from "react-router-dom";
import { useState } from "react";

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
    <section className="app-card relative w-full max-w-[440px] rounded-2xl px-10 py-12 overflow-hidden">
      <div className="absolute top-0 left-10 right-10 h-[2px] bg-gradient-to-r from-transparent via-[var(--accent)] to-transparent" />

      <div className="text-center mb-8">
        <h1 className="font-brand text-[58px] tracking-[6px] leading-none bg-gradient-to-br from-[var(--accent)] via-[#ffd060] to-[var(--accent-dim)] bg-clip-text text-transparent drop-shadow-[0_0_20px_rgba(240,165,0,0.35)]">
          sTr
        </h1>

        <p className="font-mono-app text-[11px] tracking-[3px] uppercase text-[var(--text-muted)] mt-1">
          Sistema de Gestión de Inventario
        </p>
      </div>

      <div className="flex items-center gap-3 mb-6">
        <div className="h-px flex-1 bg-[var(--border)]" />
        <span className="font-mono-app text-[11px] tracking-[3px] uppercase text-[var(--accent)]">
          Nueva cuenta
        </span>
        <div className="h-px flex-1 bg-[var(--border)]" />
      </div>

      <form onSubmit={handleSubmit} className="space-y-[18px]">
        <div>
          <label className="app-label block mb-2">
            Nombre completo
          </label>
          <input
            type="text"
            name="nombre"
            value={form.nombre}
            onChange={handleChange}
            placeholder="Tu nombre"
            className="app-input"
          />
        </div>

        <div>
          <label className="app-label block mb-2">
            Correo electrónico
          </label>
          <input
            type="email"
            name="email"
            value={form.email}
            onChange={handleChange}
            placeholder="ejemplo@correo.com"
            className="app-input"
          />
        </div>

        <div>
          <label className="app-label block mb-2">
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
              {verPassword ? "🙈" : "👁️"}
            </button>
          </div>
        </div>

        <button type="submit" className="app-button mt-2">
          Crear cuenta
        </button>
      </form>

      {mensaje.texto && (
        <p
          className={`mt-4 rounded-[10px] px-4 py-3 font-mono-app text-[13px] border ${
            mensaje.tipo === "success"
              ? "bg-[var(--green-bg)] text-[var(--green)] border-[rgba(62,207,142,0.25)]"
              : "bg-[var(--red-bg)] text-[var(--red)] border-[rgba(224,82,82,0.25)]"
          }`}
        >
          {mensaje.texto}
        </p>
      )}

      <p className="text-center text-sm text-[var(--text-muted)] mt-6">
        ¿Ya tienes cuenta?{" "}
        <Link
          to="/"
          className="font-semibold text-[var(--accent)] hover:underline"
        >
          Iniciar sesión
        </Link>
      </p>
    </section>
  );
}

export default Registro;
