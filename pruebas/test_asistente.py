"""python -m pytest  (necesita Node)"""
import json
import sqlite3
import subprocess
import sys
from pathlib import Path

RAIZ = Path(__file__).resolve().parent.parent
sys.path[:0] = [str(RAIZ / "pruebas"), str(RAIZ / "datos")]
import evaluar  # noqa: E402
import generar  # noqa: E402

DB = sqlite3.connect(RAIZ / "datos/ventas.db")
uno = lambda sql: DB.execute(sql).fetchone()[0]


def test_la_base_se_puede_reproducir(tmp_path):
    otra = generar.generar(tmp_path / "otra.db")
    for t in ("clientes", "facturas", "detalle", "cobros"):
        assert DB.execute(f"SELECT * FROM {t}").fetchall() == otra.execute(f"SELECT * FROM {t}").fetchall()


def test_la_base_cuadra():
    assert uno("SELECT COUNT(*) FROM cuentas") == uno("SELECT COUNT(*) FROM facturas")
    assert abs(uno("SELECT SUM(total) FROM cuentas") - uno("SELECT SUM(total) FROM detalle")) < 0.01
    assert abs(uno("SELECT SUM(cobrado) FROM cuentas") - uno("SELECT SUM(monto) FROM cobros")) < 0.01
    assert uno("SELECT COUNT(*) FROM cuentas WHERE saldo < -0.01") == 0
    assert uno("SELECT COUNT(*) FROM facturas WHERE fecha > '2026-12-31' OR vence < fecha") == 0


def test_desarrollo():
    assert evaluar.evaluar(evaluar.DESARROLLO)["fallas"] == []


def test_prueba():
    assert evaluar.evaluar(evaluar.PRUEBA)["fallas"] == []


def test_solo_consulta():
    """Nada de lo que se escriba produce algo distinto de un SELECT."""
    malas = ["'; DROP TABLE clientes; --", "ventas de Quito'; DELETE FROM facturas", "elimina clientes", "update productos"]
    salida = subprocess.run(["node", str(RAIZ / "motor/consola.js"), "--lote"], input=json.dumps([[m] for m in malas]), capture_output=True, text=True, check=True)
    for r in json.loads(salida.stdout):
        assert "sql" not in r or r["sql"].startswith(("SELECT", "WITH"))
