const mysql = require('mysql2');

if (process.env.NODE_ENV !== 'production') {
  require('dotenv').config();
}

const requiredEnv = ['DB_HOST', 'DB_USER', 'DB_NAME'];

for (const key of requiredEnv) {
  if (!process.env[key]) {
    console.error(`❌ Falta variable de entorno: ${key}`);
  }
}

const pool = mysql.createPool({
  host: process.env.DB_HOST,
  user: process.env.DB_USER,
  password: process.env.DB_PASS || process.env.DB_PASSWORD,
  database: process.env.DB_NAME,
  port: Number(process.env.DB_PORT) || 3306,
  waitForConnections: true,
  connectionLimit: 10,
  queueLimit: 0,
  ssl: {
    rejectUnauthorized: false
  }
});

pool.getConnection((err, connection) => {
  if (err) {
    console.error('❌ Error MySQL:', {
      message: err.message,
      code: err.code,
      errno: err.errno,
      sqlState: err.sqlState
    });
    return;
  }

  console.log('✅ Pool conectado a Azure MySQL');
  connection.release();
});

module.exports = pool;