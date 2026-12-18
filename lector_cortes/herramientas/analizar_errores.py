"""Qué falla el modelo en las hojas de prueba: por estilo, por tipo de error y por hoja."""
import sys
from pathlib import Path
sys.path.insert(0, str(Path(__file__).resolve().parent.parent))
import collections
import entrenar; import medir_prueba as m; from lector import leer

res = m.leer_prueba(leer.cargar_red())
est = collections.defaultdict(lambda: [0, 0])
tipo = collections.Counter()
hoja = collections.defaultdict(lambda: [0, 0])
malos = []
for a, e, l, r in res:
    t = r["texto"]
    ok = m.igual(t, e)
    s = entrenar.estilo(e)
    est[s][1] += 1; est[s][0] += ok
    h = a.split("_c")[0]
    hoja[h][1] += 1; hoja[h][0] += ok
    if not ok:
        malos.append((a, e, t, r["conf"]))
        en, tn = e.replace(",", "."), t.replace(",", ".")
        if entrenar.estilo(t) != s:
            tipo["estilo/separador"] += 1
        elif len(en) != len(tn):
            tipo["faltan/sobran caracteres"] += 1
        else:
            tipo["cambia un dígito"] += 1
print("por estilo:", {k: f"{v[0]}/{v[1]}" for k, v in sorted(est.items())})
print("tipo de error:", dict(tipo))
print("por hoja (peores):", sorted(((f"{v[0]}/{v[1]}", k) for k, v in hoja.items()), key=lambda x: int(x[0].split('/')[0]) / int(x[0].split('/')[1]))[:10])
print()
for a, e, t, c in malos[:60]:
    print(f"  {a}: esperado {e:18s} leyó {t:18s} (seg. {c:.2f})")
