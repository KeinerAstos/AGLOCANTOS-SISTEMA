const path = require('path');

require('dotenv').config({
  path: path.resolve(__dirname, '..', '..', '.env'),
  quiet: true
});

const db = require('../config/db').promise();

function timestamp() {
  const now = new Date();
  const pad = (value) => String(value).padStart(2, '0');
  return [
    now.getFullYear(),
    pad(now.getMonth() + 1),
    pad(now.getDate()),
    pad(now.getHours()),
    pad(now.getMinutes()),
    pad(now.getSeconds())
  ].join('');
}

async function main() {
  const [baseRows] = await db.query('SELECT DATABASE() AS db');
  const database = baseRows[0]?.db;

  if (!database) {
    throw new Error('No fue posible determinar la base de datos activa.');
  }

  const [tables] = await db.query(
    `
      SELECT COUNT(*) AS total
      FROM information_schema.tables
      WHERE table_schema = DATABASE()
        AND table_name = 'entrada'
    `
  );

  if (Number(tables[0]?.total || 0) !== 1) {
    throw new Error('No existe la tabla entrada en la base activa.');
  }

  const [beforeCountRows] = await db.query('SELECT COUNT(*) AS total FROM entrada');
  const beforeCount = Number(beforeCountRows[0]?.total || 0);

  const [columns] = await db.query(
    `
      SELECT COLUMN_NAME, COLUMN_TYPE, COLUMN_KEY, EXTRA, IS_NULLABLE
      FROM information_schema.columns
      WHERE table_schema = DATABASE()
        AND table_name = 'entrada'
      ORDER BY ORDINAL_POSITION
    `
  );

  const [indexes] = await db.query(
    `
      SELECT INDEX_NAME, NON_UNIQUE, SEQ_IN_INDEX, COLUMN_NAME
      FROM information_schema.statistics
      WHERE table_schema = DATABASE()
        AND table_name = 'entrada'
      ORDER BY INDEX_NAME, SEQ_IN_INDEX
    `
  );

  const idEntrada = columns.find((column) => column.COLUMN_NAME === 'id_entrada');
  const cantidad = columns.find((column) => column.COLUMN_NAME === 'cantidad');
  const primaryColumns = indexes
    .filter((index) => index.INDEX_NAME === 'PRIMARY')
    .map((index) => index.COLUMN_NAME);
  const hasCompraIndex = indexes.some(
    (index) => index.INDEX_NAME !== 'PRIMARY' && index.COLUMN_NAME === 'id_compra'
  );

  const alreadyReady =
    idEntrada &&
    String(idEntrada.EXTRA || '').toLowerCase().includes('auto_increment') &&
    primaryColumns.length === 1 &&
    primaryColumns[0] === 'id_entrada' &&
    hasCompraIndex &&
    /^decimal\(/i.test(String(cantidad?.COLUMN_TYPE || ''));

  console.log('');
  console.log('==============================================');
  console.log('MIGRACION: VARIOS ITEMS POR FACTURA DE COMPRA');
  console.log('==============================================');
  console.log(`Base activa: ${database}`);
  console.log(`Filas actuales en entrada: ${beforeCount}`);

  if (alreadyReady) {
    console.log('La tabla entrada ya permite varios productos por factura.');
    return;
  }

  if (
    primaryColumns.length > 0 &&
    !(primaryColumns.length === 1 && ['id_compra', 'id_entrada'].includes(primaryColumns[0]))
  ) {
    throw new Error(
      `La llave primaria actual de entrada no es reconocida: ${primaryColumns.join(', ')}`
    );
  }

  const backupTable = `entrada_backup_bulk_${timestamp()}`;

  await db.query(`CREATE TABLE \`${backupTable}\` LIKE entrada`);
  await db.query(`INSERT INTO \`${backupTable}\` SELECT * FROM entrada`);

  console.log(`Respaldo SQL creado: ${backupTable}`);

  const clauses = [];

  if (primaryColumns.length > 0 && primaryColumns[0] !== 'id_entrada') {
    clauses.push('DROP PRIMARY KEY');
  }

  if (!idEntrada) {
    clauses.push(
      'ADD COLUMN id_entrada BIGINT UNSIGNED NOT NULL AUTO_INCREMENT FIRST'
    );
  } else if (!String(idEntrada.EXTRA || '').toLowerCase().includes('auto_increment')) {
    clauses.push(
      'MODIFY COLUMN id_entrada BIGINT UNSIGNED NOT NULL AUTO_INCREMENT'
    );
  }

  if (!(primaryColumns.length === 1 && primaryColumns[0] === 'id_entrada')) {
    clauses.push('ADD PRIMARY KEY (id_entrada)');
  }

  if (!hasCompraIndex) {
    clauses.push('ADD INDEX idx_entrada_compra (id_compra)');
  }

  if (!/^decimal\(12,2\)$/i.test(String(cantidad?.COLUMN_TYPE || ''))) {
    clauses.push('MODIFY COLUMN cantidad DECIMAL(12,2) NULL');
  }

  if (clauses.length > 0) {
    await db.query(`ALTER TABLE entrada ${clauses.join(', ')}`);
  }

  const [afterColumns] = await db.query(
    `
      SELECT COLUMN_NAME, COLUMN_TYPE, COLUMN_KEY, EXTRA
      FROM information_schema.columns
      WHERE table_schema = DATABASE()
        AND table_name = 'entrada'
      ORDER BY ORDINAL_POSITION
    `
  );

  const [afterIndexes] = await db.query(
    `
      SELECT INDEX_NAME, NON_UNIQUE, SEQ_IN_INDEX, COLUMN_NAME
      FROM information_schema.statistics
      WHERE table_schema = DATABASE()
        AND table_name = 'entrada'
      ORDER BY INDEX_NAME, SEQ_IN_INDEX
    `
  );

  const [afterCountRows] = await db.query('SELECT COUNT(*) AS total FROM entrada');
  const afterCount = Number(afterCountRows[0]?.total || 0);

  const afterIdEntrada = afterColumns.find(
    (column) => column.COLUMN_NAME === 'id_entrada'
  );
  const afterPrimary = afterIndexes
    .filter((index) => index.INDEX_NAME === 'PRIMARY')
    .map((index) => index.COLUMN_NAME);
  const afterCompraIndex = afterIndexes.some(
    (index) => index.INDEX_NAME !== 'PRIMARY' && index.COLUMN_NAME === 'id_compra'
  );

  if (
    !afterIdEntrada ||
    !String(afterIdEntrada.EXTRA || '').toLowerCase().includes('auto_increment') ||
    afterPrimary.length !== 1 ||
    afterPrimary[0] !== 'id_entrada' ||
    !afterCompraIndex ||
    beforeCount !== afterCount
  ) {
    throw new Error(
      `La verificacion final fallo. El respaldo permanece en ${backupTable}.`
    );
  }

  console.log('Migracion completada correctamente.');
  console.log(`Filas conservadas: ${afterCount}`);
  console.log('Ahora id_compra puede repetirse para guardar varios items de una factura.');
  console.log(`Respaldo disponible: ${backupTable}`);
}

main()
  .catch((error) => {
    console.error('');
    console.error('ERROR DE MIGRACION:');
    console.error(error.message || error);
    process.exitCode = 1;
  })
  .finally(async () => {
    await db.end();
  });
