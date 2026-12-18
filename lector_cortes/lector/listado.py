"""Lista editable (.txt) de lo que el programa leyó en cada foto, para corregirla a mano.

  Se crea sola: python lote.py fotos   ->  salida/<foto>.txt     (y python leer.py foto.jpg -> <foto>.txt)
  Se edita con el Bloc de notas: cambia números, borra los renglones que sobren, agrega los que falten.
  Se vuelve a aplicar:  python importar_txt.py            (todas las listas que editaste)
                        python importar_txt.py hoja12      (solo una)
Cada línea:  seccion | cantidad | largo | ancho | largo1 largo2 ancho1 ancho2 | nota | revisar | clave (no la borres ni la cambies)
  - seccion: cortes, fondos o nota.   - cantos: 1 = tiene canto, 0 = no (largo1 arriba, largo2 abajo, ancho1 izquierda, ancho2 derecha).
  - revisar: lo que el programa dudó; déjalo como está o bórralo si ya lo verificaste.
"""
import csv
import sys
from pathlib import Path

COLUMNAS = ["hoja", "seccion", "cantidad", "largo", "ancho", "largo1", "largo2", "ancho1", "ancho2", "nota", "revisar"]
SALIDA = Path("salida")


def encabezado(hoja):
    return (f"# {hoja}: edita lo que esté mal (números, cantos, notas), borra renglones que sobren o agrega los que falten.\n"
            "# Guarda el archivo y ejecuta:  python importar_txt.py " + hoja + "\n"
            "# seccion | cantidad | largo | ancho | largo1 largo2 ancho1 ancho2 (1=canto) | nota | revisar | clave\n"
            "# La última columna (clave) une cada línea con su recorte: NO la borres. Lo que corrijas aquí también le enseña al modelo.\n")


def escribir_txt(ruta, hoja, filas):
    lineas = [encabezado(hoja)]
    for f in filas:
        seccion, cant, largo, ancho = f[1], f[2], f[3], f[4]
        cantos = " ".join(str(int(v)) for v in f[5:9])
        clave = f"{f[11]}~{cant}/{largo}/{ancho}" if len(f) > 11 and f[11] else ""
        lineas.append(f"{seccion} | {cant} | {largo} | {ancho} | {cantos} | {f[9]} | {f[10]} | {clave}")
    Path(ruta).write_text("\n".join(lineas) + "\n", encoding="utf-8")


def _num(v, campo, n, minimo, maximo):
    v = v.strip().replace(".", ",")
    if v == "":
        return v
    try:
        x = float(v.replace(",", "."))
    except ValueError:
        raise ValueError(f"línea {n}: {campo} '{v}' no es un número")
    if not minimo <= x <= maximo:
        raise ValueError(f"línea {n}: {campo} {v} fuera de rango ({minimo}-{maximo})")
    return v


def leer_txt(ruta, hoja):
    filas = []
    for n, linea in enumerate(Path(ruta).read_text(encoding="utf-8-sig").splitlines(), 1):
        if not linea.strip() or linea.lstrip().startswith("#"):
            continue
        p = [x.strip() for x in linea.split("|")]
        if len(p) < 5:
            raise ValueError(f"línea {n}: faltan campos (deben ser 8 separados por |; la última es la clave): {linea}")
        p += [""] * (8 - len(p))
        seccion = p[0].lower() or "cortes"
        if seccion not in ("cortes", "fondos", "nota"):
            raise ValueError(f"línea {n}: la sección debe ser cortes, fondos o nota, no '{p[0]}'")
        cantos = p[4].replace(",", " ").split()
        if len(cantos) != 4 or any(c not in ("0", "1") for c in cantos):
            raise ValueError(f"línea {n}: los cantos deben ser 4 valores 0/1, por ejemplo: 1 0 0 0")
        cant = _num(p[1], "cantidad", n, 1, 99)
        largo = _num(p[2], "largo", n, 1, 250)
        ancho = _num(p[3], "ancho", n, 1, 250)
        filas.append([hoja, seccion, cant, largo, ancho, *cantos, p[5], p[6], p[7]])
    return filas


def _norm(v):
    return v.strip().replace(".", ",")


def importar(hoja):
    """Aplica la lista editada. Devuelve (renglones, corregidos por la persona, enseñados al modelo)."""
    txt, csv_ = SALIDA / f"{hoja}.txt", SALIDA / f"{hoja}.csv"
    nuevas = leer_txt(txt, hoja)
    viejas = []
    if csv_.exists():
        with open(csv_, encoding="utf-8-sig") as f:
            viejas = list(csv.reader(f, delimiter=";"))[1:]
    sin_revisar = {tuple(v[:10]): v[10] for v in viejas}
    cambiadas = 0
    for f in nuevas:                       # una línea que ya no es igual a la original queda como verificada por una persona
        if sin_revisar.get(tuple(f[:10])) is None:
            f[10] = ""
            cambiadas += 1
    with open(csv_, "w", newline="", encoding="utf-8-sig") as fh:
        w = csv.writer(fh, delimiter=";")
        w.writerow(COLUMNAS)
        w.writerows(f[:11] for f in nuevas)
    return len(nuevas), cambiadas, enseñar(nuevas)


def reconstruir(etiqueta, cant, largo, ancho):
    """La etiqueta de entrenamiento con los números nuevos, conservando el estilo con que se escribió (2=.., 2).., ..>1)."""
    from lector import formato
    cant, largo, ancho = (_norm(x).replace(",", ".") for x in (cant, largo, ancho))
    m = formato.CANT_PRIMERO.match(etiqueta)
    if m and cant:
        nueva = f"{cant}{etiqueta[len(m.group(1))]}{largo}x{ancho}"
    elif formato.CANT_DE.match(etiqueta) and cant:
        nueva = f"{cant}de{largo}x{ancho}"
    elif formato.CANT_AL_FINAL.match(etiqueta) and cant:
        m = formato.CANT_AL_FINAL.match(etiqueta)
        nueva = f"{largo}x{ancho}{etiqueta[-len(m.group(3)) - 1]}{cant}"
    elif formato.SIN_CANTIDAD.match(etiqueta) and not cant:
        nueva = f"{largo}x{ancho}"
    else:
        return None                        # cambió la estructura (agregó o quitó la cantidad): no hay cómo saber el estilo escrito
    if "," in etiqueta:
        nueva = nueva.replace(".", ",")
    return nueva if formato.valido(nueva) else None


def enseñar(filas, datos="datos"):
    """Las correcciones hechas en la lista pasan a ser etiquetas revisadas de sus recortes (con eso el modelo aprende).
    Solo se usan las líneas que la persona cambió; las que dejó igual no se consideran verificadas."""
    datos = Path(datos)

    def leer_csv(ruta):
        if not ruta.exists():
            return []
        with open(ruta, encoding="utf-8-sig") as f:
            return [r for r in csv.reader(f, delimiter=";") if r]

    etiquetas = leer_csv(datos / "etiquetas.csv")
    por_arch = {r[0]: r for r in etiquetas}
    cantos = {r[0]: r for r in leer_csv(datos / "cantos.csv")}
    notas = {r[0]: r for r in leer_csv(datos / "notas.csv")}
    rev = datos / "revisadas.txt"
    revisadas = set(rev.read_text(encoding="utf-8").split()) if rev.exists() else set()
    ensenadas = 0
    for f in filas:
        if "~" not in f[11]:
            continue
        arch, orig = f[11].split("~", 1)
        arch += ".png"
        if arch not in por_arch:
            continue
        cantos[arch] = [arch, *f[5:9]]
        if f[9]:
            notas[arch] = [arch, f[9]]
        o = orig.split("/")
        cambio = len(o) == 3 and tuple(_norm(x) for x in o) != (_norm(f[2]), _norm(f[3]), _norm(f[4]))
        if f[1] == "fondos":
            nueva = "fondos"
        elif f[1] == "cortes" and cambio:
            nueva = reconstruir(por_arch[arch][1], f[2], f[3], f[4])
        else:
            continue
        if nueva and nueva != por_arch[arch][1] or (nueva and arch not in revisadas):
            por_arch[arch][1] = nueva
            revisadas.add(arch)
            ensenadas += 1
    with open(datos / "etiquetas.csv", "w", newline="", encoding="utf-8-sig") as fh:
        csv.writer(fh, delimiter=";").writerows(etiquetas)
    with open(datos / "cantos.csv", "w", newline="", encoding="utf-8-sig") as fh:
        csv.writer(fh, delimiter=";").writerows(cantos.values())
    with open(datos / "notas.csv", "w", newline="", encoding="utf-8-sig") as fh:
        csv.writer(fh, delimiter=";").writerows(notas.values())
    rev.write_text("\n".join(sorted(revisadas)), encoding="utf-8")
    return ensenadas


def juntar():
    todas = []
    for f in sorted(SALIDA.glob("*.csv")):
        with open(f, encoding="utf-8-sig") as fh:
            todas += list(csv.reader(fh, delimiter=";"))[1:]
    with open("resultado.csv", "w", newline="", encoding="utf-8-sig") as fh:
        w = csv.writer(fh, delimiter=";")
        w.writerow(COLUMNAS)
        w.writerows(todas)
    return len(todas)
