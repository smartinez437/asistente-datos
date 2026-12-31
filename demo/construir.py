"""Une base, motor, modelo y fuentes en demo/index.html, un solo archivo que funciona sin servidor."""
import base64
import gzip
import json
from pathlib import Path

D = Path(__file__).resolve().parent
R = D.parent
b64 = lambda b: base64.b64encode(b).decode()
comprimido = lambda ruta: b64(gzip.compress(ruta.read_bytes(), 9, mtime=0))
evaluacion = json.loads((R / "resultados/evaluacion.json").read_text())
html = (D / "plantilla.html").read_text()
for clave, valor in {
    "/*GEIST*/": b64((D / "fuentes/geist-latin-wght-normal.woff2").read_bytes()),
    "/*MONO*/": b64((D / "fuentes/jetbrains-mono-latin-wght-normal.woff2").read_bytes()),
    "/*SQLJS*/": (D / "sqljs/sql-wasm.js").read_text(),
    "/*WASM*/": comprimido(D / "sqljs/sql-wasm.wasm"),
    "/*BASE*/": comprimido(R / "datos/ventas.db"),
    "/*MOTOR*/": (R / "motor/motor.js").read_text(),
    "/*MODELO*/": (R / "modelo/semantico.json").read_text(),
    "/*CASOS*/": str(sum(e["total"] for e in evaluacion.values())),
    "/*BIEN*/": str(sum(e["bien"] for e in evaluacion.values())),
}.items():
    assert html.count(clave) == 1, clave
    html = html.replace(clave, valor)
(D / "index.html").write_text(html)
print(f"demo/index.html: {len(html) / 1024:.0f} KB")
