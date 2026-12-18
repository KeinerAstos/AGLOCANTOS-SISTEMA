"""Entrena el lector. En CPU tarda un buen rato; guarda el avance en lector.pt.

  python entrenar.py                   desde cero, con datos sintéticos
  python entrenar.py --reales datos/   afina con tus renglones corregidos
"""
import argparse, csv, os, random, re, shutil, time
from pathlib import Path

import cv2
import numpy as np
import torch
from torch import nn

from lector.decodificar import leer_renglon
from lector.formato import valido
from lector import modelo
from lector.modelo import ALFABETO, ALTO, ANCHO, Lector, decodificar
from lector.sintetico import renglon


def estilo(t):
    """Forma de escribir el renglón (separador y lugar de la cantidad): sirve para que ningún estilo domine el entrenamiento."""
    if t == "fondos":
        return "fondos"
    if t.startswith("x") or t.endswith("x"):
        return "fragmento"
    if "de" in t:
        return "de"
    m = re.match(r"^\d{1,2}([=)\- ])", t)
    if m and re.match(r"^\d{1,2}[=)\- ][\d.,]+x", t):
        return "ini" + m.group(1)
    m = re.search(r"x[\d.,]+([=>\- ])\d{1,2}$", t)
    return "fin" + m.group(1) if m else "sin"


class Datos(torch.utils.data.IterableDataset):
    def __init__(self, reales=()):
        self.reales = list(reales)
        self.grupos = {}
        for r in self.reales:
            self.grupos.setdefault(estilo(r[1]), []).append(r)
        self.claves = list(self.grupos)
        self.pesos = [len(self.grupos[k]) ** .5 for k in self.claves]       # raíz cuadrada: los raros pesan más, los comunes siguen pesando más

    def __iter__(self):
        info = torch.utils.data.get_worker_info()
        semilla = (info.seed if info else 0) % 2**32
        random.seed(semilla)
        np.random.seed(semilla)
        cv2.setNumThreads(1)
        while True:
            if self.reales and random.random() < .5:
                img, texto = random.choice(self.grupos[random.choices(self.claves, self.pesos)[0]])
                M = np.float32([[random.uniform(.93, 1.07), random.uniform(-.1, .1), random.uniform(-8, 8)],
                                [0, random.uniform(.92, 1.08), random.uniform(-3, 3)]])
                img = cv2.warpAffine(img, M, (ANCHO, ALTO))
                r = random.random()
                if r < .25:                              # trazo más grueso o más fino, y distinto brillo
                    img = cv2.dilate(img, np.ones((2, 2), np.uint8))
                elif r < .45:
                    img = cv2.erode(img, np.ones((2, 2), np.uint8))
                img = np.clip(img.astype(np.float32) * random.uniform(.75, 1.2), 0, 255).astype(np.uint8)
            else:
                img, texto = renglon()
            yield img, texto


def juntar(lote):
    x = torch.from_numpy(np.stack([i for i, _ in lote])).float().div_(255).unsqueeze(1)
    y = torch.tensor([ALFABETO.index(c) + 1 for _, t in lote for c in t])
    return x, y, torch.tensor([len(t) for _, t in lote]), [t for _, t in lote]


def cargar_reales(carpeta, validar=0.0):
    """carpeta/etiquetas.csv con columnas archivo;texto  (ej. r01.png;2)240x66)
    Solo usa los renglones ya revisados (datos/revisadas.txt) si ese archivo existe.
    Con validar>0 aparta esa fracción de HOJAS enteras (no renglones sueltos) para medir."""
    carpeta = Path(carpeta)
    rev = carpeta / "revisadas.txt"
    ok = set(rev.read_text(encoding="utf-8").split()) if rev.exists() else None
    with open(carpeta / "etiquetas.csv", encoding="utf-8-sig") as f:
        filas = [(a, t) for a, t in csv.reader(f, delimiter=";")
                 if t and set(t) <= set(ALFABETO) and valido(t) and (ok is None or a in ok)]
    hojas = sorted({a.rsplit("_c", 1)[0] for a, _ in filas})
    random.Random(0).shuffle(hojas)
    val = set(hojas[:max(1, round(len(hojas) * validar))]) if validar and len(hojas) > 1 else set()
    def leer(a, t):
        nitido = carpeta / "hr" / a                         # versión en la resolución actual, si se pudo recuperar
        im = cv2.imread(str(nitido if nitido.exists() else carpeta / a), cv2.IMREAD_GRAYSCALE)
        if im.shape != (ALTO, ANCHO):                      # recortes guardados con otra resolución
            im = cv2.resize(im, (ANCHO, ALTO), interpolation=cv2.INTER_CUBIC)
        return im, t
    return ([leer(a, t) for a, t in filas if a.rsplit("_c", 1)[0] not in val],
            [leer(a, t) for a, t in filas if a.rsplit("_c", 1)[0] in val])


def medir(red, validacion, con_reglas=False):
    """Fracción de renglones leídos exactos. con_reglas=True obliga a que la lectura sea un renglón válido."""
    red.eval()
    dev = next(red.parameters()).device
    ok, malos = 0, []
    with torch.no_grad():
        for i in range(0, len(validacion), 64):
            lote = validacion[i:i + 64]
            x = torch.from_numpy(np.stack([im for im, _ in lote])).float().div(255).unsqueeze(1)
            logits = red(x.to(dev)).cpu()
            if con_reglas:
                leidos = [leer_renglon(lp)["texto"] for lp in logits.log_softmax(2).numpy()]
            else:
                leidos = [r for r, _ in decodificar(logits)]
            for (_, t), r in zip(lote, leidos):
                ok += r == t
                if r != t and len(malos) < 8:
                    malos.append((t, r))
    return ok / max(1, len(validacion)), malos


ALFABETO_VIEJO = "0123456789.,x=)>fonds"      # alfabeto del modelo lector_base.pt


def cargar_desde(red, ruta):
    """Abre un modelo entrenado con otro alfabeto: lo aprendido se conserva, las letras nuevas empiezan de cero."""
    nuevas = modelo.cargar_pesos(red, ruta)
    print(f"Arranca desde {ruta} (letras nuevas: {nuevas!r})", flush=True)


def trabajo(rank, N, a):
    """Un proceso de entrenamiento. Con N>1 los procesos se reparten el lote y promedian sus gradientes."""
    torch.set_num_threads(a.hilos)
    torch.manual_seed(0)
    red = Lector()
    reales, validacion = [], []
    if a.desde:
        cargar_desde(red, a.desde)
    elif a.reales or a.continuar:
        modelo.cargar_pesos(red, "lector.pt")
    # GPU (NVIDIA/CUDA) si hay y se entrena con un solo proceso; si no, CPU como siempre
    dev = torch.device("cuda" if (N == 1 and not a.cpu and torch.cuda.is_available()) else "cpu")
    red.to(dev)
    if rank == 0:
        print(f"Entrenando en: {dev}" + (f" ({torch.cuda.get_device_name(0)})" if dev.type == "cuda" else ""), flush=True)
    if a.reales:
        reales, validacion = cargar_reales(a.reales, a.validar or 0)
        if rank == 0:
            print(len(reales), "renglones reales para entrenar,", len(validacion), "para validar")
        if not reales:
            raise SystemExit("No hay renglones revisados: corre primero python revisar.py")
        if rank == 0:
            shutil.copy("lector.pt", "lector_respaldo.pt")
            print("Respaldo del modelo anterior: lector_respaldo.pt")
            if validacion:
                print(f"Precisión ANTES en hojas apartadas: {medir(red, validacion)[0]:.1%} "
                      f"(con reglas de formato: {medir(red, validacion, True)[0]:.1%})", flush=True)
    base = red                           # el modelo sin envolver (DDP), para medir y guardar
    if N > 1:
        import torch.distributed as dist
        from torch.nn.parallel import DistributedDataParallel as DDP
        dist.init_process_group("gloo", init_method=f"tcp://127.0.0.1:{a.puerto}", rank=rank, world_size=N)
        red = DDP(red)                       # pesos de rank 0 a todos; después promedia los gradientes en cada paso
    torch.manual_seed(1000 + rank)           # cada proceso ve imágenes distintas
    lr = 3e-4 if a.reales else (1.5e-3 if (a.continuar or a.desde) else 2.5e-3)
    opt = torch.optim.AdamW(red.parameters(), lr=lr)
    plan = torch.optim.lr_scheduler.OneCycleLR(opt, lr, total_steps=a.pasos, pct_start=.1)
    ctc = nn.CTCLoss(zero_infinity=True)
    lote = max(1, 48 // N)                   # el lote total sigue siendo 48
    lotes = torch.utils.data.DataLoader(Datos(reales), batch_size=lote, num_workers=a.workers,
                                        collate_fn=juntar, prefetch_factor=4, persistent_workers=True,
                                        pin_memory=dev.type == "cuda")
    inicio = time.time()
    for paso, (x, y, largos, textos) in enumerate(lotes, 1):
        red.train()
        x, y, largos = x.to(dev, non_blocking=True), y.to(dev), largos.to(dev)
        out = red(x)
        perdida = ctc(out.log_softmax(2).transpose(0, 1), y,
                      torch.full((len(largos),), out.shape[1], device=dev), largos)
        opt.zero_grad()
        perdida.backward()
        nn.utils.clip_grad_norm_(red.parameters(), 5)
        opt.step()
        plan.step()
        if rank == 0 and (paso % 200 == 0 or paso == a.pasos):
            base.eval()
            with torch.no_grad():
                bien = sum(t == r for (t, _), r in zip(decodificar(base(x).cpu()), textos))
            torch.save({k: v.cpu() for k, v in base.state_dict().items()}, "lector.pt")   # siempre en CPU
            print(f"paso {paso}  pérdida {perdida.item():.3f}  lote bien {bien}/{len(textos)}  "
                  f"{(time.time() - inicio) / 60:.1f} min", flush=True)
        if paso >= a.pasos:
            break
    if rank == 0 and a.reales and validacion:
        precision, _ = medir(base, validacion)
        precision_r, malos = medir(base, validacion, True)
        print(f"Precisión DESPUÉS en hojas apartadas: {precision:.1%}  (con reglas de formato: {precision_r:.1%})")
        for esperado, leido in malos:
            print(f"   dice {leido!r}, debía decir {esperado!r}")
    if N > 1:
        dist.barrier()
        dist.destroy_process_group()


if __name__ == "__main__":
    p = argparse.ArgumentParser()
    p.add_argument("--reales")
    p.add_argument("--continuar", action="store_true")
    p.add_argument("--desde", help="arrancar de un modelo ya entrenado (aunque tenga otro alfabeto): mucho más rápido que desde cero")
    p.add_argument("--procesos", type=int, default=1,
                   help="entrenar con varios procesos a la vez que se reparten el lote (aprovecha más núcleos)")
    p.add_argument("--hilos", type=int, help="hilos de cálculo por proceso (por defecto 4, o 2 con varios procesos)")
    p.add_argument("--workers", type=int, default=1,
                   help="procesos que generan las imágenes de entrenamiento, por cada proceso de entrenamiento")
    p.add_argument("--puerto", type=int, default=29517)
    p.add_argument("--cpu", action="store_true", help="no usar la GPU aunque haya una")
    p.add_argument("--validar", nargs="?", const=0.15, type=float,
                   help="aparta esta fracción de hojas (0.15 por defecto) para medir la precisión real")
    p.add_argument("--pasos", type=int, help="por defecto 800 al afinar, 6000 desde cero")
    a = p.parse_args()
    a.pasos = a.pasos or (800 if a.reales else 6000)
    a.hilos = a.hilos or (4 if a.procesos == 1 else 2)
    if a.procesos == 1:
        a.workers = max(a.workers, 2)
        if torch.cuda.is_available() and not a.cpu:
            a.workers = max(a.workers, min(8, (os.cpu_count() or 4) - 1))   # con GPU el cuello es generar imágenes
    print(f"{a.procesos} proceso(s) de entrenamiento, {a.hilos} hilos cada uno, {a.workers} generador(es) de imágenes cada uno", flush=True)
    if a.procesos > 1:
        torch.multiprocessing.spawn(trabajo, args=(a.procesos, a), nprocs=a.procesos)
    else:
        trabajo(0, 1, a)
