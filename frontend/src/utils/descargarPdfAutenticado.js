import { apiFetch } from "../api/client.js";

function limpiarNombreArchivo(value, fallback = "documento.pdf") {
  const name = String(value || fallback)
    // quitar caracteres no válidos en nombres de archivo, incluidos los de control (0x00–0x1F): es intencional
    // eslint-disable-next-line no-control-regex
    .replace(/[<>:"/\\|?*\u0000-\u001F]/g, "_")
    .trim();

  return name.toLowerCase().endsWith(".pdf") ? name : `${name}.pdf`;
}

function nombreDesdeContentDisposition(headerValue) {
  const value = String(headerValue || "");

  const utf8Match = value.match(/filename\*=UTF-8''([^;]+)/i);
  if (utf8Match?.[1]) {
    try {
      return decodeURIComponent(utf8Match[1].replace(/["']/g, ""));
    } catch {
      return utf8Match[1].replace(/["']/g, "");
    }
  }

  const normalMatch = value.match(/filename="?([^";]+)"?/i);
  return normalMatch?.[1] || "";
}

async function leerError(response) {
  const contentType = response.headers.get("content-type") || "";

  try {
    if (contentType.includes("application/json")) {
      const data = await response.json();
      return data?.message || data?.error || `Error HTTP ${response.status}`;
    }

    const text = await response.text();
    return text || `Error HTTP ${response.status}`;
  } catch {
    return `Error HTTP ${response.status}`;
  }
}

/**
 * Descarga un PDF protegido usando el token de la sesión.
 * No abre ventanas emergentes: genera un enlace temporal y fuerza la descarga.
 */
export async function descargarPdfAutenticado({
  ruta,
  resolverRuta,
  nombreArchivo = "documento.pdf",
}) {
  const resolvedPath =
    typeof resolverRuta === "function" ? await resolverRuta() : ruta;

  if (!resolvedPath) {
    throw new Error("No se pudo determinar el documento que se debe descargar.");
  }

  const response = await apiFetch(resolvedPath, {
    method: "GET",
    headers: {
      Accept: "application/pdf",
    },
  });

  if (!response.ok) {
    throw new Error(await leerError(response));
  }

  const sourceBlob = await response.blob();
  const pdfBlob = sourceBlob.type.includes("application/pdf")
    ? sourceBlob
    : new Blob([sourceBlob], { type: "application/pdf" });

  const headerName = nombreDesdeContentDisposition(
    response.headers.get("content-disposition")
  );

  const finalName = limpiarNombreArchivo(headerName || nombreArchivo);
  const objectUrl = URL.createObjectURL(pdfBlob);
  const link = document.createElement("a");

  link.href = objectUrl;
  link.download = finalName;
  link.style.display = "none";

  document.body.appendChild(link);
  link.click();
  link.remove();

  window.setTimeout(() => {
    URL.revokeObjectURL(objectUrl);
  }, 15000);

  return {
    nombreArchivo: finalName,
    bytes: pdfBlob.size,
  };
}
