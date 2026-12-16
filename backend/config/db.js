const mysql = require('mysql2');

const requiredEnv = ['DB_HOST', 'DB_USER', 'DB_NAME'];
const missingEnv = requiredEnv.filter((key) => !process.env[key]);

if (missingEnv.length > 0) {
  throw new Error(
    `Faltan variables de entorno para MySQL: ${missingEnv.join(', ')}`
  );
}

function envToBoolean(value, defaultValue = false) {
  if (value === undefined || value === null || value === '') {
    return defaultValue;
  }

  return ['1', 'true', 'yes', 'si', 'sí', 'on'].includes(
    String(value).trim().toLowerCase()
  );
}

// En Azure normalmente se usa SSL. En XAMPP/MariaDB local debe quedar false.
const useSSL = envToBoolean(
  process.env.DB_SSL,
  process.env.NODE_ENV === 'production'
);

const poolOptions = {
  host: process.env.DB_HOST,
  user: process.env.DB_USER,
  password: process.env.DB_PASS || process.env.DB_PASSWORD || '',
  database: process.env.DB_NAME,
  port: Number(process.env.DB_PORT) || 3306,
  waitForConnections: true,
  connectionLimit: Number(process.env.DB_CONNECTION_LIMIT) || 10,
  queueLimit: 0,
  enableKeepAlive: true,
  keepAliveInitialDelay: 0,
};

if (useSSL) {
  poolOptions.ssl = {
    rejectUnauthorized: envToBoolean(
      process.env.DB_SSL_REJECT_UNAUTHORIZED,
      false
    ),
  };
}

const pool = mysql.createPool(poolOptions);

pool.getConnection((err, connection) => {
  if (err) {
    console.error('❌ Error MySQL:', {
      message: err.message,
      code: err.code,
      errno: err.errno,
      sqlState: err.sqlState,
      host: process.env.DB_HOST,
      database: process.env.DB_NAME,
      ssl: useSSL,
    });
    return;
  }

  console.log(
    `✅ Pool conectado a MySQL | BD: ${process.env.DB_NAME} | SSL: ${useSSL ? 'ON' : 'OFF'}`
  );
  connection.release();
});

module.exports = pool;
