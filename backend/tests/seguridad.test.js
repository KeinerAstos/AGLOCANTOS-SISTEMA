// Seguridad: la sesión es obligatoria y la impresión en red solo acepta documentos conocidos.
process.env.JWT_SECRET = process.env.JWT_SECRET || 'secreto_de_prueba';
jest.mock('../config/db', () => ({ promise: () => ({ query: async () => [[]] }) }));

const jwt = require('jsonwebtoken');
const authMiddleware = require('../middlewares/authMiddleware');
const { rutaPermitida } = require('../routes/impresion');

function correr(headers = {}) {
  const req = { headers };
  const res = { codigo: 200, status(c) { this.codigo = c; return this; }, json(b) { this.cuerpo = b; return this; } };
  let siguio = false;
  authMiddleware(req, res, () => { siguio = true; });
  return { req, res, siguio };
}

describe('authMiddleware', () => {
  test('sin token responde 401', () => {
    const { res, siguio } = correr();
    expect(res.codigo).toBe(401);
    expect(siguio).toBe(false);
  });

  test('token inválido responde 401', () => {
    const { res, siguio } = correr({ authorization: 'Bearer no-es-un-token' });
    expect(res.codigo).toBe(401);
    expect(siguio).toBe(false);
  });

  test('token válido deja pasar y carga el usuario', () => {
    const token = jwt.sign({ id_usuario: 7, email: 'a@b.co', rol: 'admin' }, process.env.JWT_SECRET);
    const { req, siguio } = correr({ authorization: `Bearer ${token}` });
    expect(siguio).toBe(true);
    expect(req.user).toEqual({ id_usuario: 7, email: 'a@b.co', rol: 'admin' });
  });
});

describe('server.js: el comprobante de crédito va con sesión', () => {
  test('la ruta /imprimir_pdf_fianza se monta con authMiddleware', () => {
    const fuente = require('fs').readFileSync(require('path').join(__dirname, '..', 'server.js'), 'utf8');
    const lineas = fuente.split('\n').filter((l) => /app\.use\(\s*['"]\/imprimir_pdf_fianza/.test(l));
    expect(lineas.length).toBe(1);
    expect(lineas[0]).toMatch(/authMiddleware/);
  });
});

describe('impresión en red: documentos permitidos', () => {
  test.each([
    '/facturas_cancelar/pdf/5001',
    '/imprimir_pdf_fianza/fianza/pdf/8803',
    '/despieces/12/pdf/cliente',
    '/despieces/12/pdf/produccion',
    '/produccion/despieces/4/pdf',
    '/produccion/despieces/4/pdf?modo=bn',
    '/configuracion/empresa/factura-ejemplo',
    '/configuracion/empresa/factura-ejemplo?tipo=credito',
  ])('acepta %s', (ruta) => {
    expect(rutaPermitida(ruta)).toBe(true);
  });

  test.each([
    '/auth/login',
    '/clientes',
    '/facturas_cancelar/pdf/5001/../../clientes',
    '/facturas_cancelar/pdf/abc',
    'http://otro-sitio.com/facturas_cancelar/pdf/1',
    '/produccion/despieces/4/pdf?modo=bn&x=1',
    '/despieces/12/pdf/otra',
    '',
    null,
  ])('rechaza %s', (ruta) => {
    expect(rutaPermitida(ruta)).toBe(false);
  });
});
