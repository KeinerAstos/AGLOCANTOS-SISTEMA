const fs = require("fs/promises");
const path = require("path");
const { PDFDocument, StandardFonts, rgb } = require("pdf-lib");

const A4_LANDSCAPE = {
  width: 842,
  height: 595,
};

function clamp(value, min, max) {
  return Math.max(min, Math.min(max, value));
}

function safeText(value) {
  return String(value || "").trim();
}

function safeFileName(value) {
  return String(value || "despiece")
    .normalize("NFD")
    .replace(/[\u0300-\u036f]/g, "")
    .replace(/[^\w\-\.]+/g, "_");
}

function resolveStoredPath(filePath) {
  if (!filePath) return null;

  if (path.isAbsolute(filePath)) {
    return filePath;
  }

  return path.resolve(__dirname, "..", filePath);
}

/**
 * Heurística de recorte para páginas de SketchCut.
 * Ajusta estos porcentajes si deseas recortar más o menos.
 */
function getSketchCutBoundingBox(pageWidth, pageHeight, lamina = {}) {
  const isPortrait = pageHeight >= pageWidth;

  const defaults = isPortrait
    ? {
        leftPct: 0.03,
        rightPct: 0.02,
        topPct: 0.03,
        bottomPct: 0.05,
      }
    : {
        leftPct: 0.03,
        rightPct: 0.02,
        topPct: 0.03,
        bottomPct: 0.04,
      };

  const leftPct = clamp(
    Number(lamina.crop_left_pct ?? defaults.leftPct),
    0,
    0.25
  );
  const rightPct = clamp(
    Number(lamina.crop_right_pct ?? defaults.rightPct),
    0,
    0.25
  );
  const topPct = clamp(
    Number(lamina.crop_top_pct ?? defaults.topPct),
    0,
    0.25
  );
  const bottomPct = clamp(
    Number(lamina.crop_bottom_pct ?? defaults.bottomPct),
    0,
    0.25
  );

  const left = pageWidth * leftPct;
  const right = pageWidth * (1 - rightPct);
  const bottom = pageHeight * bottomPct;
  const top = pageHeight * (1 - topPct);

  return {
    left,
    right,
    bottom,
    top,
  };
}

function fitInside(frameWidth, frameHeight, contentWidth, contentHeight) {
  const scale = Math.min(
    frameWidth / contentWidth,
    frameHeight / contentHeight
  );

  return {
    width: contentWidth * scale,
    height: contentHeight * scale,
    scale,
  };
}

function drawCapsule({
  page,
  text,
  centerX,
  y,
  maxWidth,
  font,
  fontSize = 30,
  paddingX = 20,
  paddingY = 10,
  textColor = rgb(0.08, 0.08, 0.08),
  backgroundColor = rgb(1, 1, 1),
  borderColor = rgb(0.86, 0.86, 0.86),
}) {
  const value = safeText(text);
  if (!value) return 0;

  let size = fontSize;
  let textWidth = font.widthOfTextAtSize(value, size);

  while (textWidth > maxWidth - paddingX * 2 && size > 14) {
    size -= 1;
    textWidth = font.widthOfTextAtSize(value, size);
  }

  const width = Math.min(maxWidth, textWidth + paddingX * 2);
  const height = size + paddingY * 2 + 6;
  const x = centerX - width / 2;

  page.drawRectangle({
    x,
    y,
    width,
    height,
    color: backgroundColor,
    borderColor,
    borderWidth: 1,
    opacity: 0.96,
  });

  page.drawText(value, {
    x: centerX - textWidth / 2,
    y: y + (height - size) / 2 + 1,
    size,
    font,
    color: textColor,
  });

  return height;
}

/**
 * Si quieres variar la posición del rótulo:
 * - top
 * - center
 * - bottom
 */
function getLabelPositions(drawBox, hasSubtitle, labelPlacement = "center") {
  const maxWidth = drawBox.width * 0.68;
  const centerX = drawBox.x + drawBox.width / 2;

  if (labelPlacement === "top") {
    return {
      titleY: drawBox.y + drawBox.height - 95,
      subtitleY: hasSubtitle
        ? drawBox.y + drawBox.height - 150
        : null,
      centerX,
      maxWidth,
    };
  }

  if (labelPlacement === "bottom") {
    return {
      titleY: drawBox.y + 75,
      subtitleY: hasSubtitle ? drawBox.y + 20 : null,
      centerX,
      maxWidth,
    };
  }

  // center por defecto
  return {
    titleY: drawBox.y + drawBox.height * 0.48,
    subtitleY: hasSubtitle
      ? drawBox.y + drawBox.height * 0.34
      : null,
    centerX,
    maxWidth,
  };
}

async function buildProductionPdf({
  originalPdfPath,
  laminas,
  factura,
  cliente,
  material,
  espesor,
}) {
  const originalBytes = await fs.readFile(originalPdfPath);

  const sourceDoc = await PDFDocument.load(originalBytes);
  const outputDoc = await PDFDocument.create();

  const fontRegular = await outputDoc.embedFont(StandardFonts.Helvetica);
  const fontBold = await outputDoc.embedFont(StandardFonts.HelveticaBold);

  const orderedLaminas = [...laminas].sort(
    (a, b) => Number(a.numero_lamina || 0) - Number(b.numero_lamina || 0)
  );

  const totalLaminas = orderedLaminas.length;

  for (let index = 0; index < orderedLaminas.length; index++) {
    const lamina = orderedLaminas[index];
    const pdfPageNumber = Number(lamina.pagina_pdf);

    if (!pdfPageNumber || pdfPageNumber < 1) {
      continue;
    }

    const sourcePage = sourceDoc.getPage(pdfPageNumber - 1);
    if (!sourcePage) {
      continue;
    }

    const { width: sourceWidth, height: sourceHeight } =
      sourcePage.getSize();

    const bbox = getSketchCutBoundingBox(
      sourceWidth,
      sourceHeight,
      lamina
    );

    const embeddedPage = await outputDoc.embedPage(sourcePage, bbox);

    const page = outputDoc.addPage([
      A4_LANDSCAPE.width,
      A4_LANDSCAPE.height,
    ]);

    // fondo
    page.drawRectangle({
      x: 0,
      y: 0,
      width: A4_LANDSCAPE.width,
      height: A4_LANDSCAPE.height,
      color: rgb(1, 1, 1),
    });

    const outerMargin = 18;
    const footerSpace = 24;

    const frame = {
      x: outerMargin,
      y: outerMargin + footerSpace,
      width: A4_LANDSCAPE.width - outerMargin * 2,
      height: A4_LANDSCAPE.height - outerMargin * 2 - footerSpace,
    };

    const fitted = fitInside(
      frame.width,
      frame.height,
      embeddedPage.width,
      embeddedPage.height
    );

    const drawBox = {
      x: frame.x + (frame.width - fitted.width) / 2,
      y: frame.y + (frame.height - fitted.height) / 2,
      width: fitted.width,
      height: fitted.height,
    };

    // Dibuja la página recortada
    page.drawPage(embeddedPage, {
      x: drawBox.x,
      y: drawBox.y,
      width: drawBox.width,
      height: drawBox.height,
    });

    // Datos visibles
    const titulo =
      safeText(lamina.titulo_visible) ||
      safeText(lamina.texto_operario) ||
      safeText(lamina.descripcion) ||
      safeText(cliente) ||
      `Lámina ${index + 1}`;

    const subtitulo =
      safeText(lamina.subtitulo_visible) ||
      safeText(lamina.subtitulo) ||
      safeText(lamina.observaciones_corte) ||
      "";

    const labelPlacement =
      safeText(lamina.posicion_etiqueta) || "center";

    const positions = getLabelPositions(
      drawBox,
      !!subtitulo,
      labelPlacement
    );

    drawCapsule({
      page,
      text: titulo,
      centerX: positions.centerX,
      y: positions.titleY,
      maxWidth: positions.maxWidth,
      font: fontBold,
      fontSize: 32,
    });

    if (subtitulo && positions.subtitleY !== null) {
      drawCapsule({
        page,
        text: subtitulo,
        centerX: positions.centerX,
        y: positions.subtitleY,
        maxWidth: positions.maxWidth * 0.72,
        font: fontRegular,
        fontSize: 24,
      });
    }

    // Pie informativo
    const footerText = [
      `Factura: ${factura || "-"}`,
      `Lámina ${index + 1} de ${totalLaminas}`,
      material ? `Material: ${material}` : null,
      espesor ? `Espesor: ${espesor}` : null,
    ]
      .filter(Boolean)
      .join("   •   ");

    page.drawText(footerText, {
      x: 18,
      y: 10,
      size: 10,
      font: fontBold,
      color: rgb(0.25, 0.25, 0.25),
    });
  }

  const bytes = await outputDoc.save();

  return Buffer.from(bytes);
}

module.exports = {
  buildProductionPdf,
  resolveStoredPath,
  safeFileName,
};
