// Crea (o restablece) un usuario para entrar al sistema.
//
//   node scripts/crear_usuario.js <correo> <contraseña> [nombre] [rol]
//   ejemplo:  node scripts/crear_usuario.js demo@trazo.local "<una-clave-segura>" "Usuario temporal" admin
//
// Usa el mismo .env del proyecto (DB_HOST, DB_USER, DB_PASS, DB_NAME). Si el correo ya existe, cambia su
// contraseña y lo deja activo. Para usuarios de prueba: bórralos o cambia la clave antes de publicar el sistema.
const path = require('path');
require('dotenv').config({ path: path.join(__dirname, '..', '..', '.env') });

const bcrypt = require('bcryptjs');
const db = require('../config/db');

const [correo, clave, nombre = 'Usuario temporal', rol = 'admin'] = process.argv.slice(2);

if (!correo || !clave) {
  console.error('Uso: node scripts/crear_usuario.js <correo> <contraseña> [nombre] [rol]');
  process.exit(1);
}
if (clave.length < 6) {
  console.error('La contraseña debe tener al menos 6 caracteres.');
  process.exit(1);
}

const pool = db.promise();

(async () => {
  try {
    await pool.query(`CREATE TABLE IF NOT EXISTS usuarios (
      id_usuario int(11) NOT NULL AUTO_INCREMENT,
      nombre varchar(100) NOT NULL,
      email varchar(191) NOT NULL,
      password varchar(255) NOT NULL,
      rol varchar(30) NOT NULL DEFAULT 'usuario',
      estado tinyint(1) NOT NULL DEFAULT 1,
      fecha_creacion timestamp NOT NULL DEFAULT current_timestamp(),
      fecha_actualizacion timestamp NOT NULL DEFAULT current_timestamp() ON UPDATE current_timestamp(),
      PRIMARY KEY (id_usuario),
      UNIQUE KEY uq_usuarios_email (email)
    ) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4`);

    const email = correo.trim().toLowerCase();
    const hash = await bcrypt.hash(clave, 10);
    const [existe] = await pool.query('SELECT id_usuario FROM usuarios WHERE email = ? LIMIT 1', [email]);

    if (existe.length) {
      await pool.query('UPDATE usuarios SET password = ?, estado = 1, nombre = ?, rol = ? WHERE id_usuario = ?',
        [hash, nombre, rol, existe[0].id_usuario]);
      console.log(`Usuario actualizado: ${email} (contraseña restablecida y activo).`);
    } else {
      await pool.query('INSERT INTO usuarios (nombre, email, password, rol, estado) VALUES (?, ?, ?, ?, 1)',
        [nombre, email, hash, rol]);
      console.log(`Usuario creado: ${email} (rol ${rol}).`);
    }
    console.log('Ya puedes entrar en la página con ese correo y esa contraseña.');
    process.exit(0);
  } catch (error) {
    console.error('No se pudo crear el usuario:', error.code || '', error.message);
    console.error('Revisa que MySQL esté encendido y que el .env tenga DB_HOST, DB_USER, DB_PASS y DB_NAME correctos.');
    process.exit(2);
  }
})();
