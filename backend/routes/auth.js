const express = require('express');
const router = express.Router();
const bcrypt = require('bcryptjs');
const jwt = require('jsonwebtoken');
const db = require('../config/db');

const JWT_SECRET = process.env.JWT_SECRET;
const JWT_EXPIRES_IN = process.env.JWT_EXPIRES_IN || '8h';

if (!JWT_SECRET) {
  throw new Error('Falta la variable de entorno JWT_SECRET');
}

// REGISTRAR USUARIO
router.post('/register', async (req, res) => {
  try {
    const { nombre, email, password } = req.body;

    if (!nombre || !email || !password) {
      return res.status(400).json({
        ok: false,
        message: 'Nombre, email y contraseña son obligatorios'
      });
    }

    const emailNormalizado = String(email).trim().toLowerCase();

    const verificarSql = 'SELECT id_usuario FROM usuarios WHERE email = ?';

    db.query(verificarSql, [emailNormalizado], async (err, result) => {
      if (err) {
        console.error('Error verificando usuario:', err);
        return res.status(500).json({
          ok: false,
          message: 'Error verificando usuario'
        });
      }

      if (result.length > 0) {
        return res.status(409).json({
          ok: false,
          message: 'El usuario ya existe'
        });
      }

      const passwordHash = await bcrypt.hash(password, 10);

      const insertarSql = `
        INSERT INTO usuarios 
        (nombre, email, password, rol, estado)
        VALUES (?, ?, ?, ?, ?)
      `;

      db.query(
        insertarSql,
        [nombre.trim(), emailNormalizado, passwordHash, 'usuario', 1],
        (err, result) => {
          if (err) {
            console.error('Error registrando usuario:', err);
            return res.status(500).json({
              ok: false,
              message: 'Error registrando usuario'
            });
          }

          return res.json({
            ok: true,
            message: 'Usuario registrado correctamente',
            id_usuario: result.insertId
          });
        }
      );
    });

  } catch (error) {
    console.error('Error general en register:', error);
    return res.status(500).json({
      ok: false,
      message: 'Error interno del servidor'
    });
  }
});


// LOGIN
router.post('/login', (req, res) => {
  try {
    const usuario = req.body.usuario || req.body.email;
    const password = req.body.password;

    if (!usuario || !password) {
      return res.status(400).json({
        ok: false,
        message: 'Usuario y contraseña son obligatorios'
      });
    }

    const emailNormalizado = String(usuario).trim().toLowerCase();

    const sql = `
      SELECT 
        id_usuario,
        nombre,
        email,
        password,
        rol,
        estado
      FROM usuarios
      WHERE email = ?
      LIMIT 1
    `;

    db.query(sql, [emailNormalizado], async (err, result) => {
      if (err) {
        console.error('Error consultando usuario:', err);
        return res.status(500).json({
          ok: false,
          message: 'Error consultando usuario'
        });
      }

      if (result.length === 0) {
        return res.status(401).json({
          ok: false,
          message: 'Credenciales incorrectas'
        });
      }

      const user = result[0];

      if (Number(user.estado) !== 1) {
        return res.status(403).json({
          ok: false,
          message: 'Usuario inactivo'
        });
      }

      const passwordValida = await bcrypt.compare(password, user.password);

      if (!passwordValida) {
        return res.status(401).json({
          ok: false,
          message: 'Credenciales incorrectas'
        });
      }

      const token = jwt.sign(
        {
          id_usuario: user.id_usuario,
          email: user.email,
          rol: user.rol
        },
        JWT_SECRET,
        {
          expiresIn: JWT_EXPIRES_IN
        }
      );

      return res.json({
        ok: true,
        message: 'Inicio de sesión correcto',
        token,
        usuario: {
          id_usuario: user.id_usuario,
          nombre: user.nombre,
          email: user.email,
          rol: user.rol
        }
      });
    });

  } catch (error) {
    console.error('Error general en login:', error);
    return res.status(500).json({
      ok: false,
      message: 'Error interno del servidor'
    });
  }
});


// VALIDAR TOKEN
router.get('/validate', (req, res) => {
  const authHeader = req.headers.authorization;

  if (!authHeader || !authHeader.startsWith('Bearer ')) {
    return res.status(401).json({
      ok: false,
      message: 'Token no enviado'
    });
  }

  const token = authHeader.split(' ')[1];

  try {
    const decoded = jwt.verify(token, JWT_SECRET);

    return res.json({
      ok: true,
      message: 'Token válido',
      usuario: decoded
    });

  } catch (error) {
    return res.status(401).json({
      ok: false,
      message: 'Token inválido o expirado'
    });
  }
});

module.exports = router;