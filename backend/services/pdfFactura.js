// Formato de factura en PDF (pdfkit), compartido por la venta facturada (facturas_cancelar) y la venta a crédito
// (imprimir_pdf_fianza). Diseño de factura comercial: encabezado con logo y datos del negocio, número y fechas,
// bloque del cliente, tabla de productos, totales con el valor en letras, firmas y pie con paginación.
//
// Datos del negocio: Configuración → Datos de la empresa (services/empresaConfig.js).
const fs = require('fs');
const path = require('path');
const PDFDocument = require('pdfkit');
const { leerEmpresa } = require('./empresaConfig');

const COLOR = {
  marca: '#1f4f49',        // verde azulado del logo (la sierra)
  marcaSuave: '#e8f0ee',
  texto: '#1c1f22',
  suave: '#5f676e',
  linea: '#d5dbe0',
  zebra: '#f6f8f9',
  ok: '#1d7a52',
  okSuave: '#e3f3ea',
  aviso: '#a0610a',
  avisoSuave: '#fbefdc',
};

// convierte lo guardado en configuración al formato que usa el dibujo
function deConfig(c = {}) {
  return {
    nombre: c.nombre || 'AGLO CANTOS',
    nit: c.nit || '',
    direccion: [c.direccion, c.ciudad].filter(Boolean).join(', '),
    telefono: c.telefono || '',
    whatsapp: c.whatsapp || '',
    correo: c.correo || '',
    web: c.web || '',
    nota: c.regimen || '',
    pie: c.mensaje_pie || '',
  };
}

const LOGOS = ['logo_factura.png', 'logo.png', 'logo.jpg'].map((n) => path.join(__dirname, '../../imagenes', n));

const pesos = (v) => `$ ${Math.round(Number(v) || 0).toLocaleString('es-CO')}`;
const cantidadTxt = (v) => {
  const n = Number(v) || 0;
  return Number.isInteger(n) ? n.toLocaleString('es-CO') : n.toLocaleString('es-CO', { maximumFractionDigits: 2 });
};

function fechaLarga(valor) {
  if (!valor) return '—';
  const d = valor instanceof Date ? valor : new Date(`${String(valor).slice(0, 10)}T12:00:00`);
  if (Number.isNaN(d.getTime())) return String(valor);
  return d.toLocaleDateString('es-CO', { day: '2-digit', month: 'short', year: 'numeric' }).replace('.', '');
}

// ── valor en letras (pesos colombianos) ──
const UNIDADES = ['', 'uno', 'dos', 'tres', 'cuatro', 'cinco', 'seis', 'siete', 'ocho', 'nueve', 'diez', 'once', 'doce', 'trece',
  'catorce', 'quince', 'dieciséis', 'diecisiete', 'dieciocho', 'diecinueve', 'veinte', 'veintiuno', 'veintidós', 'veintitrés',
  'veinticuatro', 'veinticinco', 'veintiséis', 'veintisiete', 'veintiocho', 'veintinueve'];
const DECENAS = ['', '', '', 'treinta', 'cuarenta', 'cincuenta', 'sesenta', 'setenta', 'ochenta', 'noventa'];
const CENTENAS = ['', 'ciento', 'doscientos', 'trescientos', 'cuatrocientos', 'quinientos', 'seiscientos', 'setecientos', 'ochocientos', 'novecientos'];

function menorMil(n) {
  if (n === 0) return '';
  if (n === 100) return 'cien';
  const c = Math.floor(n / 100);
  const r = n % 100;
  let t = '';
  if (r < 30) t = UNIDADES[r];
  else t = DECENAS[Math.floor(r / 10)] + (r % 10 ? ` y ${UNIDADES[r % 10]}` : '');
  return [CENTENAS[c], t].filter(Boolean).join(' ');
}

function enLetras(valor) {
  let n = Math.round(Math.abs(Number(valor) || 0));
  if (n === 0) return 'cero pesos';
  if (n === 1) return 'un peso';
  const partes = [];
  const millones = Math.floor(n / 1e6);
  n %= 1e6;
  const miles = Math.floor(n / 1000);
  const resto = n % 1000;
  // "uno" delante de un sustantivo se apocopa: veintiún mil, ciento un pesos
  const apocope = (t) => t.replace(/veintiuno$/, 'veintiún').replace(/uno$/, 'un');
  if (millones) partes.push(millones === 1 ? 'un millón' : `${apocope(menorMil(millones))} millones`);
  if (miles) partes.push(miles === 1 ? 'mil' : `${apocope(menorMil(miles))} mil`);
  if (resto) partes.push(apocope(menorMil(resto)));
  const texto = partes.join(' ');
  const de = !resto && !miles && millones ? ' de' : '';     // "un millón de pesos"
  return `${texto}${de} pesos`;
}

// ── dibujo ──
// Íconos de contacto dibujados (pdfkit no trae emojis): ubicación, teléfono, correo y documento
function icono(doc, tipo, x, y) {
  doc.save().fillColor(COLOR.marca).strokeColor(COLOR.marca).lineWidth(0.9);
  if (tipo === 'dir') {                                   // pin
    doc.circle(x + 3.5, y + 3, 3).fill();
    doc.moveTo(x + 0.9, y + 4.6).lineTo(x + 3.5, y + 8.6).lineTo(x + 6.1, y + 4.6).fill();
    doc.circle(x + 3.5, y + 3, 1.1).fill('#ffffff');
  } else if (tipo === 'tel') {                            // auricular
    doc.roundedRect(x + 1, y, 5, 8.6, 1.2).fill();
    doc.rect(x + 2, y + 1.3, 3, 5.4).fill('#ffffff');
  } else if (tipo === 'web') {                            // globo
    doc.circle(x + 3.7, y + 4.2, 3.6).stroke();
    doc.moveTo(x + 0.1, y + 4.2).lineTo(x + 7.3, y + 4.2).stroke();
    doc.ellipse(x + 3.7, y + 4.2, 1.6, 3.6).stroke();
  } else if (tipo === 'correo') {                         // sobre
    doc.rect(x, y + 1, 7.4, 6).stroke();
    doc.moveTo(x, y + 1).lineTo(x + 3.7, y + 4.6).lineTo(x + 7.4, y + 1).stroke();
  } else {                                                // documento
    doc.rect(x + 0.6, y, 6, 8.4).stroke();
    doc.moveTo(x + 2, y + 3).lineTo(x + 5.2, y + 3).moveTo(x + 2, y + 5.4).lineTo(x + 5.2, y + 5.4).stroke();
  }
  doc.restore();
}

function encabezado(doc, datos, e) {
  const M = 40;
  const W = doc.page.width - M * 2;
  // franja superior de marca: verde azulado con un filo fino más claro
  doc.rect(0, 0, doc.page.width, 8).fill(COLOR.marca);
  doc.rect(0, 8, doc.page.width, 2).fill('#7fa9a2');

  // marca: logo grande + nombre espaciado + datos de contacto con íconos
  const logo = LOGOS.find((p) => fs.existsSync(p));
  let y = 30;
  if (logo) {
    doc.image(logo, M, y, { fit: [190, 66] });
    y += 74;
  } else {
    doc.fillColor(COLOR.texto).font('Helvetica-Bold').fontSize(24).text(e.nombre, M, y);
    y += 34;
  }
  doc.moveTo(M, y).lineTo(M + 190, y).lineWidth(1.2).strokeColor(COLOR.marca).stroke();
  y += 7;
  doc.fillColor(COLOR.marca).font('Helvetica-Bold').fontSize(9.5).text(e.nombre.toUpperCase(), M, y, { characterSpacing: 2.2 });
  y += 16;
  const contactos = [
    e.nit ? ['doc', `NIT ${e.nit}`] : null,
    e.direccion ? ['dir', e.direccion] : null,
    e.telefono || e.whatsapp ? ['tel', [e.telefono, e.whatsapp && e.whatsapp !== e.telefono ? `WhatsApp ${e.whatsapp}` : ''].filter(Boolean).join(' · ')] : null,
    e.correo ? ['correo', e.correo] : null,
    e.web ? ['web', e.web] : null,
  ].filter(Boolean);
  contactos.forEach(([t, txt]) => {
    icono(doc, t, M, y + 0.5);
    doc.fillColor(COLOR.texto).font('Helvetica').fontSize(8.8).text(txt, M + 13, y, { width: 230, lineBreak: false });
    y += 13;
  });
  if (e.nota) {
    doc.fillColor(COLOR.suave).font('Helvetica-Oblique').fontSize(8).text(e.nota, M, y + 1, { width: 230 });
    y += 13;
  }

  // panel del documento: franja de color con el tipo, número grande, fechas y estado
  const pW = 230;
  const px = M + W - pW;
  const py = 30;
  const filas = datos.fechas.length;
  const pH = 30 + 44 + filas * 15 + (datos.estado ? 26 : 0) + 8;
  doc.roundedRect(px, py, pW, pH, 8).lineWidth(0.8).strokeColor(COLOR.linea).stroke();
  doc.save();
  doc.roundedRect(px, py, pW, 30, 8).clip();
  doc.rect(px, py, pW, 30).fill(COLOR.marca);
  doc.restore();
  doc.fillColor('#ffffff').font('Helvetica-Bold').fontSize(12.5).text(datos.titulo, px, py + 9, { width: pW, align: 'center', characterSpacing: 1.4 });
  doc.fillColor(COLOR.suave).font('Helvetica').fontSize(8).text('NÚMERO', px + 16, py + 44, { characterSpacing: 1 });
  doc.fillColor(COLOR.texto).font('Helvetica-Bold').fontSize(22).text(String(datos.numero), px, py + 38, { width: pW - 16, align: 'right' });
  let fy = py + 74;
  doc.moveTo(px + 16, fy - 4).lineTo(px + pW - 16, fy - 4).lineWidth(0.5).strokeColor(COLOR.linea).stroke();
  datos.fechas.forEach(([etq, val]) => {
    doc.fillColor(COLOR.suave).font('Helvetica').fontSize(8.5).text(etq, px + 16, fy);
    doc.fillColor(COLOR.texto).font('Helvetica-Bold').fontSize(9).text(val, px, fy, { width: pW - 16, align: 'right' });
    fy += 15;
  });
  if (datos.estado) {
    const [txt, tono] = datos.estado;
    const fondo = tono === 'ok' ? COLOR.okSuave : COLOR.avisoSuave;
    const color = tono === 'ok' ? COLOR.ok : COLOR.aviso;
    doc.fillColor(COLOR.suave).font('Helvetica').fontSize(8.5).text('Estado', px + 16, fy + 4);
    doc.font('Helvetica-Bold').fontSize(8.5);
    const tw = doc.widthOfString(txt) + 22;
    doc.roundedRect(px + pW - 16 - tw, fy, tw, 17, 8.5).fill(fondo);
    doc.fillColor(color).text(txt, px + pW - 16 - tw, fy + 4.5, { width: tw, align: 'center', characterSpacing: 0.8 });
  }
  return Math.max(py + pH, y) + 20;
}

function bloqueCliente(doc, y, datos) {
  const M = 40;
  const W = doc.page.width - M * 2;
  const h = 78;
  const izqW = W * 0.6 - 6;
  doc.roundedRect(M, y, izqW, h, 6).fill(COLOR.zebra);
  doc.rect(M, y, 3, h).fill(COLOR.marca);
  doc.fillColor(COLOR.marca).font('Helvetica-Bold').fontSize(7.5).text('FACTURAR A', M + 14, y + 10, { characterSpacing: 1 });
  doc.fillColor(COLOR.texto).font('Helvetica-Bold').fontSize(12).text(datos.cliente.nombre || 'Cliente', M + 14, y + 23, { width: izqW - 24, ellipsis: true, lineBreak: false });
  doc.fillColor(COLOR.suave).font('Helvetica').fontSize(8.5);
  const info = [
    datos.cliente.id ? `Cliente No. ${datos.cliente.id}` : '',
    datos.cliente.direccion ? `Dirección: ${datos.cliente.direccion}` : '',
    datos.cliente.telefono ? `Teléfono: ${datos.cliente.telefono}` : '',
  ].filter(Boolean);
  info.forEach((t, i) => doc.text(t, M + 14, y + 41 + i * 11.5, { width: izqW - 24, lineBreak: false, ellipsis: true }));

  const dx = M + izqW + 12;
  const dW = W - izqW - 12;
  doc.roundedRect(dx, y, dW, h, 6).fill(COLOR.zebra);
  doc.fillColor(COLOR.marca).font('Helvetica-Bold').fontSize(7.5).text('CONDICIONES', dx + 14, y + 10, { characterSpacing: 1 });
  datos.condiciones.forEach(([etq, val], i) => {
    doc.fillColor(COLOR.suave).font('Helvetica').fontSize(8.5).text(etq, dx + 14, y + 25 + i * 15);
    doc.fillColor(COLOR.texto).font('Helvetica-Bold').fontSize(9).text(val, dx + 14, y + 25 + i * 15, { width: dW - 28, align: 'right' });
  });
  return y + h + 18;
}

function columnas(doc, conLote) {
  const M = 40;
  const W = doc.page.width - M * 2;
  const cols = [
    { k: 'n', t: '#', w: 24, a: 'center' },
    { k: 'desc', t: 'DESCRIPCIÓN', w: 0, a: 'left' },
    ...(conLote ? [{ k: 'lote', t: 'LOTE', w: 48, a: 'center' }] : []),
    { k: 'cant', t: 'CANT.', w: 50, a: 'right' },
    { k: 'unit', t: 'VALOR UNIT.', w: 86, a: 'right' },
    { k: 'total', t: 'TOTAL', w: 92, a: 'right' },
  ];
  const fijo = cols.reduce((s, c) => s + c.w, 0);
  cols.find((c) => c.k === 'desc').w = W - fijo;
  let x = M;
  cols.forEach((c) => { c.x = x; x += c.w; });
  return cols;
}

function cabezaTabla(doc, y, cols) {
  const M = 40;
  const W = doc.page.width - M * 2;
  doc.rect(M, y, W, 22).fill(COLOR.marca);
  doc.fillColor('#ffffff').font('Helvetica-Bold').fontSize(8);
  cols.forEach((c) => doc.text(c.t, c.x + 6, y + 7.5, { width: c.w - 12, align: c.a, characterSpacing: 0.4 }));
  return y + 22;
}

function pie(doc, e, pagina, total) {
  const M = 40;
  const W = doc.page.width - M * 2;
  const y = doc.page.height - 34;
  doc.page.margins.bottom = 0;              // el pie va bajo el margen: sin esto pdfkit abre otra página
  doc.moveTo(M, y - 6).lineTo(M + W, y - 6).lineWidth(0.5).strokeColor(COLOR.linea).stroke();
  doc.fillColor(COLOR.suave).font('Helvetica').fontSize(7.5)
    .text([e.nombre, e.nit ? `NIT ${e.nit}` : '', e.direccion, e.telefono ? `Tel. ${e.telefono}` : ''].filter(Boolean).join(' · '), M, y, { width: W - 80, lineBreak: false, ellipsis: true })
    .text(`Página ${pagina} de ${total}`, M + W - 80, y, { width: 80, align: 'right', lineBreak: false });
}

/**
 * datos = {
 *   titulo, numero, fechas: [[etiqueta, valor]], estado: [texto, 'ok'|'aviso'] | null,
 *   cliente: { nombre, id, direccion, telefono }, condiciones: [[etiqueta, valor]],
 *   items: [{ descripcion, lote, cantidad, precio }], conLote, nota, firmas: [izq, der], archivo
 * }
 */
async function enviarFactura(res, datos) {
  const config = datos.empresa || await leerEmpresa();
  const e = deConfig(config);
  // el título y las notas por defecto también salen de la configuración
  if (datos.tipo === 'venta') { datos.titulo = config.titulo_factura || datos.titulo; datos.nota = datos.nota ?? config.nota_factura; }
  if (datos.tipo === 'credito') { datos.titulo = config.titulo_credito || datos.titulo; datos.nota = datos.nota ?? config.nota_credito; }
  const doc = new PDFDocument({ size: 'A4', margin: 40, bufferPages: true,
    info: { Title: `${datos.titulo} ${datos.numero}`, Author: e.nombre } });
  res.setHeader('Content-Type', 'application/pdf');
  res.setHeader('Content-Disposition', `inline; filename=${datos.archivo || `factura_${datos.numero}.pdf`}`);
  doc.pipe(res);

  const M = 40;
  const W = doc.page.width - M * 2;
  const limite = doc.page.height - 60;
  const cols = columnas(doc, datos.conLote);

  let y = encabezado(doc, datos, e);
  y = bloqueCliente(doc, y, datos);
  y = cabezaTabla(doc, y, cols);

  let total = 0;
  datos.items.forEach((it, i) => {
    const cant = Number(it.cantidad) || 0;
    const precio = Number(it.precio) || 0;
    const valor = cant * precio;
    total += valor;
    const descW = cols.find((c) => c.k === 'desc').w - 12;
    doc.font('Helvetica').fontSize(9);
    const alto = Math.max(22, doc.heightOfString(it.descripcion || '', { width: descW }) + 12);
    if (y + alto > limite) {
      doc.addPage();
      doc.rect(0, 0, doc.page.width, 6).fill(COLOR.marca);
      doc.fillColor(COLOR.suave).font('Helvetica').fontSize(8.5).text(`${datos.titulo} No. ${datos.numero} (continuación)`, M, 24);
      y = cabezaTabla(doc, 42, cols);
    }
    if (i % 2 === 1) doc.rect(M, y, W, alto).fill(COLOR.zebra);
    const celdas = { n: String(i + 1), desc: it.descripcion || '', lote: it.lote == null ? '—' : String(it.lote), cant: cantidadTxt(cant), unit: pesos(precio), total: pesos(valor) };
    cols.forEach((c) => {
      doc.fillColor(c.k === 'n' ? COLOR.suave : COLOR.texto).font(c.k === 'total' ? 'Helvetica-Bold' : 'Helvetica').fontSize(9)
        .text(celdas[c.k], c.x + 6, y + 6.5, { width: c.w - 12, align: c.a });
    });
    y += alto;
    doc.moveTo(M, y).lineTo(M + W, y).lineWidth(0.5).strokeColor(COLOR.linea).stroke();
  });

  // totales + valor en letras
  if (y + 150 > limite) { doc.addPage(); doc.rect(0, 0, doc.page.width, 6).fill(COLOR.marca); y = 40; }
  y += 14;
  const tW = 230;
  const tx = M + W - tW;
  const filasTot = [['Subtotal', pesos(total)], ['IVA', 'No aplica']];
  filasTot.forEach(([a, b], i) => {
    doc.fillColor(COLOR.suave).font('Helvetica').fontSize(9).text(a, tx + 10, y + i * 16);
    doc.fillColor(COLOR.texto).font('Helvetica').fontSize(9).text(b, tx, y + i * 16, { width: tW - 10, align: 'right' });
  });
  const ty = y + filasTot.length * 16 + 4;
  doc.roundedRect(tx, ty, tW, 30, 5).fill(COLOR.marca);
  doc.fillColor('#ffffff').font('Helvetica-Bold').fontSize(10).text(datos.etiquetaTotal || 'TOTAL A PAGAR', tx + 12, ty + 10.5, { characterSpacing: 0.5 });
  doc.fontSize(14).text(pesos(total), tx, ty + 8, { width: tW - 12, align: 'right' });

  // a la izquierda: valor en letras y observaciones
  const lW = W - tW - 24;
  doc.fillColor(COLOR.marca).font('Helvetica-Bold').fontSize(7.5).text('VALOR EN LETRAS', M, y, { characterSpacing: 1 });
  const letras = enLetras(total);
  doc.fillColor(COLOR.texto).font('Helvetica-Oblique').fontSize(9.5)
    .text(`${letras.charAt(0).toUpperCase()}${letras.slice(1)} m/cte.`, M, y + 13, { width: lW });
  let oy = doc.y + 12;
  if (datos.nota) {
    doc.fillColor(COLOR.marca).font('Helvetica-Bold').fontSize(7.5).text('OBSERVACIONES', M, oy, { characterSpacing: 1 });
    doc.fillColor(COLOR.suave).font('Helvetica').fontSize(8.5).text(datos.nota, M, oy + 12, { width: lW });
    oy = doc.y;
  }
  y = Math.max(ty + 30, oy) + 46;

  // firmas
  if (y + 40 > limite) { doc.addPage(); doc.rect(0, 0, doc.page.width, 6).fill(COLOR.marca); y = 80; }
  const fW = (W - 60) / 2;
  (datos.firmas || ['Firma y sello del vendedor', 'Recibí conforme (cliente)']).forEach((t, i) => {
    const fx = M + i * (fW + 60);
    doc.moveTo(fx, y).lineTo(fx + fW, y).lineWidth(0.8).strokeColor(COLOR.texto).stroke();
    doc.fillColor(COLOR.suave).font('Helvetica').fontSize(8.5).text(t, fx, y + 5, { width: fW, align: 'center' });
  });
  if (e.pie) doc.fillColor(COLOR.suave).font('Helvetica').fontSize(8).text(e.pie, M, y + 30, { width: W, align: 'center' });

  const rango = doc.bufferedPageRange();
  for (let i = 0; i < rango.count; i += 1) {
    doc.switchToPage(rango.start + i);
    pie(doc, e, i + 1, rango.count);
  }
  doc.end();
}

module.exports = { enviarFactura, enLetras, fechaLarga };
