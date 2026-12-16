const fs = require('fs');
const { PDFDocument, StandardFonts, rgb, degrees } = require('pdf-lib');

const PAGE = {
  width: 841.89,
  height: 595.28,
};

const LAYOUT = {
  outerMargin: 14,
  headerHeight: 44,
  footerHeight: 16,
  boardFramePadding: 4,
};

function cleanText(value) {
  return String(value || '').trim();
}

function truncateText(value, maxLength) {
  const text = cleanText(value);

  if (text.length <= maxLength) {
    return text;
  }

  return `${text.slice(0, Math.max(0, maxLength - 1))}...`;
}

function fitFontSize(font, text, maxWidth, startSize, minSize = 8) {
  let size = startSize;

  while (
    size > minSize &&
    font.widthOfTextAtSize(text, size) > maxWidth
  ) {
    size -= 1;
  }

  return size;
}

function clamp(value, min, max) {
  return Math.max(min, Math.min(max, value));
}

function formatBoardSize(despiece, board) {
  const largo =
    Number(board?.tablero_largo || 0) ||
    Number(despiece?.tablero_largo || 0) ||
    Number(despiece?.tablero_ancho || 0);

  const ancho =
    Number(board?.tablero_ancho || 0) ||
    Number(despiece?.tablero_ancho || 0) ||
    Number(despiece?.tablero_largo || 0);

  if (!largo && !ancho) {
    return '';
  }

  if (largo && ancho) {
    return `${largo} × ${ancho} mm`;
  }

  return `${largo || ancho} mm`;
}

function buildCropBox(pageWidth, pageHeight, margins) {
  const left = clamp(pageWidth * margins.leftPct, 0, pageWidth - 10);
  const right = clamp(
    pageWidth * margins.rightPct,
    left + 10,
    pageWidth
  );
  const bottom = clamp(pageHeight * margins.bottomPct, 0, pageHeight - 10);
  const top = clamp(
    pageHeight * margins.topPct,
    bottom + 10,
    pageHeight
  );

  return { left, right, bottom, top };
}

function getBoardCrop(pageWidth, pageHeight) {
  const portraitTemplate =
    pageHeight >= pageWidth * 1.15;

  if (portraitTemplate) {
    return buildCropBox(pageWidth, pageHeight, {
      leftPct: 0.15,
      rightPct: 0.91,
      bottomPct: 0.035,
      topPct: 0.75,
    });
  }

  return buildCropBox(pageWidth, pageHeight, {
    leftPct: 0.04,
    rightPct: 0.96,
    bottomPct: 0.06,
    topPct: 0.90,
  });
}

function fitInside(maxWidth, maxHeight, contentWidth, contentHeight) {
  const scale = Math.min(
    maxWidth / contentWidth,
    maxHeight / contentHeight
  );

  return {
    width: contentWidth * scale,
    height: contentHeight * scale,
    scale,
  };
}

function drawHeader({
  page,
  title,
  subtitle,
  invoiceText,
  boardText,
  titleFont,
  regularFont,
}) {
  const headerY = PAGE.height - LAYOUT.outerMargin - LAYOUT.headerHeight;
  const headerX = LAYOUT.outerMargin;
  const headerW = PAGE.width - LAYOUT.outerMargin * 2;

  page.drawRectangle({
    x: headerX,
    y: headerY,
    width: headerW,
    height: LAYOUT.headerHeight,
    color: rgb(0.98, 0.98, 0.985),
    borderColor: rgb(0.84, 0.84, 0.87),
    borderWidth: 1,
  });

  const safeTitle = truncateText(title || 'Orden de corte', 90);
  const safeSubtitle = truncateText(subtitle || '', 90);
  const metaRight = [boardText, invoiceText]
    .filter(Boolean)
    .join('  •  ');

  const titleSize = fitFontSize(
    titleFont,
    safeTitle,
    headerW * 0.56,
    safeSubtitle ? 18 : 20,
    11
  );

  page.drawText(safeTitle, {
    x: headerX + 12,
    y: headerY + (safeSubtitle ? 20 : 14),
    size: titleSize,
    font: titleFont,
    color: rgb(0.08, 0.08, 0.08),
  });

  if (safeSubtitle) {
    const subSize = fitFontSize(
      regularFont,
      safeSubtitle,
      headerW * 0.60,
      11,
      8
    );

    page.drawText(safeSubtitle, {
      x: headerX + 12,
      y: headerY + 8,
      size: subSize,
      font: regularFont,
      color: rgb(0.35, 0.35, 0.35),
    });
  }

  if (metaRight) {
    const metaSize = fitFontSize(
      regularFont,
      metaRight,
      headerW * 0.38,
      9,
      7
    );

    const metaWidth = regularFont.widthOfTextAtSize(
      metaRight,
      metaSize
    );

    page.drawText(metaRight, {
      x: headerX + headerW - 12 - metaWidth,
      y: headerY + 14,
      size: metaSize,
      font: regularFont,
      color: rgb(0.28, 0.28, 0.30),
    });
  }
}

function drawFooter({ page, footerText, font }) {
  const text = cleanText(footerText);

  if (!text) {
    return;
  }

  page.drawText(text, {
    x: LAYOUT.outerMargin,
    y: 5,
    size: 7.5,
    font,
    color: rgb(0.35, 0.35, 0.35),
    maxWidth: PAGE.width - LAYOUT.outerMargin * 2,
  });
}

async function buildCroppedProductionPdf({
  originalPath,
  boards,
  invoice,
  despiece,
}) {
  if (!fs.existsSync(originalPath)) {
    const error = new Error(
      'El PDF original del despiece no esta disponible.'
    );
    error.statusCode = 404;
    throw error;
  }

  const sourceBytes = await fs.promises.readFile(originalPath);
  const sourcePdf = await PDFDocument.load(sourceBytes, {
    ignoreEncryption: true,
  });

  const outputPdf = await PDFDocument.create();
  const regularFont = await outputPdf.embedFont(StandardFonts.Helvetica);
  const boldFont = await outputPdf.embedFont(StandardFonts.HelveticaBold);

  const orderedBoards = [...boards].sort(
    (a, b) =>
      Number(a.numero_lamina || 0) -
      Number(b.numero_lamina || 0)
  );

  for (let index = 0; index < orderedBoards.length; index += 1) {
    const board = orderedBoards[index];
    const sourceIndex = Number(board.pagina_pdf || 0) - 1;

    if (
      Number.isNaN(sourceIndex) ||
      sourceIndex < 0 ||
      sourceIndex >= sourcePdf.getPageCount()
    ) {
      continue;
    }

    const sourcePage = sourcePdf.getPage(sourceIndex);
    const sourceSize = sourcePage.getSize();
    const crop = getBoardCrop(sourceSize.width, sourceSize.height);

    const embeddedPage = await outputPdf.embedPage(
      sourcePage,
      crop
    );

    const cropWidth = crop.right - crop.left;
    const cropHeight = crop.top - crop.bottom;

    const naturalWidth = cropHeight;
    const naturalHeight = cropWidth;

    const outputPage = outputPdf.addPage([
      PAGE.width,
      PAGE.height,
    ]);

    outputPage.drawRectangle({
      x: 0,
      y: 0,
      width: PAGE.width,
      height: PAGE.height,
      color: rgb(1, 1, 1),
    });

    const frame = {
      x: LAYOUT.outerMargin,
      y: LAYOUT.outerMargin + LAYOUT.footerHeight,
      width: PAGE.width - LAYOUT.outerMargin * 2,
      height:
        PAGE.height -
        LAYOUT.outerMargin * 2 -
        LAYOUT.footerHeight -
        LAYOUT.headerHeight -
        4,
    };

    const fitted = fitInside(
      frame.width - LAYOUT.boardFramePadding * 2,
      frame.height - LAYOUT.boardFramePadding * 2,
      naturalWidth,
      naturalHeight
    );

    const drawBox = {
      x: frame.x + (frame.width - fitted.width) / 2,
      y: frame.y + (frame.height - fitted.height) / 2,
      width: fitted.width,
      height: fitted.height,
    };

    outputPage.drawRectangle({
      x: drawBox.x - 1,
      y: drawBox.y - 1,
      width: drawBox.width + 2,
      height: drawBox.height + 2,
      borderColor: rgb(0.18, 0.18, 0.18),
      borderWidth: 0.8,
    });

    outputPage.drawPage(embeddedPage, {
      x: drawBox.x,
      y: drawBox.y + drawBox.height,
      width: cropWidth * fitted.scale,
      height: cropHeight * fitted.scale,
      rotate: degrees(-90),
    });

    const title =
      cleanText(despiece.descripcion_general) ||
      cleanText(invoice.cliente_nombre) ||
      `Lamina ${index + 1}`;

    const subtitle = '';

    const boardLabel =
      cleanText(board.etiqueta_plano) ||
      cleanText(board.nombre_plano) ||
      `Lamina ${index + 1} de ${orderedBoards.length}`;

    const boardSize = formatBoardSize(despiece, board);
    const boardMeta = boardSize
      ? `${boardLabel} · ${boardSize}`
      : boardLabel;

    drawHeader({
      page: outputPage,
      title,
      subtitle,
      invoiceText: `Factura ${invoice.documento_id}`,
      boardText: boardMeta,
      titleFont: boldFont,
      regularFont,
    });

    const footerText = despiece.espesor
      ? `Espesor: ${despiece.espesor}`
      : '';

    drawFooter({
      page: outputPage,
      footerText,
      font: regularFont,
    });
  }

  if (outputPdf.getPageCount() === 0) {
    const error = new Error(
      'No se encontraron paginas validas de laminas en el PDF.'
    );
    error.statusCode = 400;
    throw error;
  }

  return Buffer.from(await outputPdf.save());
}

module.exports = {
  buildCroppedProductionPdf,
};