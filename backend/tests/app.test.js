// tests/app.test.js
// Pruebas unitarias básicas – api-nodejs
// Actividad Evaluable 6 – IS0270

describe('Utilidades de autenticación', () => {

  test('genera un token JWT con los datos correctos', () => {
    const jwt = require('jsonwebtoken');
    const payload = { id: 1, email: 'test@correo.com' };
    const secret  = 'secreto_de_prueba';
    const token   = jwt.sign(payload, secret, { expiresIn: '1h' });

    expect(typeof token).toBe('string');
    expect(token.split('.')).toHaveLength(3);
  });

  test('verifica un token JWT válido', () => {
    const jwt = require('jsonwebtoken');
    const payload = { id: 1, rol: 'admin' };
    const secret  = 'secreto_de_prueba';
    const token   = jwt.sign(payload, secret);
    const decoded = jwt.verify(token, secret);

    expect(decoded.id).toBe(1);
    expect(decoded.rol).toBe('admin');
  });

  test('encripta una contraseña con bcryptjs', async () => {
    const bcrypt = require('bcryptjs');
    const password = 'MiClave123';
    const hash     = await bcrypt.hash(password, 10);

    expect(hash).not.toBe(password);
    expect(hash.length).toBeGreaterThan(20);
  });

  test('valida correctamente una contraseña encriptada', async () => {
    const bcrypt   = require('bcryptjs');
    const password = 'MiClave123';
    const hash     = await bcrypt.hash(password, 10);
    const valida   = await bcrypt.compare(password, hash);
    const invalida = await bcrypt.compare('OtraClave', hash);

    expect(valida).toBe(true);
    expect(invalida).toBe(false);
  });

});