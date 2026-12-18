// Formato de factura (services/pdfFactura.js): valor en letras y generación del PDF sin base de datos.
const { PassThrough } = require('stream');

jest.mock('../config/db', () => ({ promise: () => ({ query: async () => [[]] }) }));
const { enLetras, enviarFactura, fechaLarga } = require('../services/pdfFactura');

const EMPRESA = {
  nombre: 'AGLO CANTOS', nit: '900.123.456-7', regimen: 'No responsable de IVA.', direccion: 'Calle 1', ciudad: 'Bogotá',
  telefono: '300 000 0000', titulo_factura: 'FACTURA DE VENTA', titulo_credito: 'VENTA A CRÉDITO', nota_factura: '', nota_credito: '', mensaje_pie: 'Gracias',
};

// "res" de Express falso: junta los bytes del PDF
function respuestaFalsa() {
  const res = new PassThrough();
  const partes = [];
  res.cabeceras = {};
  res.setHeader = (k, v) => { res.cabeceras[k.toLowerCase()] = v; };
  res.on('data', (c) => partes.push(c));
  res.terminado = new Promise((ok) => res.on('end', () => ok(Buffer.concat(partes))));
  return res;
}

const paginas = (pdf) => (pdf.toString('latin1').match(/\/Type \/Page[^s]/g) || []).length;

describe('valor en letras (pesos colombianos)', () => {
  test.each([
    [0, 'cero pesos'],
    [1, 'un peso'],
    [21, 'veintiún pesos'],
    [100, 'cien pesos'],
    [101, 'ciento un pesos'],
    [1000, 'mil pesos'],
    [1001, 'mil un pesos'],
    [21000, 'veintiún mil pesos'],
    [231500, 'doscientos treinta y un mil quinientos pesos'],
    [1000000, 'un millón de pesos'],
    [2000000, 'dos millones de pesos'],
    [1140100, 'un millón ciento cuarenta mil cien pesos'],
    [31000000, 'treinta y un millones de pesos'],
  ])('%i → %s', (n, texto) => {
    expect(enLetras(n)).toBe(texto);
  });

  test('redondea y usa el valor absoluto', () => {
    expect(enLetras(1999.6)).toBe('dos mil pesos');
    expect(enLetras(-500)).toBe('quinientos pesos');
  });
});

describe('fechas', () => {
  test('acepta texto AAAA-MM-DD y Date', () => {
    expect(fechaLarga('2026-03-28')).toMatch(/28.*mar.*2026/);
    expect(fechaLarga(new Date(2026, 11, 17, 12))).toMatch(/17.*dic.*2026/);
    expect(fechaLarga(null)).toBe('—');
  });
});

describe('PDF de factura', () => {
  const base = {
    tipo: 'venta', titulo: 'FACTURA DE VENTA', numero: 5001, fechas: [['Fecha de venta', '28 mar 2026']], estado: ['PAGADA', 'ok'],
    cliente: { nombre: 'Cliente', id: 1 }, condiciones: [['Forma de pago', 'Contado']], conLote: true, empresa: EMPRESA,
  };

  test('genera un PDF de una página con pocos productos', async () => {
    const res = respuestaFalsa();
    await enviarFactura(res, { ...base, items: [{ descripcion: 'Melamina', lote: 1, cantidad: 2, precio: 231500 }] });
    const pdf = await res.terminado;
    expect(res.cabeceras['content-type']).toBe('application/pdf');
    expect(pdf.subarray(0, 4).toString()).toBe('%PDF');
    expect(paginas(pdf)).toBe(1);
  });

  test('una factura larga sigue en otra página', async () => {
    const res = respuestaFalsa();
    const items = Array.from({ length: 45 }, (_, i) => ({ descripcion: `Producto ${i + 1}`, lote: i, cantidad: 1, precio: 1000 }));
    await enviarFactura(res, { ...base, items });
    expect(paginas(await res.terminado)).toBeGreaterThanOrEqual(2);
  });
});
