// Datos del negocio que salen en las facturas y comprobantes (Configuración → Datos de la empresa).
// Se guardan en la tabla empresa_configuracion (clave/valor); lo que no esté guardado toma las variables
// de entorno EMPRESA_* y, si tampoco están, los valores de siempre.
const db = require('../config/db');

const CAMPOS = {
  nombre: { env: 'EMPRESA_NOMBRE', defecto: 'AGLO CANTOS', max: 120 },
  nit: { env: 'EMPRESA_NIT', defecto: '', max: 40 },
  regimen: { env: 'EMPRESA_REGIMEN', defecto: 'No responsable de IVA.', max: 160 },
  direccion: { env: 'EMPRESA_DIRECCION', defecto: 'Calle 51 Sur #16A - 37', max: 160 },
  ciudad: { env: 'EMPRESA_CIUDAD', defecto: '', max: 80 },
  telefono: { env: 'EMPRESA_TELEFONO', defecto: '311 492 8797', max: 60 },
  whatsapp: { env: 'EMPRESA_WHATSAPP', defecto: '', max: 60 },
  correo: { env: 'EMPRESA_CORREO', defecto: '', max: 120 },
  web: { env: 'EMPRESA_WEB', defecto: '', max: 120 },
  titulo_factura: { env: 'EMPRESA_TITULO_FACTURA', defecto: 'FACTURA DE VENTA', max: 40 },
  titulo_credito: { env: 'EMPRESA_TITULO_CREDITO', defecto: 'VENTA A CRÉDITO', max: 40 },
  nota_factura: { env: 'EMPRESA_NOTA_FACTURA', defecto: '', max: 600 },
  nota_credito: { env: 'EMPRESA_NOTA_CREDITO', defecto: 'El cliente se compromete a pagar el valor total de esta venta a crédito en las condiciones acordadas.', max: 600 },
  mensaje_pie: { env: 'EMPRESA_MENSAJE_PIE', defecto: 'Gracias por su compra.', max: 160 },
};

const pool = () => db.promise();
let tablaLista = false;

async function asegurarTabla() {
  if (tablaLista) return;
  await pool().query(`CREATE TABLE IF NOT EXISTS empresa_configuracion (
    clave VARCHAR(60) NOT NULL PRIMARY KEY,
    valor TEXT NULL,
    actualizado_en TIMESTAMP NOT NULL DEFAULT CURRENT_TIMESTAMP ON UPDATE CURRENT_TIMESTAMP
  ) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4`);
  tablaLista = true;
}

function porDefecto() {
  return Object.fromEntries(Object.entries(CAMPOS).map(([k, c]) => [k, process.env[c.env] ?? c.defecto]));
}

async function leerEmpresa() {
  const datos = porDefecto();
  try {
    await asegurarTabla();
    const [filas] = await pool().query('SELECT clave, valor FROM empresa_configuracion');
    filas.forEach((f) => { if (CAMPOS[f.clave] && f.valor !== null) datos[f.clave] = f.valor; });
  } catch (error) {
    console.error('[empresa] no se pudo leer la configuración, uso los valores por defecto:', error.message);
  }
  return datos;
}

async function guardarEmpresa(cuerpo = {}) {
  await asegurarTabla();
  const limpios = {};
  for (const [k, c] of Object.entries(CAMPOS)) {
    if (cuerpo[k] === undefined) continue;
    limpios[k] = String(cuerpo[k] ?? '').trim().slice(0, c.max);
  }
  if (limpios.nombre !== undefined && !limpios.nombre) throw Object.assign(new Error('El nombre de la empresa no puede quedar vacío.'), { status: 400 });
  for (const [k, v] of Object.entries(limpios)) {
    await pool().query(
      'INSERT INTO empresa_configuracion (clave, valor) VALUES (?, ?) ON DUPLICATE KEY UPDATE valor = VALUES(valor)', [k, v]);
  }
  return leerEmpresa();
}

module.exports = { CAMPOS, leerEmpresa, guardarEmpresa };
