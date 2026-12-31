"""Mide cuántas preguntas responde bien: ejecuta el SQL del asistente y el de referencia, y compara los resultados.

    python pruebas/evaluar.py              las dos listas, y guarda resultados/evaluacion.json
    python pruebas/evaluar.py desarrollo   solo una lista, sin guardar
"""
import json
import sqlite3
import subprocess
import sys
from pathlib import Path

RAIZ = Path(__file__).resolve().parent.parent
sys.path.insert(0, str(RAIZ / "pruebas"))
from preguntas import DESARROLLO, PRUEBA, VISTAS  # noqa: E402


def preguntar(casos):
    """Pasa las preguntas por el mismo motor que usa la página (motor/consola.js)."""
    textos = json.dumps([c[0] if isinstance(c[0], list) else [c[0]] for c in casos], ensure_ascii=False)
    salida = subprocess.run(["node", str(RAIZ / "motor/consola.js"), "--lote"], input=textos, capture_output=True, text=True, check=True)
    return json.loads(salida.stdout)


def igual(a, b):
    if isinstance(a, (int, float)) and isinstance(b, (int, float)):
        return abs(a - b) <= 0.0101
    return a == b


def columnas(esperado, obtenido, orden):
    """Cada columna de la referencia debe estar entre las del asistente, con las mismas filas."""
    if len(esperado) != len(obtenido):
        return False
    clave = lambda fila: tuple((x is None, isinstance(x, str), x if isinstance(x, str) else round(x or 0, 0)) for x in fila)
    for mapa in asignaciones(len(esperado[0]), len(obtenido[0])):
        b = [tuple(f[i] for i in mapa) for f in obtenido]
        a = list(esperado)
        if not orden:
            a, b = sorted(a, key=clave), sorted(b, key=clave)
        if all(igual(x, y) for fa, fb in zip(a, b) for x, y in zip(fa, fb)):
            return True
    return False


def asignaciones(n, m, usadas=()):
    if len(usadas) == n:
        yield usadas
        return
    for i in range(m):
        if i not in usadas:
            yield from asignaciones(n, m, (*usadas, i))


def calificar(db, caso, r):
    _, sql, modo = caso
    if modo == "rechaza":
        return "sql" not in r, "respondió algo que no podía saber"
    if "sql" not in r:
        return False, "no la entendió: " + r["error"]
    esperado, obtenido = db.execute(sql).fetchall(), db.execute(r["sql"]).fetchall()
    if modo == "primera":
        return bool(obtenido) and any(columnas([e], obtenido[:1], True) for e in esperado[:1]), "resultado distinto"
    if modo == "valores":   # la etiqueta puede escribirse de otra forma
        esperado = [f[1:] for f in esperado]
    if modo == "suma":      # se acepta el total o su desglose
        return any(igual(esperado[0][0], sum(f[i] for f in obtenido)) for i in range(len(obtenido[0])) if isinstance(obtenido[0][i], float)), "resultado distinto"
    return columnas(esperado, obtenido, modo == "orden"), "resultado distinto"


def evaluar(casos):
    db = sqlite3.connect(RAIZ / "datos/ventas.db")
    db.executescript(VISTAS)
    fallas = []
    for caso, r in zip(casos, preguntar(casos)):
        bien, motivo = calificar(db, caso, r)
        if not bien:
            fallas.append({"pregunta": caso[0], "motivo": motivo, "sql": r.get("sql")})
    return {"total": len(casos), "bien": len(casos) - len(fallas), "fallas": fallas}


if __name__ == "__main__":
    pedidas = sys.argv[1:] or ["desarrollo", "prueba"]
    todo = {n: evaluar({"desarrollo": DESARROLLO, "prueba": PRUEBA}[n]) for n in pedidas}
    for n, r in todo.items():
        print(f"{n}: {r['bien']} de {r['total']}")
        for f in r["fallas"]:
            print("  ✗", f["pregunta"], "|", f["motivo"], "|", " ".join((f["sql"] or "").split())[:400])
    if not sys.argv[1:]:
        (RAIZ / "resultados").mkdir(exist_ok=True)
        (RAIZ / "resultados/evaluacion.json").write_text(json.dumps(todo, ensure_ascii=False, indent=1))
