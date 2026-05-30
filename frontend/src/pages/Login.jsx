import { Link, useNavigate } from "react-router-dom";
import { useState } from "react";
import { apiFetch } from "../api/client.js";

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
          Iniciar sesión
        </span>
        <div className="h-px flex-1 bg-[var(--border)]" />
      </div>

      <form onSubmit={handleSubmit} className="space-y-[18px]">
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
            autoComplete="email"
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
              autoComplete="current-password"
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

        <button type="submit" className="app-button mt-2" disabled={loading}>
          {loading ? "Validando..." : "Entrar"}
        </button>
      </form>

      {mensaje && (
        <p className="mt-4 rounded-[10px] border border-[rgba(224,82,82,0.25)] bg-[var(--red-bg)] px-4 py-3 font-mono-app text-[13px] text-[var(--red)]">
          {mensaje}
        </p>
      )}

      <p className="text-center text-sm text-[var(--text-muted)] mt-6">
        ¿No tienes cuenta?{" "}
        <Link
          to="/registro"
          className="font-semibold text-[var(--accent)] hover:underline"
        >
          Crear cuenta
        </Link>
      </p>
    </section>
  );
}

export default Login;
