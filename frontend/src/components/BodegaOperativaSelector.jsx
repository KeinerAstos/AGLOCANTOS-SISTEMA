import { useEffect, useMemo, useState } from "react";
import {
  apiFetch,
  getOperationalWarehouse,
  setOperationalWarehouse,
} from "../api/client.js";

function BodegaOperativaSelector() {
  const [bodegas, setBodegas] = useState([]);
  const [seleccionada, setSeleccionada] = useState(
    getOperationalWarehouse()?.id_bodega || ""
  );
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState("");

  useEffect(() => {
    let active = true;

    const cargar = async () => {
      try {
        setLoading(true);
        setError("");

        const response = await apiFetch("/bodegas?activas=1");
        const data = await response.json().catch(() => null);

        if (!response.ok || data?.success === false) {
          throw new Error(
            data?.message || "No se pudieron cargar las bodegas"
          );
        }

        const items = Array.isArray(data?.items) ? data.items : [];

        if (!active) return;

        setBodegas(items);

        const current = getOperationalWarehouse();
        const exists = items.some(
          (item) =>
            Number(item.id_bodega) === Number(current?.id_bodega)
        );

        if (exists) {
          setSeleccionada(String(current.id_bodega));
          return;
        }

        const principal =
          items.find((item) => item.es_principal) ||
          items[0];

        if (principal) {
          setOperationalWarehouse(principal);
          setSeleccionada(String(principal.id_bodega));
        }
      } catch (requestError) {
        if (!active) return;
        setError(requestError.message || "Bodegas no disponibles");
      } finally {
        if (active) setLoading(false);
      }
    };

    cargar();

    return () => {
      active = false;
    };
  }, []);

  const activeWarehouse = useMemo(
    () =>
      bodegas.find(
        (item) =>
          String(item.id_bodega) === String(seleccionada)
      ) || null,
    [bodegas, seleccionada]
  );

  const cambiar = (event) => {
    const id = event.target.value;
    const warehouse = bodegas.find(
      (item) => String(item.id_bodega) === String(id)
    );

    if (!warehouse) return;

    setOperationalWarehouse(warehouse);
    setSeleccionada(String(warehouse.id_bodega));

    window.setTimeout(() => {
      window.location.reload();
    }, 80);
  };

  return (
    <div className="warehouse-operational">
      <div className="warehouse-operational-copy">
        <span>Bodega operativa</span>
        <strong>
          {loading
            ? "Cargando..."
            : activeWarehouse?.nombre || "Sin configurar"}
        </strong>
      </div>

      <select
        value={seleccionada}
        onChange={cambiar}
        disabled={loading || bodegas.length === 0}
        aria-label="Bodega operativa"
      >
        {bodegas.map((item) => (
          <option key={item.id_bodega} value={item.id_bodega}>
            {item.nombre}
            {item.es_principal ? " · Principal" : ""}
          </option>
        ))}
      </select>

      {error && (
        <span className="warehouse-operational-error" title={error}>
          Configuración pendiente
        </span>
      )}
    </div>
  );
}

export default BodegaOperativaSelector;
