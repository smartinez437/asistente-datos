# Asistente que consulta datos

Preguntas en español, respuestas con la consulta SQL a la vista. Funciona completo en el navegador, sin servidor, sin claves y sin costo: abre `demo/index.html`.

![Asistente](resultados/demo.png)

```
$ node motor/consola.js "¿Qué vendedor vendió más en noviembre?"
SELECT v.nombre AS vendedor,
       ROUND(SUM(d.total), 2) AS ventas
FROM detalle d
JOIN facturas f ON f.id = d.factura_id
JOIN vendedores v ON v.id = f.vendedor_id
WHERE f.fecha >= '2026-11-01' AND f.fecha < '2026-12-01'
GROUP BY v.nombre
ORDER BY ventas DESC
LIMIT 5;
```

## Cómo funciona

No usa un modelo de lenguaje. Es una capa semántica más un intérprete de reglas:

1. **Leer.** Reconoce medidas, agrupaciones, fechas, filtros y orden. El vocabulario está en `modelo/semantico.json`; los nombres de ciudades, productos y clientes se leen de la base. Corrige errores de tipeo cuando solo hay una palabra posible.
2. **Planear.** Decide qué se pide y con qué tablas. Si no reconoce una palabra o los datos no alcanzan, lo dice y no ejecuta nada.
3. **Escribir.** Arma el SQL desde el plan. Cada medida tiene una sola definición.
4. **Redactar.** Resume el resultado en una frase y muestra qué entendió.

El mismo motor (`motor/motor.js`) corre en la página, en la terminal y en las pruebas.

**Por qué así y no con un modelo de lenguaje.** La misma pregunta da siempre la misma consulta, no inventa columnas ni cifras, lo que se escribe no sale del equipo y no cuesta nada por uso. El precio es que entiende menos formas de preguntar.

## Cuánto acierta

Cada pregunta tiene una consulta de referencia escrita a mano. Se ejecutan las dos y se comparan los resultados, no el texto del SQL.

| Lista | Preguntas | Primera medición | Hoy |
|---|---|---|---|
| Prueba: escrita antes de programar | 50 | 49 | 50 |
| Desarrollo: usada para construir y corregir | 66 | – | 66 |

El dato que vale es 49 de 50. Al corregir esa falla, la lista de prueba dejó de ser independiente. Además, las preguntas y el asistente son del mismo autor: con otras personas el acierto puede ser menor.

## Los datos

Una distribuidora ficticia en Ecuador, de enero de 2024 a diciembre de 2026: 102 clientes, 33 productos, 8 vendedores, 6.970 facturas y 22.571 líneas. `datos/generar.py` la crea desde una semilla fija, con algunas historias puestas a propósito: Guayaquil acelera año a año, Ambato cae desde mediados de 2025, el costo del aceite sube en 2026 sin que suba su precio y un vendedor da más descuentos que los demás.

La vista `cuentas` suma los cobros por factura antes de unirlos. Si se unieran directo con el detalle, cada pago se contaría una vez por producto.

## Usarlo

```sh
pip install -r requirements.txt
python datos/generar.py          # crea datos/ventas.db
python pruebas/evaluar.py        # mide el acierto y guarda resultados/evaluacion.json
python demo/construir.py         # genera demo/index.html
python -m pytest pruebas         # necesita Node
```

Para enseñarle una palabra, agrégala en `modelo/semantico.json`. Para otra base hay que definir sus medidas y dimensiones allí, y ajustar las tablas y uniones en `motor/motor.js`.

## Límites

- Agrupa hasta por dos cosas a la vez y compara solo dos periodos.
- No junta ventas y cartera en una misma respuesta.
- No resta un valor de otro («cuánto más vendió Quito que Cuenca») ni busca quién compró una cosa y no otra.
- En la cartera, el periodo es la fecha de la factura, no la del cobro.
- El editor de SQL solo acepta consultas de lectura sobre una copia en memoria.

## Licencias

Usa [sql.js](https://github.com/sql-js/sql.js) 1.17.0 (MIT, `demo/sqljs/LICENSE`), que trae SQLite, y las fuentes Geist y JetBrains Mono (OFL).
