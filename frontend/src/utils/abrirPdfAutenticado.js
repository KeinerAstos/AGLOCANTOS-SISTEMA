import { apiFetch } from "../api/client.js";

const objectUrls = new Set();
let cleanupRegistered = false;

function registerCleanup() {
  if (cleanupRegistered || typeof window === "undefined") return;
  cleanupRegistered = true;

  window.addEventListener("beforeunload", () => {
    for (const url of objectUrls) {
      URL.revokeObjectURL(url);
    }
    objectUrls.clear();
  });
}

function writeLoadingPage(targetWindow, title) {
  if (!targetWindow || targetWindow.closed) return;

  try {
    targetWindow.document.open();
    targetWindow.document.write(`
      <!doctype html>
      <html lang="es">
        <head>
          <meta charset="utf-8" />
          <title>${title}</title>
          <style>
            body {
              margin: 0;
              min-height: 100vh;
              display: grid;
              place-items: center;
              font-family: Arial, sans-serif;
              background: #f5f7fb;
              color: #182033;
            }
            main {
              width: min(420px, calc(100vw - 48px));
              padding: 32px;
              border-radius: 16px;
              background: white;
              box-shadow: 0 18px 48px rgba(15, 23, 42, .14);
              text-align: center;
            }
            .spinner {
              width: 36px;
              height: 36px;
              margin: 0 auto 18px;
              border: 4px solid #dbe2ef;
              border-top-color: #1f4b99;
              border-radius: 50%;
              animation: spin .8s linear infinite;
            }
            @keyframes spin { to { transform: rotate(360deg); } }
            h1 { margin: 0 0 8px; font-size: 20px; }
            p { margin: 0; color: #667085; font-size: 14px; }
          </style>
        </head>
        <body>
          <main>
            <div class="spinner"></div>
            <h1>${title}</h1>
            <p>STR está generando el PDF. No cierres esta pestaña.</p>
          </main>
        </body>
      </html>
    `);
    targetWindow.document.close();
  } catch {
    // Algunos navegadores no permiten escribir en la pestaña temporal.
  }
}

async function readResponseError(response) {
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
 * Abre un PDF protegido por token sin exponer el token en la URL.
 * La pestaña se crea antes de cualquier await para evitar el bloqueo de popups.
 * Si el navegador bloquea la pestaña, el PDF se abre en la pestaña actual.
 */
export async function abrirPdfAutenticado({
  ruta,
  resolverRuta,
  titulo = "Preparando documento",
  nombreVentana = `str_pdf_${Date.now()}`,
}) {
  registerCleanup();

  const targetWindow = window.open("about:blank", nombreVentana);
  writeLoadingPage(targetWindow, titulo);

  try {
    const resolvedPath =
      typeof resolverRuta === "function" ? await resolverRuta() : ruta;

    if (!resolvedPath) {
      throw new Error("No se pudo determinar el documento que se debe imprimir.");
    }

    const response = await apiFetch(resolvedPath, {
      method: "GET",
      headers: {
        Accept: "application/pdf",
      },
    });

    if (!response.ok) {
      throw new Error(await readResponseError(response));
    }

    const sourceBlob = await response.blob();
    const pdfBlob = sourceBlob.type.includes("application/pdf")
      ? sourceBlob
      : new Blob([sourceBlob], { type: "application/pdf" });

    const objectUrl = URL.createObjectURL(pdfBlob);
    objectUrls.add(objectUrl);

    if (targetWindow && !targetWindow.closed) {
      targetWindow.location.replace(objectUrl);
      targetWindow.focus();
      return { objectUrl, openedIn: "new-tab" };
    }

    // Respaldo garantizado cuando el navegador bloquea ventanas emergentes.
    window.location.assign(objectUrl);
    return { objectUrl, openedIn: "same-tab" };
  } catch (error) {
    if (targetWindow && !targetWindow.closed) {
      targetWindow.close();
    }
    throw error;
  }
}
