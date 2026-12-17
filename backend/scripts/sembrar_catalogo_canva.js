// Carga en el catálogo público la "Colección muebles 2027" (Canva: 8 mesitas de noche y 6 escritorios) con
// fotos, medidas, precio sugerido al público y un modelo 3D por pieza (columna catalogo_productos.modelo_3d).
//
//   node scripts/sembrar_catalogo_canva.js <carpeta_imagenes>
//
// La carpeta trae <slug>_foto1.jpg, <slug>_foto2.jpg (opcional) y <slug>_medidas.jpg. Se copian a
// storage/catalogo y quedan servidas en /catalogo-media/. Si el producto ya existe (mismo slug) se actualiza.
// Requiere backend/migrations/20261217_catalogo.sql (tablas del catálogo + columna modelo_3d).
//
// Modelo 3D: medidas en cm. x = ancho (frente), y = alto, z = fondo (0 = atrás, valor máximo = frente).
//   { t: 'caja',  p: [x, y, z], s: [ancho, alto, fondo], m: material }     tablero o bloque
//   { t: 'cajon', p: [x, y, z], s: [ancho, alto, 1.8], fondo, m }        frente de cajón + caja (se abre)
//   colgado: true -> mueble flotante (se muestra sobre una pared)
// Materiales: roble, blanco, grafito, negro. Es una representación fiel a las medidas generales; los
// detalles finos (tiradores, cantos, herrajes) son aproximados.
const fs = require('fs');
const path = require('path');
require('dotenv').config({ path: path.join(__dirname, '..', '..', '.env') });
const db = require('../config/db');

const pool = db.promise();
const T = 1.8; // espesor del tablero (cm)
const r = (n) => Math.round(n * 10) / 10;

const caja = (x, y, z, w, h, d, m) => ({ t: 'caja', p: [r(x), r(y), r(z)], s: [r(w), r(h), r(d)], m });
const horiz = (x, y, z, w, d, m) => caja(x, y, z, w, T, d, m);
const vert = (x, y, z, h, d, m) => caja(x, y, z, T, h, d, m);
const fondo = (x, y, w, h, m) => caja(x, y, 0, w, h, 0.6, m);
const cajon = (x, y, w, h, zFrente, prof, m) => ({ t: 'cajon', p: [r(x), r(y), r(zFrente - T)], s: [r(w), r(h), T], fondo: r(prof), m });

// ---------- mesitas de noche ----------
function mesa01() { // 50 x 40 x 50,7: repisa abierta arriba, nicho a la izquierda, 2 cajones
  const W = 50, D = 40, H = 50.7, m = 'roble';
  return { piezas: [
    vert(0, 0, 0, H, D, m), vert(W - T, 0, 0, H, D, m), horiz(0, H - T, 0, W, D, m), horiz(T, 0, 0, W - 2 * T, D, m),
    fondo(T, T, W - 2 * T, H - 2 * T, m), horiz(T, 35, 0, W - 2 * T, D - 1, m), vert(16, T, 0, 35 - T, D - 1, m),
    cajon(16 + T + 0.2, 2.0, W - T - 16 - T - 0.4, 16.2, D, D - 4, m), cajon(16 + T + 0.2, 18.5, W - T - 16 - T - 0.4, 16.2, D, D - 4, m),
  ] };
}
function mesa02() { // 37 x 40 x 50,7: nicho arriba, 2 cajones, zócalo
  const W = 37, D = 40, H = 50.7, m = 'roble';
  return { piezas: [
    vert(0, 0, 0, H, D, m), vert(W - T, 0, 0, H, D, m), horiz(0, H - T, 0, W, D, m), horiz(T, 5, 0, W - 2 * T, D, m),
    caja(T, 0, D - 5, W - 2 * T, 5, T, m), fondo(T, 5, W - 2 * T, H - 5 - T, m), horiz(T, 37, 0, W - 2 * T, D - 1, m),
    cajon(T + 0.2, 7.0, W - 2 * T - 0.4, 14.8, D, D - 4, m), cajon(T + 0.2, 22.1, W - 2 * T - 0.4, 14.8, D, D - 4, m),
  ] };
}
function mesa03() { // 37,3 x 37 x 50,7: 2 cajones sobre base retranqueada y repisa flotante arriba
  const W = 37.3, D = 37, H = 50.7, m = 'roble';
  return { piezas: [
    caja(4, 0, 4, W - 8, 5, D - 8, m),
    vert(0, 5, 0, 33, D, m), vert(W - T, 5, 0, 33, D, m), horiz(0, 38, 0, W, D, m), horiz(T, 5, 0, W - 2 * T, D, m),
    fondo(T, 5 + T, W - 2 * T, 33 - T, m),
    cajon(T + 0.2, 7.0, W - 2 * T - 0.4, 15.2, D, D - 4, m), cajon(T + 0.2, 22.4, W - 2 * T - 0.4, 15.4, D, D - 4, m),
    vert(0, 38 + T, 0, H - 38 - 2 * T, D * 0.55, m), horiz(0, H - T, 0, 26, D * 0.55, m), vert(24, 38 + T, 4, H - 38 - 2 * T, 4, m),
  ] };
}
function mesa04() { // 50 x 35 x 50,6: costados blancos, cajón roble y repisa abierta abajo
  const W = 50, D = 35, H = 50.6;
  return { piezas: [
    vert(0, 0, 0, H, D, 'blanco'), vert(W - T, 0, 0, H, D, 'blanco'), horiz(T, H - T, 0, W - 2 * T, D, 'roble'),
    horiz(T, 31, 0, W - 2 * T, D, 'blanco'), horiz(T, 3, 0, W - 2 * T, D, 'blanco'), fondo(T, 31, W - 2 * T, H - 31 - T, 'blanco'),
    cajon(T + 0.2, 33.0, W - 2 * T - 0.4, 15.6, D, D - 4, 'roble'),
  ] };
}
function mesa05() { // 40 x 32,7 x 29 flotante: casco roble, 2 cajones blancos
  const W = 40, D = 32.7, H = 29, m = 'roble';
  return { colgado: true, piezas: [
    vert(0, 0, 0, H, D, m), vert(W - T, 0, 0, H, D, m), horiz(T, H - T, 0, W - 2 * T, D, m), horiz(T, 0, 0, W - 2 * T, D, m),
    fondo(T, T, W - 2 * T, H - 2 * T, m),
    cajon(T + 0.2, 2.0, W - 2 * T - 0.4, 12.4, D, D - 4, 'blanco'), cajon(T + 0.2, 14.6, W - 2 * T - 0.4, 12.4, D, D - 4, 'blanco'),
  ] };
}
function mesa06() { // 40 x 34 x 21 flotante: tapa tipo bandeja y un cajón blanco
  const W = 40, D = 34, H = 21, m = 'roble';
  return { colgado: true, piezas: [
    vert(0, 0, 0, H, D, m), vert(W - T, 0, 0, H, D, m), caja(T, H - 5, 0, W - 2 * T, 5, T, m),
    horiz(T, H - 5 - T, 0, W - 2 * T, D - T, m), horiz(T, 0, 0, W - 2 * T, D, m), fondo(T, T, W - 2 * T, H - 5 - 2 * T, m),
    cajon(T + 0.2, T + 0.2, W - 2 * T - 0.4, H - 5 - 3 * T - 0.4, D, D - 5, 'blanco'),
  ] };
}
function mesa07() { // 30 x 33,6 x 20 flotante en C: tapa, base, costado y cajón blanco
  const W = 30, D = 33.6, H = 20, m = 'roble';
  return { colgado: true, piezas: [
    vert(0, 0, 0, H, D, m), horiz(T, H - T, 0, W - T, D, m), horiz(T, 0, 0, W - T, D, m),
    cajon(T + 0.2, 9.0, W - T - 0.4, H - T - 9.2, D - 1, D - 6, 'blanco'),
  ] };
}
function mesa08() { // 35,6 x 33,5 x 29,5 flotante: caja con cajón y repisa superior
  const W = 35.6, D = 33.5, H = 29.5, m = 'roble';
  return { colgado: true, piezas: [
    vert(0, 0, 0, 20, D, m), vert(W - T, 0, 0, 20, D, m), horiz(0, 20, 0, W, D, m), horiz(T, 0, 0, W - 2 * T, D, m),
    fondo(T, T, W - 2 * T, 20 - T, m), cajon(T + 0.2, 0.4, W - 2 * T - 0.4, 19.2, D, D - 4, m),
    vert(0, 20 + T, 6, H - 20 - 2 * T, D - 12, m), horiz(0, H - T, 5, 24, D - 10, m), vert(20, 20 + T, 14, H - 20 - 2 * T, 6, m),
  ] };
}

// ---------- escritorios ----------
function escritorio01() { // en L: 140 x 93 x 70, superficie 140 x 50, mueble lateral de 58,5 de alto
  return { piezas: [
    horiz(0, 68.2, 0, 140, 50, 'roble'),
    caja(0, 0, 1, 4, 68.2, 9, 'blanco'), caja(0, 0, 40, 4, 68.2, 9, 'blanco'), caja(0, 0, 1, 4, 3, 48, 'roble'), caja(0, 63.2, 1, 4, 5, 48, 'blanco'),
    vert(50, 0, 0, 58.5, 47, 'blanco'), horiz(51.8, 29, 0, 43.2, 47, 'roble'), horiz(50, 56.7, 0, 45, 47, 'blanco'), horiz(51.8, 0, 0, 43.2, 47, 'blanco'),
    vert(95, 0, 0, 56.7, 93, 'blanco'), vert(138.2, 0, 0, 56.7, 93, 'blanco'), horiz(95, 56.7, 0, 45, 93, 'roble'), horiz(96.8, 0, 0, 41.4, 93, 'blanco'),
    cajon(97, 29.3, 41, 27, 93, 40, 'roble'), caja(97, 1.9, 91.2, 41, 27, T, 'roble'),
  ] };
}
function escritorio02() { // grafito: 140 x 50 x 72, torre-biblioteca hasta 120 sobre cajonera de 47,6
  const m = 'grafito';
  return { piezas: [
    vert(0, 1.5, 0, 46.1, 50, m), vert(38.2, 1.5, 0, 46.1, 50, m), horiz(0, 45.8, 0, 40, 50, m), horiz(T, 1.5, 0, 36.4, 50, m),
    cajon(2, 3.4, 36, 20.8, 50, 44, m), cajon(2, 24.6, 36, 20.8, 50, 44, m),
    caja(0, 47.6, 0, 40, 72.4, T, m), vert(0, 47.6, 0, 72.4, 25, m), vert(30, 47.6, 0, 16.4, 25, m),
    horiz(T, 64, 0, 28.2, 25, m), horiz(T, 82, 0, 24, 25, m), horiz(T, 100, 0, 30, 25, m), horiz(0, 118.2, 0, 24, 25, m),
    horiz(40, 70.2, 0, 100, 50, m), vert(138.2, 0, 0, 70.2, 50, m), caja(40, 40, 46, 98.2, 28, T, m),
  ] };
}
function escritorio03() { // 140 x 55 x 92: biblioteca a la izquierda, superficie blanca, cajonera y repisa alta
  return { piezas: [
    vert(0, 0, 0, 70.2, 55, 'roble'), vert(38.2, 0, 0, 70.2, 55, 'blanco'),
    horiz(T, 0, 0, 36.4, 55, 'roble'), horiz(T, 17.5, 0, 36.4, 55, 'roble'), horiz(T, 35, 0, 36.4, 55, 'roble'), horiz(T, 52.5, 0, 36.4, 55, 'roble'),
    horiz(0, 70.2, 0, 100, 55, 'blanco'), vert(98.2, 0, 0, 70.2, 55, 'blanco'),
    vert(100, 0, 0, 48.2, 40, 'blanco'), vert(138.2, 0, 0, 48.2, 40, 'blanco'), horiz(100, 48.2, 0, 40, 40, 'blanco'),
    cajon(102, 1.0, 36, 23, 40, 34, 'roble'), cajon(102, 24.4, 36, 23, 40, 34, 'roble'),
    horiz(0, 90.2, 0, 100, 20, 'roble'), vert(0, 72, 0, 18.2, 20, 'roble'), vert(98.2, 72, 0, 18.2, 20, 'roble'),
    vert(26, 72, 0, 18.2, 20, 'roble'), vert(72, 72, 0, 18.2, 20, 'roble'),
  ] };
}
function escritorio04() { // 120 x 60 x 73: tapa roble y patas blancas tipo marco
  const pata = (x) => [caja(x, 0, 3, 7, 71.2, 7, 'blanco'), caja(x, 0, 50, 7, 71.2, 7, 'blanco'), caja(x, 0, 3, 7, 5, 54, 'blanco'), caja(x, 66.2, 3, 7, 5, 54, 'blanco')];
  return { piezas: [horiz(0, 71.2, 0, 120, 60, 'roble'), ...pata(5), ...pata(108)] };
}
function escritorio05() { // 140 x 55 x 87: cajonera roble con frentes negros, repisas negras y repisa alta negra
  return { piezas: [
    vert(0, 0, 0, 58.2, 55, 'roble'), vert(38.2, 0, 0, 58.2, 55, 'roble'), horiz(0, 58.2, 0, 40, 55, 'roble'), horiz(T, 2, 0, 36.4, 55, 'roble'),
    caja(T, 0, 52, 36.4, 2, T, 'roble'), cajon(2, 2.3, 36, 27.6, 55, 50, 'negro'), cajon(2, 30.2, 36, 27.6, 55, 50, 'negro'),
    horiz(40, 70.2, 0, 100, 41, 'roble'), vert(100, 0, 0, 70.2, 41, 'roble'),
    horiz(101.8, 2, 0, 36, 30, 'negro'), horiz(101.8, 24, 0, 36, 30, 'negro'), horiz(101.8, 46, 0, 36, 30, 'negro'),
    horiz(4, 85.2, 0, 96, 15, 'negro'), vert(4, 60, 0, 25.2, 15, 'negro'), vert(40, 72, 0, 13.2, 15, 'negro'), vert(98.2, 72, 0, 13.2, 15, 'negro'),
  ] };
}
function escritorio06() { // grafito 130 x 60 x 75: estantería de 3 espacios y 2 repisas exteriores
  const m = 'grafito';
  return { piezas: [
    horiz(0, 73.2, 0, 130, 60, m), vert(0, 0, 0, 73.2, 60, m), vert(38.2, 0, 0, 73.2, 60, m),
    horiz(T, 0, 0, 36.4, 60, m), horiz(T, 24.1, 0, 36.4, 60, m), horiz(T, 48.2, 0, 36.4, 60, m),
    vert(108.2, 0, 0, 73.2, 60, m), horiz(110, 20, 15, 20, 30, m), horiz(110, 46, 15, 20, 30, m), caja(40, 40, 57, 68.2, 30, T, m),
  ] };
}

const MESA = 'Mesitas de noche';
const ESCR = 'Escritorios';
const PRODUCTOS = [
  { slug: 'mesa-01', nombre: 'Mesa de noche 01', cat: MESA, precio: 300000, a: 50, f: 40, h: 50.7, color: 'Roble natural', destacado: 1, modelo: mesa01,
    corta: 'Mesa de noche con repisa abierta, nicho lateral para libros y dos cajones.',
    desc: 'Repisa superior para el celular o un libro, un nicho vertical para revistas y dos cajones amplios. Medidas generales: 50 cm de frente, 40 cm de fondo y 50,7 cm de alto.' },
  { slug: 'mesa-02', nombre: 'Mesa de noche 02', cat: MESA, precio: 220000, a: 37, f: 40, h: 50.7, color: 'Roble natural', modelo: mesa02,
    corta: 'Compacta, con nicho abierto arriba y dos cajones sobre zócalo.',
    desc: 'Formato estrecho para espacios pequeños: un nicho superior y dos cajones de buena capacidad sobre un zócalo retranqueado. 37 × 40 × 50,7 cm.' },
  { slug: 'mesa-03', nombre: 'Mesa de noche 03', cat: MESA, precio: 250000, a: 37.3, f: 37, h: 50.7, color: 'Roble natural', destacado: 1, modelo: mesa03,
    corta: 'Dos cajones y una repisa flotante superior que le da un aire ligero.',
    desc: 'Cuerpo de dos cajones sobre base retranqueada y una repisa superior en voladizo. 37,3 × 37 × 50,7 cm.' },
  { slug: 'mesa-04', nombre: 'Mesa de noche 04', cat: MESA, precio: 210000, a: 50, f: 35, h: 50.6, color: 'Blanco y roble', modelo: mesa04,
    corta: 'Estructura blanca con cajón en roble y repisa inferior abierta.',
    desc: 'Costados blancos que enmarcan un cajón en roble y una repisa baja para canastas o libros. 50 × 35 × 50,6 cm.' },
  { slug: 'mesa-05', nombre: 'Mesa de noche flotante 05', cat: MESA, precio: 230000, a: 40, f: 32.7, h: 29, color: 'Roble y blanco', modelo: mesa05,
    corta: 'Flotante, de pared, con dos cajones blancos.',
    desc: 'Se fija a la pared y deja el piso libre. Casco en roble y dos cajones blancos. 40 × 32,7 × 29 cm.' },
  { slug: 'mesa-06', nombre: 'Mesa de noche flotante 06', cat: MESA, precio: 200000, a: 40, f: 34, h: 21, color: 'Roble y blanco', modelo: mesa06,
    corta: 'Flotante y delgada, con tapa tipo bandeja y un cajón.',
    desc: 'Perfil bajo de 21 cm, tapa con borde tipo bandeja y un cajón blanco. 40 × 34 × 21 cm.' },
  { slug: 'mesa-07', nombre: 'Mesa de noche flotante 07', cat: MESA, precio: 170000, a: 30, f: 33.6, h: 20, color: 'Roble y blanco', modelo: mesa07,
    corta: 'Flotante en forma de C con cajón suspendido.',
    desc: 'Diseño en C: tapa, base y costado en roble con un cajón blanco suspendido bajo la tapa. 30 × 33,6 × 20 cm.' },
  { slug: 'mesa-08', nombre: 'Mesa de noche flotante 08', cat: MESA, precio: 200000, a: 35.6, f: 33.5, h: 29.5, color: 'Roble natural', modelo: mesa08,
    corta: 'Flotante con cajón y repisa superior desplazada.',
    desc: 'Caja con cajón y una repisa superior desplazada que crea un segundo nivel. 35,6 × 33,5 × 29,5 cm.' },
  { slug: 'escritorio-01', nombre: 'Escritorio en L 01', cat: ESCR, precio: 450000, a: 140, f: 93, h: 70, color: 'Roble y blanco', modelo: escritorio01,
    corta: 'Escritorio en L con mueble lateral de cajón, puerta abatible y repisa abierta.',
    desc: 'Superficie de trabajo de 140 × 50 cm a 70 cm de alto, pata tipo marco y un mueble lateral de 58,5 cm con cajón, puerta abatible y repisa. Fondo total del conjunto: 93 cm.' },
  { slug: 'escritorio-02', nombre: 'Escritorio con biblioteca 02', cat: ESCR, precio: 470000, a: 140, f: 50, h: 120, color: 'Grafito', modelo: escritorio02,
    corta: 'En grafito, con torre-biblioteca escalonada sobre cajonera de dos cajones.',
    desc: 'Superficie de 140 × 50 cm a 72 cm de alto. A la izquierda, una cajonera de 47,6 cm con dos cajones y encima una biblioteca escalonada hasta 120 cm.' },
  { slug: 'escritorio-03', nombre: 'Escritorio con repisa alta 03', cat: ESCR, precio: 490000, a: 140, f: 55, h: 92, color: 'Blanco y roble', destacado: 1, modelo: escritorio03,
    corta: 'Biblioteca lateral, cajonera de dos cajones y repisa superior para libros.',
    desc: 'Superficie blanca de 100 cm a 72 cm de alto, biblioteca abierta de cuatro niveles, cajonera de 40 × 50 cm y repisa alta hasta 92 cm. Ancho total 140 cm, fondo 55 cm.' },
  { slug: 'escritorio-04', nombre: 'Escritorio minimalista 04', cat: ESCR, precio: 320000, a: 120, f: 60, h: 73, color: 'Roble y blanco', modelo: escritorio04,
    corta: 'Tapa en roble de 120 × 60 cm sobre patas blancas tipo marco.',
    desc: 'Líneas simples y gran superficie: 120 × 60 cm a 73 cm de alto, con patas tipo marco que dan estabilidad.' },
  { slug: 'escritorio-05', nombre: 'Escritorio gamer 05', cat: ESCR, precio: 480000, a: 140, f: 55, h: 87, color: 'Roble y negro', destacado: 1, modelo: escritorio05,
    corta: 'Cajonera con frentes negros, repisas laterales y elevador de monitor.',
    desc: 'Cajonera de 60 cm con dos cajones, superficie de 100 × 41 cm a 72 cm, tres repisas laterales negras y repisa alta para monitor hasta 87 cm. Ancho total 140 cm.' },
  { slug: 'escritorio-06', nombre: 'Escritorio con estantería 06', cat: ESCR, precio: 350000, a: 130, f: 60, h: 75, color: 'Grafito', modelo: escritorio06,
    corta: 'En grafito, con estantería de tres espacios y repisas exteriores.',
    desc: 'Superficie de 130 × 60 cm a 75 cm de alto, estantería lateral de tres espacios de 22,3 cm y dos repisas exteriores en el costado derecho.' },
];

async function asegurarCategoria(nombre, slug, descripcion, orden) {
  const [rows] = await pool.query('SELECT id_categoria FROM catalogo_categorias WHERE slug = ? LIMIT 1', [slug]);
  if (rows.length) return Number(rows[0].id_categoria);
  const [res] = await pool.query(
    'INSERT INTO catalogo_categorias (nombre, slug, descripcion, activa, orden) VALUES (?, ?, ?, 1, ?)',
    [nombre, slug, descripcion, orden]
  );
  return Number(res.insertId);
}

async function main() {
  const carpeta = process.argv[2];
  if (!carpeta || !fs.existsSync(carpeta)) {
    console.error('Uso: node scripts/sembrar_catalogo_canva.js <carpeta_imagenes>');
    process.exit(1);
  }
  const destino = path.join(__dirname, '..', 'storage', 'catalogo');
  fs.mkdirSync(destino, { recursive: true });

  const categorias = {
    [MESA]: await asegurarCategoria(MESA, 'mesitas-de-noche', 'Mesas de noche de piso y flotantes para cada habitación.', 10),
    [ESCR]: await asegurarCategoria(ESCR, 'escritorios', 'Escritorios para estudio, oficina en casa y gaming.', 20),
  };

  for (const p of PRODUCTOS) {
    const imagenes = [];
    for (const parte of ['foto1', 'foto2', 'medidas']) {
      const origen = path.join(carpeta, `${p.slug}_${parte}.jpg`);
      if (!fs.existsSync(origen)) continue;
      const nombreArchivo = `canva2027_${p.slug}_${parte}.jpg`;
      fs.copyFileSync(origen, path.join(destino, nombreArchivo));
      imagenes.push(`/catalogo-media/${nombreArchivo}`);
    }
    const modelo = JSON.stringify({ version: 1, unidades: 'cm', ...p.modelo() });
    const valores = [categorias[p.cat], p.nombre, p.corta, p.desc, p.precio, p.a, p.h, p.f, p.color, p.destacado ? 1 : 0, modelo];

    const [existe] = await pool.query('SELECT id_producto_catalogo FROM catalogo_productos WHERE slug = ? LIMIT 1', [p.slug]);
    let id;
    if (existe.length) {
      id = Number(existe[0].id_producto_catalogo);
      await pool.query(
        `UPDATE catalogo_productos SET id_categoria = ?, nombre = ?, descripcion_corta = ?, descripcion = ?, precio_actual = ?,
           ancho_cm = ?, alto_cm = ?, profundidad_cm = ?, color = ?, destacado = ?, modelo_3d = ?,
           tipo_venta = 'SOBRE_PEDIDO', publicado = 1, nuevo = 1, actualizado_en = CURRENT_TIMESTAMP
         WHERE id_producto_catalogo = ?`,
        [...valores, id]
      );
    } else {
      const [res] = await pool.query(
        `INSERT INTO catalogo_productos
           (id_categoria, nombre, descripcion_corta, descripcion, precio_actual, ancho_cm, alto_cm, profundidad_cm, color,
            destacado, modelo_3d, slug, tipo_venta, publicado, nuevo)
         VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, 'SOBRE_PEDIDO', 1, 1)`,
        [...valores, p.slug]
      );
      id = Number(res.insertId);
    }

    await pool.query('DELETE FROM catalogo_producto_imagenes WHERE id_producto_catalogo = ?', [id]);
    for (let i = 0; i < imagenes.length; i += 1) {
      await pool.query(
        'INSERT INTO catalogo_producto_imagenes (id_producto_catalogo, url_imagen, texto_alt, orden, principal) VALUES (?, ?, ?, ?, ?)',
        [id, imagenes[i], `${p.nombre}${i === imagenes.length - 1 && imagenes[i].includes('medidas') ? ' · medidas' : ''}`, i, i === 0 ? 1 : 0]
      );
    }
    console.log(`${existe.length ? 'actualizado' : 'creado'}  ${p.slug.padEnd(14)} ${imagenes.length} imágenes · ${JSON.parse(modelo).piezas.length} piezas 3D`);
  }
  process.exit(0);
}

main().catch((error) => {
  console.error('No se pudo cargar el catálogo:', error.message);
  process.exit(2);
});
