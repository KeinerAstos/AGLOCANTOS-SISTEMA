const {
  parsePieceRows,
  parsePieceItems,
  parseMaterialAndThickness,
} = require('../services/sketchcutParser');

describe('SketchCut parser', () => {
  test('extrae medidas, cantidades y rotacion de texto consolidado', () => {
    const text = `
      Partes
      # Largo Ancho Cantidad Rotacion Nombre PA
      1. 350 100 1 No
      2. 770 350 3 No
      3. 850 350 1 Si
    `;

    expect(parsePieceRows(text)).toEqual([
      {
        numero_pieza: 1,
        largo: 350,
        ancho: 100,
        cantidad: 1,
        rotacion: 'NO',
        nombre: '',
      },
      {
        numero_pieza: 2,
        largo: 770,
        ancho: 350,
        cantidad: 3,
        rotacion: 'NO',
        nombre: '',
      },
      {
        numero_pieza: 3,
        largo: 850,
        ancho: 350,
        cantidad: 1,
        rotacion: 'SI',
        nombre: '',
      },
    ]);
  });

  test('extrae una fila aunque las celdas tengan pequenas diferencias verticales', () => {
    const items = [
      { x: 46, y: 112, text: '1.' },
      { x: 95, y: 108, text: '350' },
      { x: 165, y: 108, text: '100' },
      { x: 243, y: 108, text: '1' },
      { x: 299, y: 114, text: 'No' },
    ];

    expect(parsePieceItems(items)).toEqual([
      {
        numero_pieza: 1,
        largo: 350,
        ancho: 100,
        cantidad: 1,
        rotacion: 'NO',
        nombre: '',
      },
    ]);
  });

  test('no usa Resultados como espesor cuando los campos estan vacios', () => {
    expect(
      parseMaterialAndThickness('Material: Espesor:\nResultados')
    ).toEqual({ material: '', thickness: '' });
  });
});
