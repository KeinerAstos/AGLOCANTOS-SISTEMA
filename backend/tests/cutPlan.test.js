const { buildCutPlan } = require('../services/cutPlan');
const { optimizeCutPlan } = require('../services/cutOptimizer');

const proyecto = { margin: 10, usableWidth: 2420, usableHeight: 1810, kerf: 3.2 };
const pieza = (x, y, width, height) => ({ x, y, width, height });

describe('plan de cortes (guillotina)', () => {
  test('dos piezas lado a lado son cortables y generan cortes numerados', () => {
    const plan = buildCutPlan({ placements: [pieza(10, 10, 1000, 1810), pieza(1013.2, 10, 1000, 1810)] }, proyecto);
    expect(plan.guillotine).toBe(true);
    expect(plan.steps.length).toBeGreaterThan(0);
    expect(plan.steps.map((s) => s.n)).toEqual(plan.steps.map((_, i) => i + 1));
  });

  test('una distribución en molino (pinwheel) no es guillotina', () => {
    const molino = [pieza(10, 10, 1500, 600), pieza(1510, 10, 920, 1200), pieza(930, 1210, 1500, 610), pieza(10, 610, 920, 1200)];
    expect(buildCutPlan({ placements: molino }, proyecto).guillotine).toBe(false);
  });

  test('el optimizador entrega siempre láminas cortables con plan de cortes', () => {
    const piezas = Array.from({ length: 12 }, (_, i) => ({ codigo_pieza: `P${i}`, descripcion: 'x', largo_mm: 300 + i * 90, ancho_mm: 120 + i * 35, cantidad: 2, rotar: true, veta: 'LIBRE' }));
    const r = optimizeCutPlan(piezas, { lamina_largo_mm: 2440, lamina_ancho_mm: 1830, kerf_mm: 3.2, margen_mm: 10 });
    expect(r.best.summary.rejectedCount).toBe(0);
    expect(r.best.boards.every((b) => b.cutPlan && b.cutPlan.guillotine)).toBe(true);
  });
});
