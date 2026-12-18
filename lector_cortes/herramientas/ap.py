import sys
from pathlib import Path
sys.path.insert(0, str(Path(__file__).resolve().parent.parent))
import sys,csv
from pathlib import Path
D=Path("datos")
rev=set((D/"revisadas.txt").read_text(encoding="utf-8").split())
et=[r for r in csv.reader(open(D/"etiquetas.csv",encoding="utf-8-sig"),delimiter=";") if r]
tanda=set((D/"tanda.txt").read_text(encoding="utf-8").split())
from lector import formato
done=set(l.split(';')[0] for l in open('claude_transcripcion.csv',encoding='utf-8') if l.strip())
cola=sorted([r for r in et if r[0] not in rev and r[0] not in done and formato.valido(r[1]) and r[0] in tanda],key=lambda r:r[0])
ini=int(sys.argv[1]); vals=sys.argv[2].split("|")
with open("claude_transcripcion.csv","a",encoding="utf-8") as f:
    for i,v in enumerate(vals):
        f.write(f"{cola[ini+i][0]};{'DESCARTAR' if v=='-' else v}\n")
print(len(vals))
