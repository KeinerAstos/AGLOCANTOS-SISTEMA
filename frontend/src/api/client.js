import API_URL from "./api.js";

const BODEGA_STORAGE_KEY = "bodega_operativa";

function readOperationalWarehouse() {
  try {
    const raw = localStorage.getItem(BODEGA_STORAGE_KEY);
    if (!raw) return null;

    const parsed = JSON.parse(raw);
    const id = Number(parsed?.id_bodega);

    if (!Number.isInteger(id) || id <= 0) return null;

    return {
      id_bodega: id,
      nombre: parsed?.nombre || `Bodega ${id}`,
      codigo: parsed?.codigo || "",
    };
  } catch {
    return null;
  }
}

function shouldAddWarehouseToQuery(path, method) {
  if (method !== "GET") return false;

  return [
    "/inventario/resumen",
    "/inventario/lotes/",
    "/facturas_cancelar/productos",
    "/facturas_cancelar/lotes/",
    "/facturas_fianza/search_producto",
    "/facturas_fianza/lotes/",
    "/stock/stock",
  ].some((prefix) => path.startsWith(prefix));
}

function shouldAddWarehouseToBody(path, method) {
  if (!["POST", "PUT", "PATCH"].includes(method)) return false;

  return [
    "/inventario/entrada",
    "/inventario/entrada-masiva",
    "/inventario/producto",
    "/ventas",
    "/facturas_cancelar",
    "/facturas_fianza/fianza",
  ].some((prefix) => path === prefix || path.startsWith(`${prefix}?`));
}

function addWarehouseQuery(path, idWarehouse) {
  if (!idWarehouse || /[?&]id_bodega=/.test(path)) return path;

  const separator = path.includes("?") ? "&" : "?";
  return `${path}${separator}id_bodega=${encodeURIComponent(idWarehouse)}`;
}

function addWarehouseBody(options, idWarehouse) {
  if (!idWarehouse || options.body == null || options.body instanceof FormData) {
    return options;
  }

  if (typeof options.body !== "string") return options;

  try {
    const data = JSON.parse(options.body);

    if (
      !data ||
      Array.isArray(data) ||
      typeof data !== "object" ||
      data.id_bodega
    ) {
      return options;
    }

    return {
      ...options,
      body: JSON.stringify({
        ...data,
        id_bodega: idWarehouse,
      }),
    };
  } catch {
    return options;
  }
}

export function getOperationalWarehouse() {
  return readOperationalWarehouse();
}

export function setOperationalWarehouse(warehouse) {
  if (!warehouse?.id_bodega) {
    localStorage.removeItem(BODEGA_STORAGE_KEY);
    return;
  }

  localStorage.setItem(
    BODEGA_STORAGE_KEY,
    JSON.stringify({
      id_bodega: Number(warehouse.id_bodega),
      nombre: warehouse.nombre || `Bodega ${warehouse.id_bodega}`,
      codigo: warehouse.codigo || "",
    })
  );
}

export async function apiFetch(path, options = {}) {
  const token = localStorage.getItem("token");
  const method = String(options.method || "GET").toUpperCase();
  const warehouse = readOperationalWarehouse();

  let resolvedPath = path;
  let resolvedOptions = { ...options };

  if (
    warehouse &&
    shouldAddWarehouseToQuery(resolvedPath, method)
  ) {
    resolvedPath = addWarehouseQuery(
      resolvedPath,
      warehouse.id_bodega
    );
  }

  if (
    warehouse &&
    shouldAddWarehouseToBody(resolvedPath, method)
  ) {
    resolvedOptions = addWarehouseBody(
      resolvedOptions,
      warehouse.id_bodega
    );
  }

  const isFormData = resolvedOptions.body instanceof FormData;

  const headers = {
    ...(resolvedOptions.headers || {}),
  };

  if (!isFormData) {
    headers["Content-Type"] = "application/json";
  }

  if (token) {
    headers.Authorization = `Bearer ${token}`;
  }

  const response = await fetch(`${API_URL}${resolvedPath}`, {
    ...resolvedOptions,
    headers,
  });

  const publicAuthRoute =
    resolvedPath === "/auth/login" ||
    resolvedPath === "/auth/register";

  if (response.status === 401 && !publicAuthRoute) {
    localStorage.removeItem("token");
    localStorage.removeItem("usuario");
    localStorage.removeItem(BODEGA_STORAGE_KEY);
    window.location.href = "/login";
  }

  return response;
}

export async function apiJson(path, options = {}) {
  const response = await apiFetch(path, options);

  let data;

  try {
    data = await response.json();
  } catch {
    data = undefined;
  }

  if (!response.ok) {
    throw new Error(
      data?.message ||
      data?.error ||
      `Error HTTP ${response.status}`
    );
  }

  return data;
}
