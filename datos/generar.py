"""Crea datos/ventas.db: tres años de ventas y cobros de una distribuidora ficticia.

Todo sale de una semilla fija, así que cada corrida produce la misma base.
Las tendencias están puestas a propósito (ver README) para que haya algo que encontrar.
"""
import math
import random
import sqlite3
from datetime import date, timedelta
from pathlib import Path

AQUI = Path(__file__).resolve().parent
INICIO, CORTE = date(2024, 1, 1), date(2026, 12, 31)

ESQUEMA = """
CREATE TABLE clientes   (id INTEGER PRIMARY KEY, nombre TEXT, tipo TEXT, ciudad TEXT, region TEXT);
CREATE TABLE vendedores (id INTEGER PRIMARY KEY, nombre TEXT);
CREATE TABLE productos  (id INTEGER PRIMARY KEY, nombre TEXT, categoria TEXT);
CREATE TABLE facturas   (id INTEGER PRIMARY KEY, fecha TEXT, vence TEXT, cliente_id INTEGER REFERENCES clientes,
                         vendedor_id INTEGER REFERENCES vendedores, canal TEXT);
CREATE TABLE detalle    (factura_id INTEGER REFERENCES facturas, producto_id INTEGER REFERENCES productos,
                         cantidad INTEGER, total REAL, descuento REAL, costo REAL);
CREATE TABLE cobros     (factura_id INTEGER REFERENCES facturas, fecha TEXT, monto REAL);
"""

# Una fila por factura con lo facturado, lo cobrado y lo pendiente. Los cobros se suman antes
# de unirlos: si se unieran directo con el detalle, cada pago se contaría una vez por producto.
VISTA = """
CREATE VIEW cuentas AS
SELECT f.*, t.total, COALESCE(c.cobrado, 0) AS cobrado,
       ROUND(t.total - COALESCE(c.cobrado, 0), 2) AS saldo,
       CASE WHEN t.total - COALESCE(c.cobrado, 0) < 0.01
            THEN julianday(c.ultimo) - julianday(f.fecha) END AS dias_cobro
FROM facturas f
JOIN (SELECT factura_id, ROUND(SUM(total), 2) AS total FROM detalle GROUP BY factura_id) t ON t.factura_id = f.id
LEFT JOIN (SELECT factura_id, ROUND(SUM(monto), 2) AS cobrado, MAX(fecha) AS ultimo
           FROM cobros GROUP BY factura_id) c ON c.factura_id = f.id;
"""

CIUDADES = {"Quito": ("Sierra", 34), "Guayaquil": ("Costa", 32), "Cuenca": ("Sierra", 18),
            "Manta": ("Costa", 14), "Ambato": ("Sierra", 12), "Santo Domingo": ("Costa", 10)}
VENDEDORES = ["Andrés Paredes", "Lucía Cevallos", "Marco Tapia", "Gabriela Loor", "Diego Andrade",
              "Paola Zambrano", "Esteban Rivas", "Carla Ortiz"]
ZONA = {"Quito": [0, 1, 2], "Guayaquil": [3, 5], "Cuenca": [4, 7], "Manta": [5, 3], "Ambato": [2, 6], "Santo Domingo": [6, 3]}
# nombre, categoría, precio, margen sobre el precio, demanda relativa
PRODUCTOS = [
    ("Arroz 5 kg", "Despensa", 6.4, .11, 10), ("Azúcar 2 kg", "Despensa", 2.3, .10, 8),
    ("Aceite de girasol 1 L", "Despensa", 3.1, .17, 9), ("Aceite de oliva 500 ml", "Despensa", 7.8, .27, 2),
    ("Atún en lata", "Despensa", 1.6, .19, 9), ("Fideos 400 g", "Despensa", .95, .21, 8),
    ("Lenteja 500 g", "Despensa", 1.3, .20, 4), ("Harina de trigo 1 kg", "Despensa", 1.4, .15, 5),
    ("Café molido 400 g", "Bebidas", 5.9, .31, 6), ("Té de hierbas", "Bebidas", 1.8, .36, 3),
    ("Agua sin gas 500 ml", "Bebidas", .42, .30, 9), ("Jugo de naranja 1 L", "Bebidas", 1.9, .25, 6),
    ("Gaseosa 2 L", "Bebidas", 1.7, .16, 9), ("Bebida energizante", "Bebidas", 1.5, .33, 4),
    ("Leche entera 1 L", "Lácteos", 1.05, .09, 10), ("Yogur natural 1 kg", "Lácteos", 3.2, .23, 5),
    ("Queso fresco 500 g", "Lácteos", 3.7, .20, 6), ("Mantequilla 250 g", "Lácteos", 2.4, .22, 4),
    ("Queso maduro 1 kg", "Lácteos", 11.5, .28, 2),
    ("Detergente 2 kg", "Limpieza", 5.6, .26, 6), ("Cloro 1 L", "Limpieza", 1.3, .34, 6),
    ("Lavavajillas 500 g", "Limpieza", 1.9, .30, 5), ("Desinfectante 1 L", "Limpieza", 2.5, .32, 5),
    ("Papel higiénico x12", "Limpieza", 4.9, .18, 8), ("Servilletas x100", "Limpieza", 1.1, .29, 5),
    ("Jabón de tocador x3", "Cuidado personal", 2.7, .30, 5), ("Champú 400 ml", "Cuidado personal", 5.2, .35, 4),
    ("Pasta dental", "Cuidado personal", 2.2, .32, 5), ("Desodorante", "Cuidado personal", 3.6, .37, 3),
    ("Papas fritas 150 g", "Snacks", 1.6, .30, 7), ("Galletas surtidas", "Snacks", 2.1, .28, 7),
    ("Chocolate en barra", "Snacks", 1.4, .34, 6), ("Maní salado 200 g", "Snacks", 1.5, .31, 3),
]
# tipo: (tamaño del pedido, pedidos al mes, atraso típico en días, probabilidad de no pagar completo)
TIPOS = {"Supermercado": (9.0, 3.4, 2, .01), "Tienda": (1.6, 1.7, 1, .02), "Restaurante": (2.6, 2.0, 16, .06),
         "Hotel": (4.2, 1.4, 9, .03), "Cafetería": (1.3, 1.6, 6, .03)}
NOMBRES = {
    "Supermercado": "Don Ahorro|La Canasta|El Trigal|Buen Precio|La Despensa Real|El Granero|Mercasur|La Cosecha|Todo Fresco|El Molino|La Bodega Azul|Punto Verde",
    "Tienda": "La Esquina|Doña Rosita|El Vecino|San Miguel|La Favorecida|El Descanso|Santa Anita|La Económica|El Porvenir|Tres Hermanos|La Palma|El Triunfo|La Primavera|Don Lucho|La Unión|El Paraíso|Las Gemelas|El Carmen|La Merced|El Cóndor|Mi Barrio|La Estrella|El Sol|Los Andes|La Colina|El Puente|La Ronda|Buena Fe|El Faro|La Loma|El Rosal|San José|La Quinta|El Mirador|Santa Fe|La Fuente",
    "Restaurante": "El Fogón|La Olla de Barro|Sabor Criollo|El Buen Gusto|La Parrilla|Mar y Tierra|El Ceibo|La Hueca|Casa Manabita|El Batán|La Choza|Rincón Serrano|El Muelle|La Cazuela|Brasas del Sur|El Tamarindo|La Terraza|Puerto Viejo|El Higuerón|La Guayaba|Leña Verde|El Algarrobo|La Tonga|El Maizal",
    "Hotel": "Mirador del Valle|Plaza Mayor|Brisa Marina|Los Alpes|Casa Colonial|Vista al Mar|El Bosque|Río Claro|Gran Avenida|Las Palmeras|Monte Alto|El Jardín",
    "Cafetería": "Grano de Oro|La Taza|Aroma|El Tostador|Media Mañana|La Molienda|Dulce Pausa|Café con Alma|El Expreso|La Galleta|Tinta y Café|Buen Día|El Recreo|Altura|La Cucharita|Nube|Canela|El Patio",
}


def ultimo_dia(d):
    return (d.replace(day=28) + timedelta(days=4)).replace(day=1) - timedelta(days=1)


def generar(ruta=AQUI / "ventas.db", semilla=437):
    r = random.Random(semilla)
    ciudades = [c for c, (_, n) in CIUDADES.items() for _ in range(n)]
    clientes = []
    for tipo, nombres in NOMBRES.items():
        for nombre in nombres.split("|"):
            ciudad = r.choice(ciudades)
            tam, frec, atraso, impago = TIPOS[tipo]
            alta = INICIO if r.random() < .72 else INICIO + timedelta(days=r.randrange(60, 900))
            baja = CORTE + timedelta(days=1) if r.random() < .9 else INICIO + timedelta(days=r.randrange(500, 1010))
            if baja <= alta + timedelta(days=90):
                baja = CORTE + timedelta(days=1)
            clientes.append(dict(nombre=f"{tipo} {nombre}", tipo=tipo, ciudad=ciudad, region=CIUDADES[ciudad][0],
                                 tam=tam * r.lognormvariate(0, .42), frec=frec, alta=alta, baja=baja, atraso=atraso, impago=impago,
                                 vendedor=r.choice(ZONA[ciudad]), digital=r.random()))
    r.shuffle(clientes)
    facturas, detalle, cobros = [], [], []
    mes = INICIO
    while mes <= CORTE:
        n = (mes.year - INICIO.year) * 12 + mes.month - 1
        estacion = {12: 1.38, 11: 1.12, 1: .84, 2: .9, 8: .95}.get(mes.month, 1)
        for i, c in enumerate(clientes, 1):
            # Guayaquil crece más; Ambato pierde ventas desde mediados de 2025
            ritmo = 1 + .006 * n
            if c["ciudad"] == "Guayaquil":
                ritmo *= 1 + .007 * n
            if c["ciudad"] == "Ambato" and n > 17:
                ritmo *= max(.45, 1 - .035 * (n - 17))
            esperado = c["frec"] * estacion * ritmo
            for _ in range(int(esperado + r.random())):
                dia = mes + timedelta(days=r.randrange(ultimo_dia(mes).day))
                if dia.weekday() == 6:
                    dia += timedelta(days=1 if dia < ultimo_dia(mes) else -1)
                if not c["alta"] <= dia < c["baja"]:
                    continue
                canal = "Web" if c["digital"] < .08 + .011 * n else ("Teléfono" if r.random() < .25 else "Visita")
                vend = c["vendedor"] if r.random() < .93 else r.choice(ZONA[c["ciudad"]])
                plazo = 30 if c["tipo"] in ("Supermercado", "Hotel") else 15
                facturas.append(dict(fecha=dia, vence=dia + timedelta(days=plazo), cliente=i, vendedor=vend + 1, canal=canal, c=c, n=n))
        mes = ultimo_dia(mes) + timedelta(days=1)
    facturas.sort(key=lambda f: f["fecha"])
    for fid, f in enumerate(facturas, 1):
        c, n = f["c"], f["n"]
        pesos = []
        for nombre, cat, precio, margen, demanda in PRODUCTOS:
            w = demanda
            if c["tipo"] in ("Restaurante", "Cafetería") and cat == "Cuidado personal":
                w *= .08
            if c["tipo"] == "Cafetería" and cat in ("Bebidas", "Lácteos"):
                w *= 2
            if c["tipo"] == "Hotel" and cat == "Limpieza":
                w *= 2.2
            if nombre == "Bebida energizante":
                w *= 1 + .07 * n                       # producto en alza
            if nombre == "Jugo de naranja 1 L" and n > 14:
                w *= max(.25, 1 - .05 * (n - 14))      # producto en caída
            pesos.append(w)
        elegidos = set(r.choices(range(len(PRODUCTOS)), pesos, k=max(1, round(r.gauss(3.4, 1.3)))))
        total = 0
        for p in sorted(elegidos):
            nombre, cat, precio, margen, _ = PRODUCTOS[p]
            inflacion = 1 + .0016 * n
            unidades = max(1, round(c["tam"] * r.lognormvariate(0, .5) * 46 / math.sqrt(precio) / 3))
            costo = precio * (1 - margen) * inflacion
            if nombre.startswith("Aceite") and n > 23:
                costo *= 1 + .011 * (n - 23)           # el costo del aceite sube en 2026 y el precio no
            tasa = r.choice([0, 0, 0, .03, .05]) + (.05 if f["vendedor"] == 7 else 0)   # un vendedor descuenta de más
            bruto = unidades * precio * inflacion
            desc = round(bruto * tasa, 2)
            linea = round(bruto - desc, 2)
            detalle.append((fid, p + 1, unidades, linea, desc, round(unidades * costo, 2)))
            total += linea
        total = round(total, 2)
        paga = f["vence"] + timedelta(days=round(r.gauss(c["atraso"] - 4, 7)))
        paga = max(paga, f["fecha"] + timedelta(days=1))
        destino = r.random()
        if destino < c["impago"]:
            pagos = [(paga, round(total * r.choice([0, 0, .3, .5]), 2))]
        elif total > 400 and destino > .8:
            pagos = [(paga, round(total / 2, 2)), (paga + timedelta(days=15), round(total - round(total / 2, 2), 2))]
        else:
            pagos = [(paga, total)]
        cobros += [(fid, d.isoformat(), m) for d, m in pagos if d <= CORTE and m > 0]

    Path(ruta).unlink(missing_ok=True)
    db = sqlite3.connect(ruta)
    db.executescript(ESQUEMA + VISTA)
    db.executemany("INSERT INTO clientes VALUES (?,?,?,?,?)", [(i, c["nombre"], c["tipo"], c["ciudad"], c["region"]) for i, c in enumerate(clientes, 1)])
    db.executemany("INSERT INTO vendedores VALUES (?,?)", list(enumerate(VENDEDORES, 1)))
    db.executemany("INSERT INTO productos VALUES (?,?,?)", [(i, p[0], p[1]) for i, p in enumerate(PRODUCTOS, 1)])
    db.executemany("INSERT INTO facturas VALUES (?,?,?,?,?,?)", [(i, f["fecha"].isoformat(), f["vence"].isoformat(), f["cliente"], f["vendedor"], f["canal"]) for i, f in enumerate(facturas, 1)])
    db.executemany("INSERT INTO detalle VALUES (?,?,?,?,?,?)", detalle)
    db.executemany("INSERT INTO cobros VALUES (?,?,?)", cobros)
    db.executescript("CREATE INDEX i_detalle ON detalle(factura_id); CREATE INDEX i_cobros ON cobros(factura_id);")
    db.commit()
    db.execute("VACUUM")
    return db


if __name__ == "__main__":
    db = generar()
    for t in "clientes vendedores productos facturas detalle cobros".split():
        print(f"{t}: {db.execute(f'SELECT COUNT(*) FROM {t}').fetchone()[0]}")
