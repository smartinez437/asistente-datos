/* Convierte una pregunta en español en una consulta SQL, sin modelo de lenguaje.

   1. leer()       reconoce medidas, agrupaciones, filtros, fechas y orden con el vocabulario de modelo/semantico.json
   2. planear()    decide qué se pide; si algo no se entiende o no existe en la base, lo dice y no responde
   3. escribir()   arma el SQL desde el plan
   4. redactar()   resume el resultado en una frase

   Funciona igual en el navegador y en Node (motor/consola.js). */
(function (raiz) {
'use strict';
const MESES = ['enero', 'febrero', 'marzo', 'abril', 'mayo', 'junio', 'julio', 'agosto', 'septiembre', 'octubre', 'noviembre', 'diciembre'];
const NUMEROS = { dos: 2, tres: 3, cuatro: 4, cinco: 5, seis: 6, siete: 7, ocho: 8, nueve: 9, diez: 10, doce: 12, quince: 15, veinte: 20 };
const llano = (s) => s.normalize('NFD').replace(/[\u0300-\u036f]/g, '').toLowerCase();
const partir = (s) => (llano(s).replace(/,(?=\s|$)/g, ' y ').match(/\d+(?:[.,]\d+)*(?![a-z])|[a-z0-9]+|%/g) || []).map((t) => String(NUMEROS[t] ?? (t === 'x' ? 'por' : t)));

const VACIAS = `el la los las un una unos unas uno de del al a en y e o u con para por que cual cuales quienes cuanto cuanta me nos mi mis nuestro nuestra nuestros nuestras su sus
 se lo le les es son fue fueron era ser sido ha han he hemos tiene tienen tuvo tuvieron tuvimos dame deme muestra muestrame mostrar muestre ensename ver quiero quisiera necesito puedes podrias dime saber conocer listar lista listado
 presenta calcula calcular obtener total totales todo todos toda todas durante segun entre porfa favor gracias datos informacion reporte resumen como va van estan esta estamos hacer hice hicimos hizo hicieron
 realizamos realizo realizaron emitimos emitidas emitieron generamos genero generaron genera generan da dan dio dieron dimos otorgado otorgados otorgadas otorgamos otorga dinero plata dolares dolar usd valor monto cifras cifra
 tal muy nivel solo solamente ahora tambien si este esta ese esa esos esas aquel cuyo cuyas cuya cuyos misma mismo mismos mismas periodo lugar actualmente actual negocio empresa logramos tuve tanto vamos falta faltan neto neta netos netas distinto distinta distintos distintas diferentes atiende atienden atendio atendieron alguno algun alguna hasta desde sobre nuestros tengo hecho hechas hechos registro registraron`.split(/\s+/);
const NEGAR = ['no', 'sin', 'sin contar', 'sin incluir', 'sin considerar', 'excepto', 'salvo', 'excluyendo', 'que no sea', 'que no sean', 'fuera de', 'quitando', 'a excepcion de'];
const ORDEN = { 1: ['mas', 'mejor', 'mejores', 'mayor', 'mayores', 'maximo', 'maxima', 'principal', 'principales', 'alto', 'alta', 'altos', 'altas', 'mas alto', 'mas alta', 'mas altos', 'mas altas', 'mas grande', 'mas grandes', 'lider', 'lideres', 'top', 'de mayor a menor'],
  '-1': ['menos', 'peor', 'peores', 'menor', 'menores', 'minimo', 'minima', 'baja', 'bajos', 'bajas', 'mas bajo', 'mas baja', 'mas bajos', 'mas bajas', 'mas pequeno', 'mas pequenos', 'mas pequena', 'mas pequenas', 'de menor a mayor'] };
const CAMBIO = { 1: 'crecio crecieron crecer crecen crece creciendo crecimiento aumento aumentaron aumentan subio subieron suben sube incremento alza incrementaron'.split(' '),
  '-1': 'bajo bajaron bajan bajando cayo cayeron caen caida caidas disminuyo disminuyeron redujo redujeron descenso perdieron'.split(' '),
  0: [...'cambio cambiaron cambios variacion variaciones vario variaron diferencia compara comparar comparame comparalo comparala comparalos comparalas comparado comparada comparadas comparados comparacion comparativo vs versus contra'.split(' '), 'frente a', 'frente al', 'respecto a', 'respecto al', 'respecto de', 'con respecto a'] };
const PARTE = ['porcentaje', 'participacion', 'proporcion', 'peso', 'representa', 'representan', 'representaron', 'que parte', 'aporta', 'aportan', 'aporte', 'por ciento', '%'];
const NO_PUEDO = [
  [/\b(borr\w+|elimin\w+|actualiz\w+|insert\w+|modific\w+|agreg\w+|cambia|cambiar|drop|delete|update)\b/, 'Solo consulto: no puedo crear, cambiar ni borrar datos.'],
  [/\b(vendere\w*|venderan?|sera|seran|pronostic\w*|proyec\w*|predic\w*|futur\w*|proxim\w*|estimad\w*)\b/, 'Solo respondo con lo que ya pasó. No hago pronósticos.'],
  [/^por que\b(?! (producto|canal|categoria|vendedor|medio|ciudad|cliente))/, 'Puedo decirte cuánto cambió y dónde, pero los datos no dicen la causa.'],
];

const dos = (n) => String(n).padStart(2, '0');
const iso = (a, m, d) => new Date(Date.UTC(a, m, d)).toISOString().slice(0, 10);   // m desde 0; acepta desbordes
const mover = (f, dias) => iso(+f.slice(0, 4), +f.slice(5, 7) - 1, +f.slice(8) + dias);
const correrMeses = (f, n) => iso(+f.slice(0, 4), +f.slice(5, 7) - 1 + n, 1);
const comillas = (v) => `'${v.replace(/'/g, "''")}'`;

function distancia(a, b) {
  let fila = Array.from({ length: b.length + 1 }, (_, i) => i);
  for (let i = 1; i <= a.length; i++) {
    const otra = [i];
    for (let j = 1; j <= b.length; j++) otra[j] = Math.min(otra[j - 1] + 1, fila[j] + 1, fila[j - 1] + (a[i - 1] !== b[j - 1]));
    fila = otra;
  }
  return fila[b.length];
}

/** catalogo: { ciudad: ['Quito', ...], cliente: [...], ... } leído de la base. */
function crear(modelo, catalogo) {
  const { medidas: MED, dimensiones: DIM, corte: CORTE, inicio: INICIO } = modelo;
  const [AC, MC] = [+CORTE.slice(0, 4), +CORTE.slice(5, 7) - 1], A0 = +INICIO.slice(0, 4);
  const lexico = new Map();
  const poner = (frase, dato) => { const k = partir(frase).join(' '); if (k && !lexico.has(k)) lexico.set(k, dato); };
  // El orden importa: gana la primera definición de cada frase.
  for (const [id, d] of Object.entries(DIM)) for (const p of d.palabras) poner(p, { t: 'dim', id, plural: /s$/.test(p) && p !== 'mes' });
  for (const [id, m] of Object.entries(MED)) { for (const p of m.palabras) poner(p, { t: 'med', id }); for (const p of m.verbos || []) poner(p, { t: 'med', id, verbo: true }); }
  for (const s of [1, -1]) for (const p of ORDEN[s]) poner(p, { t: 'orden', s, juicio: /mejor|peor/.test(p) });
  for (const s of [1, -1, 0]) for (const p of CAMBIO[s]) poner(p, { t: 'cambio', s });
  for (const p of PARTE) poner(p, { t: 'parte' });
  for (const p of NEGAR) poner(p, { t: 'no' });
  for (const p of ['cuantos', 'cuantas', 'numero de', 'cantidad de', 'numero', 'cantidad']) poner(p, { t: 'contar' });
  for (const p of ['hay', 'existen', 'manejamos', 'tenemos', 'registrados', 'registradas', 'ofrecemos']) poner(p, { t: 'hay' });
  for (const p of ['promedio', 'en promedio', 'media', 'promedio de']) poner(p, { t: 'promedio' });
  poner('cada', { t: 'cada' });
  for (const [p, id] of [['quien', 'quien'], ['a quien', 'cliente'], ['donde', 'ciudad'], ['cuando', 'mes']]) poner(p, { t: 'quien', id });
  // Valores de la base: nombre completo, plural y, en productos, clientes y vendedores, el comienzo o cada nombre.
  const nombres = new Map();
  const valor = (frase, dim, v) => {
    const k = partir(frase).join(' ');
    if (!k || VACIAS.includes(k) || (lexico.has(k) && lexico.get(k).t !== 'valor')) return;
    const ya = nombres.get(k);
    if (ya && ya.dim !== dim) return;
    if (ya) { if (!ya.v.includes(v)) ya.v.push(v); } else { const n = { t: 'valor', dim, v: [v] }; nombres.set(k, n); lexico.set(k, n); }
  };
  for (const dim of ['region', 'ciudad', 'tipo', 'canal', 'categoria']) for (const v of catalogo[dim]) for (const p of [v, `${v}s`, `${v}es`, ...(modelo.valores[v] || [])]) valor(p, dim, v);
  for (const dim of ['vendedor', 'producto', 'cliente']) for (const v of catalogo[dim]) valor(v, dim, v);
  for (const v of catalogo.vendedor) for (const p of v.split(' ')) valor(p, 'vendedor', v);
  for (const v of catalogo.producto) { const w = v.split(' '); for (let i = 1; i < w.length; i++) if (!/^(de|en|sin|x?\d+)$/.test(w[i - 1])) valor(w.slice(0, i).join(' '), 'producto', v); }
  for (const v of catalogo.cliente) valor(v.split(' ').slice(1).join(' '), 'cliente', v);
  const TIEMPO = 'ano mes dia semana pasado pasada anterior actual ultimo ultimos ultima ultimas primer primero segundo tercer tercero cuarto trimestre semestre dias meses semanas anos hoy ayer hace antes despues comprar compran pedido pedidos movimiento actividad dejaron dejo inactivos inactivo mil millon millones superior superiores inferior inferiores supera superan encima debajo primeros primeras'.split(' ');
  const vocabulario = new Set([...VACIAS, ...TIEMPO, ...MESES, 'setiembre', ...[...lexico.keys()].flatMap((k) => k.split(' '))]);
  const candidatas = [...vocabulario].filter((w) => w.length > 4 && /^[a-z]+$/.test(w));

  function corregir(tokens, notas) {
    return tokens.map((t) => {
      if (vocabulario.has(t) || t.length < 5 || /\d/.test(t)) return t;
      const tope = t.length > 8 ? 2 : 1, cerca = candidatas.map((w) => [distancia(t, w), w]).filter(([d]) => d <= tope).sort((a, b) => a[0] - b[0]);
      const mejores = cerca.filter(([d]) => d === cerca[0][0]).map(([, w]) => w);
      const sentidos = new Set(mejores.map((w) => JSON.stringify(lexico.get(w) ?? w)));
      if (!mejores.length || sentidos.size > 1) return t;
      notas.push(`Leí «${t}» como «${lexico.get(mejores[0])?.v?.[0] ?? mejores[0]}».`);
      return mejores[0];
    });
  }

  /* ---------- Fechas: cada una queda como { ini, fin (sin incluir), u: unidad, txt } ---------- */
  const anio = (a) => ({ ini: iso(a, 0, 1), fin: iso(a + 1, 0, 1), u: 'anio', txt: `${a}` });
  const mesDe = (m, a) => { const x = a ?? (m <= MC ? AC : AC - 1); return { ini: iso(x, m, 1), fin: iso(x, m + 1, 1), u: 'mes', txt: `${MESES[m]} de ${x}`, sinAnio: a == null }; };
  const tramo = (largo, i, a) => ({ ini: iso(a ?? AC, i * largo, 1), fin: iso(a ?? AC, (i + 1) * largo, 1), u: largo === 3 ? 'trimestre' : 'semestre', txt: `${['primer', 'segundo', 'tercer', 'cuarto'][i]} ${largo === 3 ? 'trimestre' : 'semestre'} de ${a ?? AC}`, sinAnio: a == null });
  const largoDe = (p) => (p === 'trimestre' ? 3 : 6);
  const FIN = mover(CORTE, 1);
  const nombreFecha = (f) => `${+f.slice(8)} de ${MESES[+f.slice(5, 7) - 1]} de ${f.slice(0, 4)}`;
  const M = `(${MESES.join('|')}|setiembre)`, A = '(20\\d\\d)', AX = `(?: (?:de |del )?(20\\d\\d|(?:este )?ano actual|este ano|ano pasado|ano anterior))?`;
  const nm = (m) => MESES.indexOf(m === 'setiembre' ? 'septiembre' : m);
  const na = (a) => (!a ? undefined : /^\d/.test(a) ? +a : /pasado|anterior/.test(a) ? AC - 1 : AC);
  const punto = (m, a) => (m ? mesDe(nm(m), na(a)) : anio(+a));
  const abierto = (ini, fin, txt) => ({ ini, fin, u: 'rango', txt });
  const REGLAS_FECHA = [
    [`(?:del|desde el|entre el|de) (\\d{1,2})(?: de ${M}${AX})? (?:al|a|y|y el|hasta el) (\\d{1,2}) de ${M}${AX}`, (g) => {
      const z = mesDe(nm(g[5]), na(g[6])), i = g[2] ? mesDe(nm(g[2]), na(g[3]) ?? +z.ini.slice(0, 4)) : z, ini = i.ini.slice(0, 8) + dos(g[1]), fin = z.ini.slice(0, 8) + dos(g[4]);
      return abierto(ini, mover(fin, 1), `${nombreFecha(ini)} al ${nombreFecha(fin)}`); }],
    [`(?:el )?(\\d{1,2}) de ${M}${AX}`, (g) => { const x = mesDe(nm(g[2]), na(g[3])), f = x.ini.slice(0, 8) + dos(g[1]); return { ini: f, fin: mover(f, 1), u: 'dia', txt: nombreFecha(f) }; }],
    [`(?:desde |de |entre )?${M}${AX} (?:a|hasta|y) ${M}${AX}`, (g, todo) => {
      if (/ y /.test(todo) && !/^entre /.test(todo)) return null;
      const z = mesDe(nm(g[3]), na(g[4])); let i = mesDe(nm(g[1]), na(g[2]) ?? +z.ini.slice(0, 4));
      if (i.ini > z.ini) i = mesDe(nm(g[1]), +z.ini.slice(0, 4) - 1);
      return { ...abierto(i.ini, z.fin, i.ini.slice(0, 4) === z.ini.slice(0, 4) ? `${MESES[nm(g[1])]} a ${z.txt}` : `${i.txt} a ${z.txt}`), par: [i, z] }; }],
    [`(?:desde |de |del |entre )${A} (?:a|al|hasta|y) ${A}`, (g, todo) => (/ y /.test(todo) && !/^entre /.test(todo) ? null : { ...abierto(anio(+g[1]).ini, anio(+g[2]).fin, `${g[1]} a ${g[2]}`), par: [anio(+g[1]), anio(+g[2])] })],
    [`(?:desde|a partir de|despues de) (?:el )?(?:${M}${AX}|${A})`, (g, t) => { const x = punto(g[1], g[2] ?? g[3]); return /despues/.test(t) ? abierto(x.fin, FIN, `después de ${x.txt}`) : abierto(x.ini, FIN, `desde ${x.txt}`); }],
    [`(?:hasta|antes de) (?:${M}${AX}|${A})`, (g, t) => { const x = punto(g[1], g[2] ?? g[3]); return /antes/.test(t) ? abierto(INICIO, x.ini, `antes de ${x.txt}`) : abierto(INICIO, x.fin, `hasta ${x.txt}`); }],
    [`(1er|1|primer|segundo|tercer|cuarto|2do|3er|4to) (trimestre|semestre)${AX}`, (g) => tramo(largoDe(g[2]), ({ p: 0, 1: 0, s: 1, 2: 1, t: 2, 3: 2, c: 3, 4: 3 })[g[1][0]], na(g[3]))],
    [`[tq]([1-4])${AX}`, (g) => tramo(3, +g[1] - 1, na(g[2]))],
    [`(ultimo|este|presente) (trimestre|semestre)`, (g) => tramo(largoDe(g[2]), Math.floor(MC / largoDe(g[2])), AC)],
    [`(trimestre|semestre) (pasado|anterior)`, (g) => { const l = largoDe(g[1]), i = Math.floor(MC / l) - 1; return i < 0 ? tramo(l, 12 / l - 1, AC - 1) : tramo(l, i, AC); }],
    [`(?:mes de )?${M}${AX}`, (g) => mesDe(nm(g[1]), na(g[2]))],
    [`(?:los |las )?(?:ultimos|ultimas) (\\d+) (dias|semanas|meses|trimestres|anos)`, (g) => {
      const n = +g[1], txt = `últimos ${n} ${g[2] === 'anos' ? 'años' : g[2] === 'dias' ? 'días' : g[2]}`;
      return abierto(/dias|semanas/.test(g[2]) ? mover(FIN, -n * (g[2] === 'dias' ? 1 : 7)) : correrMeses(CORTE, 1 - n * { meses: 1, trimestres: 3, anos: 12 }[g[2]]), FIN, txt); }],
    [`(?:desde )?hace (?:mas de )?(un|\\d+) (dias?|semanas?|mes|meses|anos?)`, (g) => { const n = g[1] === 'un' ? 1 : +g[1], u = g[2][0]; const ini = u === 'd' ? mover(CORTE, -n) : u === 's' ? mover(CORTE, -7 * n) : mover(CORTE, -Math.round(n * (u === 'm' ? 30.4 : 365))); return { ...abierto(ini, FIN, `desde el ${nombreFecha(ini)}`), hace: true }; }],
    [`(?:en )?(?:lo que va del ano|este ano|ano actual|presente ano|ano en curso|ultimo ano)`, () => anio(AC)],
    [`ano (?:pasado|anterior)`, () => ({ ...anio(AC - 1), previo: 'anio' })],
    [`(?:este|ultimo|presente) mes|mes actual`, () => mesDe(MC, AC)],
    [`mes (?:pasado|anterior)`, () => ({ ...mesDe((MC + 11) % 12, MC ? AC : AC - 1), previo: 'mes' })],
    [`hoy`, () => ({ ini: CORTE, fin: FIN, u: 'dia', txt: nombreFecha(CORTE) })],
    [`ayer`, () => ({ ini: mover(CORTE, -1), fin: CORTE, u: 'dia', txt: nombreFecha(mover(CORTE, -1)) })],
    [`(?:esta|ultima) semana`, () => abierto(mover(FIN, -7), FIN, 'últimos 7 días')],
    [`semana (?:pasada|anterior)`, () => abierto(mover(FIN, -14), mover(FIN, -7), 'semana anterior')],
    [`(?:ano )?${A}`, (g) => anio(+g[1])],
    [`del (mes|ano)(?! (?:de|del|en que|con)\\b)`, (g) => (g[1] === 'ano' ? anio(AC) : mesDe(MC, AC))],
  ].map(([r, f]) => [new RegExp(`(?<![\\w@])(?:${r})(?![\\w%])`), f]);

  const cifra = (n, escala) => {
    const v = /^\d{1,3}([.,]\d{3})+$/.test(n) ? +n.replace(/[.,]/g, '') : +n.replace(',', '.');
    return v * (/^mill/.test(escala || '') ? 1e6 : /^(mil|k)$/.test(escala || '') ? 1e3 : 1);
  };

  /* ---------- 1. Leer ---------- */
  function leer(texto) {
    const notas = [], r = { notas, med: [], dims: [], filtros: [], fechas: [], desconocidas: [], orden: null, cambio: null, umbral: null, n: null };
    let s = corregir(partir(texto), notas).join(' ');
    r.texto = s;
    r.sigue = /^(y|e|ahora|pero|solo|tambien|ademas)\b/.test(s) || /\bcomparal[oa]s?\b/.test(s);
    s = s.replace(/\b(tardan?|demoran?|tardamos|demoramos) (mas|menos) en (pagar|cobrar)/g, '$2 $1 en $3');
    // Clientes o productos sin movimiento
    const quieto = /\b(?:(?:no|sin) (?:nos |me |se |he |han |ha |hayan |haya |hemos )*(?:compra\w*|pedid\w*|venta|ventas|vend\w*|movimientos?|actividad)|(?:dejaron|dejo|dejado|dejan) de (?:comprar|pedir|vender\w*)|inactiv[oa]s?|perdid[oa]s)\b/;
    if (quieto.test(s)) { r.quieto = true; s = s.replace(quieto, ' '); }
    // Límites: "más de 80 mil", "menor al 15 %"
    const N = '(\\d[\\d.,]*)(?: (mil|millon|millones|k))?(?: (?:%|por ciento|dolares|usd))?';
    for (const [re, op] of [[`(?:mas de|mas que|mayor(?:es)? (?:a|al|de|que)|superior(?:es)? (?:a|al)|sobre|por encima de(?:l)?|supera\\w*(?: los| las| el)?)`, '>'], [`(?:menos de|menos que|menor(?:es)? (?:a|al|de|que)|inferior(?:es)? (?:a|al)|por debajo de(?:l)?)`, '<'], [`(?:al menos|minimo|como minimo)`, '>=']]) {
      const m = s.match(new RegExp(`\\b${re} (?:los |las |el )?${N}(?! (?:dias|meses|semanas|anos)\\b)(?![\\w.,])`));
      if (m && !r.umbral) { r.umbral = { op, v: cifra(m[1], m[2]) }; s = s.replace(m[0], ' '); }
    }
    s = s.replace(/\b(tardan?|demoran?) (mas|menos) de (\d+) dias en pagar\b/, '$1 en pagar $2 de $3 dias');
    const plazo = !r.quieto && s.match(/\b(?:a |hace |con )?(mas|menos) de (\d+) dias(?: de (?:atraso|vencid[oa]s?|mora))?\b/);
    if (plazo) { r.dias = { op: plazo[1] === 'mas' ? '>' : '<', v: +plazo[2] }; s = s.replace(plazo[0], ' '); }
    const banda = s.match(new RegExp(`\\bentre ${N} y ${N}(?![\\w.,])`));
    if (banda && !r.umbral && !/^20\d\d$/.test(banda[1])) { r.umbral = { op: 'entre', v: cifra(banda[1], banda[2] || banda[4]), v2: cifra(banda[3], banda[4]) }; s = s.replace(banda[0], ' '); }
    for (let seguir = true; seguir;) {
      seguir = false;
      for (const [re, f] of REGLAS_FECHA) {
        const m = s.match(re), x = m && f(m, m[0]);
        if (!x) continue;
        // "frente al año anterior": la fecha es la referencia, no el periodo consultado
        if (x.previo && new RegExp(`(vs|versus|contra|frente|respecto|comparad\\w+|que|comparacion|con|compara\\w*)( al?| del?| con| el| la)* ${m[0]}`).test(s)) x.referencia = true;
        x.pos = m.index; r.fechas.push(x); s = s.replace(m[0], ' @ '.repeat(1)); seguir = true; break;
      }
    }
    s = s.replace(/\s+/g, ' ').trim();
    const que = s.match(/\b(menos|mas)\b(?: (?!que\b)[a-z]+){0,3}(?: @)? que (?:en |el |la |lo |las |los |de |del )*@/);
    if (que) { r.cambio = { s: que[1] === 'mas' ? 1 : -1 }; s = s.replace(que[1], ' '); }
    if (/@ menos (?:la |las |lo |los |el )?(?:de |del )?@/.test(s)) { r.cambio = { s: 0 }; s = s.replace(/@ menos/, '@'); }
    if (/\b(un ano antes|interanual)\b/.test(s)) { r.fechas.push({ ...anio(AC - 1), previo: 'anio', referencia: true }); r.cambio = { s: 0 }; s = s.replace(/\bun ano antes\b|\binteranual\b/, ' '); }
    const tope = s.match(/\b(?:top|primer[oa]s) (\d{1,3})\b/) || s.match(/\b(\d{1,3})\b(?= (?:de los |de las )?(?:mejor|mayor|peor|menor|principal|primer|mas|menos|cliente|producto|vendedor|ciudad|categoria|mes|factura))/);
    if (tope && !lexico.has(`${tope[1]} hermanos`.trim() && s.slice(tope.index, tope.index + 10).trim())) { r.n = +tope[1]; s = s.replace(tope[0], /top/.test(tope[0]) ? 'top' : ' '); }

    // Frases del vocabulario, siempre la más larga
    const t = s.split(/\s+/).filter(Boolean), items = [];
    for (let i = 0; i < t.length;) {
      let k = Math.min(6, t.length - i), dato;
      for (; k > 0; k--) if ((dato = lexico.get(t.slice(i, i + k).join(' ')))) break;
      if (dato) { items.push({ ...dato, w: t.slice(i, i + k).join(' '), antes: t[i - 1] }); i += k; continue; }
      if (t[i] !== '@') { if (VACIAS.includes(t[i]) || TIEMPO.slice(-2).includes(t[i])) items.push({ t: 'vacia', w: t[i] }); else r.desconocidas.push(t[i]); }
      i++;
    }
    const util = items.filter((x) => x.t !== 'vacia');
    util.forEach((x, i) => {
      const a = util[i - 1], z = util[i + 1];
      if (x.t === 'orden' && x.w === 'menos' && z?.t === 'valor' && z.antes === 'menos') { x.t = 'no'; }
      if (x.t === 'no' && z?.t !== 'valor') r.desconocidas.push(x.w);
      if (x.t === 'cada' && !['dim', 'valor'].includes(z?.t)) r.desconocidas.push('cada');
      if (x.t === 'med') r.med.push(x);
      else if (x.t === 'dim') {
        // "la ciudad de Quito": el nombre de la dimensión solo anuncia el valor
        if (z?.t === 'valor' && (z.dim === x.id || (x.id === 'cliente' && z.dim === 'tipo' && z.antes === 'tipo')) && !/^(que|cual|cada|por)$/.test(x.antes ?? '')) return;
        if (a?.t === 'contar' && ['cliente', 'producto', 'vendedor', 'ciudad', 'categoria'].includes(x.id)) { r.contar = x.id; return; }
        // "qué vendedor tiene más clientes": lo que sigue a "más" se cuenta
        if (a?.t === 'orden' && /^(mas|menos)$/.test(a.w) && x.plural && r.dims.length && !r.med.length && ['cliente', 'producto', 'ciudad'].includes(x.id)) { r.contar = x.id; return; }
        // "ventas de productos de limpieza": no pide separar por producto
        if (x.id === 'producto' && x.antes === 'de' && z?.t === 'valor' && z.dim === 'categoria') return;
        if (!r.dims.some((d) => d.id === x.id)) r.dims.push({ id: x.id, plural: x.plural, por: a?.t === 'cada' ? 'cada' : x.antes === 'por', w: x.w });
      } else if (x.t === 'valor') {
        const no = a?.t === 'no' || (a?.t === 'valor' && a.negado), dimHijo = DIM[x.dim].hijo;
        x.negado = no;
        if (dimHijo && !no && (/^(que|cual|cuales)$/.test(x.antes ?? '') || a?.t === 'cada' || (a?.t === 'orden' && a.w !== 'mas' && a.w !== 'menos') || (a?.t === 'contar'))) { if (a?.t === 'contar') r.contar = dimHijo; else r.hijo = { id: dimHijo, plural: /s$/.test(x.w), por: a?.t === 'cada' && 'cada' }; }
        const ya = r.filtros.find((f) => f.dim === x.dim && f.no === no);
        if (ya) { ya.v = [...new Set([...ya.v, ...x.v])]; ya.veces++; } else r.filtros.push({ dim: x.dim, v: [...x.v], no, veces: 1, w: x.w });
      } else if (x.t === 'orden') { r.orden = r.orden && x.w === 'mas' ? r.orden : { s: r.orden && a?.w === 'menos' ? -1 : x.s, juicio: x.juicio }; }
      else if (x.t === 'cambio') r.cambio = { s: x.s || r.cambio?.s || 0 };
      else if (x.t === 'parte') r.parte = true;
      else if (x.t === 'promedio') r.promedio = true;
      else if (x.t === 'hay') r.hay = true;
      else if (x.t === 'quien') r.quien = x.id;
    });
    if (r.hijo && !r.dims.some((d) => d.id === r.hijo.id)) r.dims.push(r.hijo);
    return r;
  }

  /* ---------- 2. Planear ---------- */
  function planear(texto, previo) {
    const r = leer(texto), no = (error, extra) => ({ error, desconocidas: r.desconocidas, ...extra });
    for (const [re, motivo] of NO_PUEDO) if (re.test(r.texto)) return no(motivo, { tema: 'limite' });
    if (r.desconocidas.length) {
      const lista = [...new Set(r.desconocidas)].map((x) => `«${x}»`).join(', ');
      return no(`No reconozco ${lista} en esta base, así que prefiero no responder a medias.`);
    }
    // Medidas: "productos más vendidos", "margen de las ventas" piden una sola
    let med = [...new Map(r.med.map((m) => [m.id, m])).values()], T = r.fechas.sort((a, b) => a.pos - b.pos), { dims, filtros, orden, cambio, umbral, n } = r;
    if (med.length > 1) {
      const juntas = (id) => MED[id].palabras.some((p) => new RegExp(`\\b${p} y\\b|\\by (?:las? |los |el |de )?${p}\\b`).test(r.texto));
      med = med.filter((m) => !(m.id === 'ventas' && (m.verbo || !juntas('ventas'))));
      if (med.some((m) => m.id === 'vencido') && !/ y /.test(r.texto)) med = med.filter((m) => m.id !== 'saldo' && m.id !== 'facturas');
    }
    med = med.map((m) => m.id);
    const verboCompra = r.med.some((m) => /^(compr|vend)/.test(m.w));
    if (r.contar) {
      const tabla = DIM[r.contar].tabla, propios = { cliente: ['tipo', 'ciudad', 'region'], producto: ['categoria'], vendedor: [] }[r.contar];
      if (tabla && !T.length && !verboCompra && !umbral && !dims.length && !med.length && filtros.every((f) => propios.includes(f.dim)))
        return { catalogo: r.contar, tabla, filtros, med: [], dims: [], fechas: [], notas: r.notas };
      if (umbral || r.quieto) { dims = [{ id: r.contar, plural: true }]; var contarFilas = true; }
      else { med = [r.contar === 'cliente' ? 'clientes' : `n_${r.contar}`]; }
    }
    let atraso = null;
    if (r.dias) {
      if (med.includes('dias_cobro')) umbral = r.dias;
      else if (r.dias.op === '>' && (!med.length || med.every((m) => ['saldo', 'vencido', 'facturas'].includes(m)) )) { atraso = r.dias.v; med = ['vencido']; }
      else return no(`No sé a qué se refieren los ${r.dias.v} días. Prueba con «cartera vencida de más de 60 días».`);
    }
    const inicial = !med.length;
    if (r.quien && !dims.length && !(previo && r.sigue)) dims = [{ id: r.quien === 'quien' ? (r.med.some((m) => /^compr/.test(m.w)) || med.some((m) => MED[m]?.base === 'cuentas') ? 'cliente' : 'vendedor') : r.quien }];
    if (!dims.length && orden && /^que (?:es lo que )?(?:nos |mas |le |se )*(?:compr|vend)/.test(r.texto)) dims = [{ id: 'producto' }];
    if (med.includes('dias_cobro')) dims = dims.filter((d) => d.id !== 'dia');
    if (!med.length && !dims.length && !filtros.length && !T.length && !cambio && !orden && !r.parte && !r.quieto) return no('No encontré en la pregunta ninguna medida, como ventas, margen o cartera.');
    // Una factura es una medida (cuántas) o una fila (la más alta)
    if (med.length === 1 && med[0] === 'facturas' && !dims.length && (umbral || (orden && !/cuantas/.test(r.texto)))) { med = ['ventas']; dims = [{ id: 'factura', plural: /facturas/.test(r.texto) }]; contarFilas = /cuantas facturas/.test(r.texto); }
    if (umbral && !dims.length) dims = [{ id: 'factura', plural: true }];

    // Conversación: lo que no se dice se toma de la pregunta anterior
    const corta = !med.length && !orden && !r.quieto && !r.contar && (!dims.length || /^por /.test(r.texto));
    let sigue = false;
    if (previo && !previo.catalogo && !previo.quieto && (r.sigue || corta)) {
      sigue = true;
      if (!med.length || r.med.every((m) => m.verbo)) med = previo.med;
      if (!T.length) T = previo.cmp && !cambio ? [] : previo.fechas; else if (cambio && previo.fechas.length === 1 && T.length === 1) T = [previo.fechas[0], T[0]];
      if (!T.length && previo.cmp && !cambio) { T = previo.cmp; cambio = previo.cambio; }
      filtros = [...previo.filtros.filter((f) => !filtros.some((g) => g.dim === f.dim)), ...filtros];
      if (!dims.length) { dims = previo.dims; if (!orden) orden = previo.orden; n ??= previo.n; if (!umbral) umbral = previo.umbral; }
      else if (dims.length === 1 && previo.dims.length === 1 && /^(y )?(tambien|ademas)/.test(r.texto)) dims = [...previo.dims, ...dims];
      if (previo.parte && !inicial === false && !r.parte && dims.length) r.parte = previo.parte === 'grupo';
    }
    const notas = r.notas;
    if (sigue) notas.push('Sigo con la pregunta anterior.');
    if (!med.length && !r.quieto) { med = ['ventas']; if (!r.quien) notas.push('No dijiste qué medir y usé las ventas en dólares.'); }
    if (r.promedio && med.length === 1 && med[0] === 'ventas') {
      const i = dims.findIndex((d) => ['mes', 'dia', 'trimestre', 'anio'].includes(d.id));
      const e = dims.length === 1 && dims[0].por && dims[0].por !== 'cada' ? 0 : -1;
      if (i >= 0) { var porPeriodo = dims[i].id; dims = dims.filter((_, j) => j !== i); } else if (e === 0) { porPeriodo = dims[0].id; dims = []; notas.push(`Sumé las ventas de cada ${DIM[porPeriodo].nombre.toLowerCase()} y saqué el promedio.`); } else { med = ['ticket']; notas.push('Tomé «promedio» como la venta promedio por factura.'); }
    } else if (r.promedio && (MED[med[0]]?.suma || ['facturas', 'clientes'].includes(med[0]))) {
      const i = dims.findIndex((d) => ['mes', 'dia', 'trimestre', 'anio'].includes(d.id));
      if (i >= 0) { porPeriodo = dims[i].id; dims = dims.filter((_, j) => j !== i); } else return no('No sé sobre qué calcular el promedio. Prueba con «promedio mensual de…».');
    }

    if (porPeriodo === 'dia') notas.push('Cuento solo los días con ventas.');

    // Fechas
    if (T.some((x) => x.ini >= FIN || x.fin <= INICIO)) return no(`La base va de enero de ${A0} a ${MESES[MC]} de ${AC}.`, { tema: 'fechas' });
    const soloAnio = T.find((x) => x.u === 'anio'), sinAnio = T.find((x) => x.sinAnio);
    if (T.length === 2 && soloAnio && sinAnio && !cambio) T = [sinAnio.u === 'mes' ? mesDe(+sinAnio.ini.slice(5, 7) - 1, +soloAnio.txt) : tramo(sinAnio.u === 'trimestre' ? 3 : 6, (+sinAnio.ini.slice(5, 7) - 1) / (sinAnio.u === 'trimestre' ? 3 : 6), +soloAnio.txt)];
    if (T.length === 1 && T[0].sinAnio && !cambio && dims.some((d) => d.id === 'anio')) {
      const x = T[0], i = +x.ini.slice(5, 7) - 1;
      T = Array.from({ length: AC - A0 + 1 }, (_, k) => (x.u === 'mes' ? mesDe(i, A0 + k) : tramo(largoDe(x.u), i / largoDe(x.u), A0 + k)));
    }
    if (T.length > 1 && !cambio && new Set(T.map((x) => x.u)).size > 1) {
      const [x, ...otros] = T, i = +x.ini.slice(5, 7) - 1;
      if (x.u === 'mes' && otros.every((o) => o.u === 'anio')) T = [x, ...otros.map((o) => mesDe(i, +o.txt))];
      else return no('No pude combinar esos periodos. Prueba con uno solo o con «entre marzo y junio de 2026».', { tema: 'fechas' });
    }
    T = T.map((x) => ({ ...x, ini: x.ini < INICIO ? INICIO : x.ini }));

    // Comparación entre dos periodos
    const varios = filtros.some((f) => f.veces > 1 && !f.no);
    let cmp = null;
    if (cambio && T.length === 1 && T[0].par) T = T[0].par;
    const ref = T.find((x) => x.referencia);
    if (cambio || ref) {
      let [a, b] = ref ? [T.find((x) => x !== ref), ref] : T;
      const antes = (x) => { const m = { mes: 1, trimestre: 3, semestre: 6, anio: 12 }; const paso = ref?.previo === 'mes' && x.u === 'mes' ? 1 : m[x.u] === 12 ? 12 : 12;
        const ini = iso(+x.ini.slice(0, 4), +x.ini.slice(5, 7) - 1 - paso, +x.ini.slice(8)), fin = iso(+x.fin.slice(0, 4), +x.fin.slice(5, 7) - 1 - paso, +x.fin.slice(8));
        return x.u === 'anio' ? anio(+x.txt - 1) : x.u === 'mes' ? mesDe(+ini.slice(5, 7) - 1, +ini.slice(0, 4)) : { ...x, ini, fin, txt: /\d{4}/.test(x.txt) ? x.txt.replace(/\d{4}/g, (y) => y - 1) : `mismo periodo, un año antes` }; };
      if (T.length < 2 && varios && !cambio?.s && !ref) cambio = null;                       // "compara Quito y Cuenca"
      else {
        if (ref) { a ??= ref.previo === 'mes' ? mesDe(MC, AC) : anio(AC); b = antes(a); }
        else if (a && b) { if (b.u === 'anio' && a.u !== 'anio') b = a.u === 'mes' ? mesDe(+a.ini.slice(5, 7) - 1, +b.txt) : { ...antes(a) }; if (a.ini < b.ini) [a, b] = [b, a]; }
        else { if (!a) notas.push(`Comparé ${AC} con ${AC - 1}.`); a ??= anio(AC); b = antes(a); if (T.length) notas.push(`Comparé con ${b.txt}.`); }
        if (b.ini < INICIO) return no(`No tengo con qué comparar: la base empieza en enero de ${A0}.`, { tema: 'fechas' });
        cmp = [a, b]; T = [];
        if (!dims.length && varios) dims = [{ id: filtros.find((f) => f.veces > 1).dim, plural: true }];
      }
    }
    if (T.length > 1 && !dims.some((d) => DIM[d.id].tiempo) && new Set(T.map((x) => x.u)).size === 1 && DIM[T[0].u]) dims = [...dims, { id: T[0].u }];
    if (!cmp && !dims.length && varios && !r.parte) dims = [{ id: filtros.find((f) => f.veces > 1).dim, plural: true }];
    if (T.some((x) => x.hace) && !r.quieto && T.length === 1) notas.push(`Conté ${T[0].txt}.`);

    // Parte del total
    let parte = null;
    if (r.parte) {
      if (med.length > 1 || (!MED[med[0]]?.suma && med[0] !== 'facturas')) return no(`${MED[med[0]].nombre} no se puede repartir en porcentajes. Prueba con ventas, utilidad o unidades.`);
      const f = filtros.filter((x) => !x.no);
      if (dims.length > 1) return no('Puedo repartir en porcentajes por una sola agrupación a la vez.');
      if (cmp) return no('Puedo comparar periodos o repartir en porcentajes, pero no las dos cosas en una pregunta.');
      parte = dims.length ? 'grupo' : f.length ? 'valor' : null;
      if (!parte) return no('¿Porcentaje de qué? Prueba con «qué porcentaje de las ventas es de Quito».');
    }

    // Lo que la base no puede separar
    const bases = new Set(med.map((m) => MED[m]?.base ?? 'detalle'));
    if (bases.size > 1) return no('Las ventas y la cartera se calculan con tablas distintas. Pregúntalas por separado.', { tema: 'limite' });
    const base = r.quieto ? 'detalle' : dims.some((d) => DIM[d.id].base) ? 'cuentas' : [...bases][0];
    if (dims.some((d) => DIM[d.id].base) && ![...bases].includes('cuentas')) med = ['saldo'];
    const deProducto = [...dims.map((d) => d.id), ...filtros.map((f) => f.dim)].find((d) => DIM[d].une === 'p');
    if (base === 'cuentas' && deProducto) return no('Los cobros se registran por factura, no por producto, así que la cartera no se puede separar por producto ni categoría.', { tema: 'limite' });
    if (dims.length && varios && orden && /\b(mas|menos)\b.* que [a-z]/.test(r.texto)) return no('Todavía no sé restar un valor de otro. Prueba con «ventas de Quito vs Cuenca».', { tema: 'limite' });
    if (dims.some((d) => d.id === 'cliente') && filtros.some((f) => f.no && filtros.some((g) => !g.no && g.dim === f.dim))) return no('Todavía no sé buscar quién compró una cosa y no otra. Prueba con una condición a la vez.', { tema: 'limite' });
    if (r.quieto) {
      const d = dims[0]?.id ?? 'cliente';
      if (!DIM[d].tabla) return no('Puedo buscar clientes, productos o vendedores sin ventas.');
      if (!T.length) { T = [{ ...abierto(mover(CORTE, -90), FIN, 'últimos 90 días') }]; notas.push('Tomé 90 días sin compras como límite.'); }
      return { quieto: d, contarFilas, filtros, fechas: T, med: ['ventas'], dims: [{ id: d, plural: true }], notas };
    }
    // "top 3 productos por ciudad": un orden dentro de cada grupo
    let dentro = null;
    if (dims.length === 2 && !cmp && (n || orden)) {
      const g = dims.find((d) => d.por && !(dims[0] === d && dims[1].por)) ?? dims[1];
      dentro = g.id; dims = [g, dims.find((d) => d !== g)]; n ??= 1; orden ??= { s: 1 };
    }
    if (dims.length > 2) return no('Puedo agrupar por dos cosas a la vez, no más.');
    const invertido = orden?.juicio && ['dias_cobro', 'vencido', 'saldo', 'pct_vencido', 'costo'].includes(med[0]);
    if (orden && dims.length) orden = { s: invertido ? -orden.s : orden.s };
    if (orden && !dims.length && !cmp) return no('No sé qué ordenar. Prueba con «qué producto…» o «qué cliente…».');
    if (dims.length === 1 && orden && !n && !umbral) n = dims[0].plural ? 10 : 5;
    if (med[0] === 'ventas' && /\bvendid[oa]s?\b/.test(r.texto) && dims.some((d) => d.id === 'producto')) notas.push('Medí lo más vendido en dólares, no en unidades.');
    return { med, dims, filtros, fechas: T, cmp, cambio, orden, n, umbral, parte, dentro, porPeriodo, contarFilas, atraso, base, notas, cobradoPorFactura: base === 'cuentas' && (T.length || cmp) };
  }

  /* ---------- 3. Escribir el SQL ---------- */
  const TABLA_DE = { c: ['clientes c', 'c.id = f.cliente_id'], v: ['vendedores v', 'v.id = f.vendedor_id'], p: ['productos p', 'p.id = d.producto_id'] };
  const medida = (id) => MED[id] ?? { nombre: { n_producto: 'Productos distintos', n_vendedor: 'Vendedores', n_ciudad: 'Ciudades', n_categoria: 'Categorías' }[id], tipo: 'entero', base: 'detalle', sql: `COUNT(DISTINCT ${DIM[id.slice(2)].sql})` };
  const alias = (s) => llano(s).replace(/[^a-z0-9]+/g, '_');
  const decimales = { dinero: 2, pct: 2, dias: 2, entero: null };
  const redondo = (e, tipo) => (decimales[tipo] == null ? e : `ROUND(${e}, ${decimales[tipo]})`);
  const cond = (f) => `${DIM[f.dim].sql} ${f.v.length > 1 ? `${f.no ? 'NOT IN' : 'IN'} (${f.v.map(comillas).join(', ')})` : `${f.no ? '<>' : '='} ${comillas(f.v[0])}`}`;
  const cuando = (x) => (x.u === 'dia' ? `f.fecha = '${x.ini}'` : [x.ini > INICIO || x.fin >= FIN ? `f.fecha >= '${x.ini}'` : '', x.fin < FIN || x.ini <= INICIO ? `f.fecha < '${x.fin}'` : ''].filter(Boolean).join(' AND '));

  function desde(p, usadas) {
    const une = new Set(usadas.map((d) => DIM[d].une).filter(Boolean)), l = p.base === 'cuentas' ? ['FROM cuentas f'] : ['FROM detalle d', 'JOIN facturas f ON f.id = d.factura_id'];
    for (const k of ['c', 'v', 'p']) if (une.has(k)) l.push(`JOIN ${TABLA_DE[k][0]} ON ${TABLA_DE[k][1]}`);
    return l;
  }
  function donde(p, fechas, extra = []) {
    const c = [...p.filtros.map(cond), ...extra];
    if (fechas.length === 1) c.unshift(cuando(fechas[0]));
    if (fechas.length > 1) c.unshift(`(${fechas.map((x) => cuando(x)).join('\n    OR ')})`);
    if (['saldo', 'vencido'].includes(p.med[0]) && p.dims.length) c.push('f.saldo > 0');
    if (p.med.length === 1 && p.med[0] === 'vencido' && p.dims.length) c.push(`f.vence < '${CORTE}'`);
    if (p.atraso) c.push(`julianday('${CORTE}') - julianday(f.vence) > ${p.atraso}`);
    return c.length ? [`WHERE ${c.join('\n  AND ')}`] : [];
  }
  const sangrar = (l) => l.join('\n').split('\n').map((x) => `  ${x}`).join('\n');

  function escribir(p) {
    if (p.catalogo) {
      const letra = { cliente: 'c', producto: 'p', vendedor: 'v' }[p.catalogo], nombre = { cliente: 'Clientes', producto: 'Productos', vendedor: 'Vendedores' }[p.catalogo];
      return { sql: [`SELECT COUNT(*) AS ${alias(nombre)}`, `FROM ${p.tabla} ${letra}`, ...(p.filtros.length ? [`WHERE ${p.filtros.map(cond).join('\n  AND ')}`] : [])].join('\n') + ';', cols: [{ nombre: `${nombre} registrados`, tipo: 'entero' }] };
    }
    if (p.quieto) {
      // LEFT JOIN: así también aparecen los que nunca tuvieron una venta
      const D = DIM[p.quieto], propio = { cliente: ['cliente', 'tipo', 'ciudad', 'region'], producto: ['producto', 'categoria'], vendedor: ['vendedor'] }[p.quieto];
      const suyos = p.filtros.filter((f) => propio.includes(f.dim)), ajenos = p.filtros.filter((f) => !propio.includes(f.dim)), llave = { cliente: 'f.cliente_id', producto: 'd.producto_id', vendedor: 'f.vendedor_id' }[p.quieto];
      const x = p.fechas[0], ventas = [`SELECT ${llave} AS id, f.fecha, d.total`, ...desde({ base: 'detalle' }, ajenos.map((f) => f.dim)), ...(ajenos.length ? [`WHERE ${ajenos.map(cond).join('\n  AND ')}`] : [])];
      const l = [`SELECT ${D.sql} AS ${p.quieto}, MAX(h.fecha) AS ultima_venta, ROUND(COALESCE(SUM(h.total), 0), 2) AS ventas_historicas`, `FROM ${TABLA_DE[D.une][0]}`, 'LEFT JOIN (', sangrar(ventas), `) h ON h.id = ${D.une}.id`,
        ...(suyos.length ? [`WHERE ${suyos.map(cond).join('\n  AND ')}`] : []), `GROUP BY ${D.sql}`, `HAVING COUNT(CASE WHEN ${cuando(x).replace(/f\.fecha/g, 'h.fecha')} THEN 1 END) = 0`];
      if (p.contarFilas) return { sql: `SELECT COUNT(*) AS ${p.quieto}s\nFROM (\n${sangrar(l)}\n);`, cols: [{ nombre: `${D.nombre}s sin compras`, tipo: 'entero' }] };
      return { sql: [...l, 'ORDER BY ventas_historicas DESC'].join('\n') + ';', cols: [{ nombre: D.nombre, tipo: 'texto' }, { nombre: 'Última venta', tipo: 'fecha' }, { nombre: 'Ventas de siempre', tipo: 'dinero' }] };
    }
    const usadas = [...p.dims.map((d) => d.id), ...(p.porPeriodo ? [p.porPeriodo] : []), ...p.filtros.map((f) => f.dim)], M0 = p.med.map(medida);
    const expr = (id) => (p.cmp && DIM[id].sql_sin_anio && p.cmp.every((x) => x.u === 'anio') ? DIM[id].sql_sin_anio : DIM[id].sql);
    const G = p.dims.map((d) => ({ id: d.id, sql: expr(d.id), a: d.id === 'anio' ? 'anio' : d.id })), agrupa = G.length ? [`GROUP BY ${G.map((g) => (g.sql.length > 40 ? g.a : g.sql)).join(', ')}`] : [];
    const colsG = G.map((g) => ({ nombre: DIM[g.id].nombre, tipo: g.sql === DIM[g.id].sql_sin_anio ? `${g.id}_solo` : DIM[g.id].tiempo ? g.id : g.id === 'factura' ? 'factura' : 'texto' }));
    const sel = (cs) => `SELECT ${cs.join(',\n       ')}`, mSel = p.med.map((id, i) => `${redondo(M0[i].sql, M0[i].tipo)} AS ${alias(id)}`), a0 = alias(p.med[0]);
    const ordenG = (s) => (DIM[p.dims[0].id].tiempo ? G.map((g) => g.a).join(', ') : DIM[p.dims[0].id].orden || s);
    const tiene = p.umbral ? [p.umbral.op === 'entre' ? `HAVING ${M0[0].sql} BETWEEN ${p.umbral.v} AND ${p.umbral.v2}` : `HAVING ${M0[0].sql} ${p.umbral.op} ${p.umbral.v}`] : [];

    if (p.cmp) {
      const parteDe = (x) => [sel([...G.map((g) => `${g.sql} AS ${g.a}`), `${M0[0].sql} AS valor`]), ...desde(p, usadas), ...donde(p, [x]), ...agrupa];
      const cero = M0[0].suma || M0[0].tipo === 'entero', v = (t) => (cero ? `COALESCE(${t}.valor, 0)` : `${t}.valor`), t = M0[0].tipo;
      const cs = [...G.map((g) => `COALESCE(a.${g.a}, b.${g.a}) AS ${g.a}`), `${redondo(v('a'), t)} AS actual`, `${redondo(v('b'), t)} AS anterior`, `${redondo(`${v('a')} - ${v('b')}`, t)} AS cambio`];
      if (t !== 'pct') cs.push(`ROUND(100.0 * (${v('a')} - ${v('b')}) / NULLIF(b.valor, 0), 1) AS cambio_pct`);
      const l = ['WITH a AS (', `${sangrar(parteDe(p.cmp[0]))}`, '), b AS (', `${sangrar(parteDe(p.cmp[1]))}`, ')', sel(cs), G.length ? `FROM a FULL JOIN b ON ${G.map((g) => `b.${g.a} = a.${g.a}`).join(' AND ')}` : 'FROM a CROSS JOIN b'];
      if (G.length && p.cambio?.s && !p.orden) l.push(`WHERE ${v('a')} ${p.cambio.s > 0 ? '>' : '<'} ${v('b')}`);
      if (G.length) l.push(`ORDER BY ${DIM[p.dims[0].id].tiempo ? G[0].a : p.cambio?.s || p.orden ? `cambio ${(p.cambio?.s || 1) * (p.orden?.s < 0 && !p.cambio?.s ? -1 : 1) < 0 ? 'ASC' : 'DESC'}` : 'actual DESC'}`);
      if (G.length && p.n) l.push(`LIMIT ${p.n}`);
      return { sql: l.join('\n') + ';', cols: [...colsG, { nombre: p.cmp[0].txt, tipo: t }, { nombre: p.cmp[1].txt, tipo: t }, { nombre: 'Cambio', tipo: t === 'pct' ? 'pp' : t, signo: true }, ...(t !== 'pct' ? [{ nombre: 'Cambio %', tipo: 'pct', signo: true }] : [])] };
    }
    if (p.parte === 'valor') {
      const f = [...p.filtros].reverse().find((x) => !x.no), resto = { ...p, filtros: p.filtros.filter((x) => x !== f) }, dentroDe = M0[0].sql.match(/^SUM\((.*)\)$/)?.[1];
      const num = dentroDe ? `SUM(CASE WHEN ${cond(f)} THEN ${dentroDe} ELSE 0 END)` : `COUNT(DISTINCT CASE WHEN ${cond(f)} THEN f.id END)`;
      return { sql: [sel([`ROUND(100.0 * ${num} / ${M0[0].sql}, 2) AS porcentaje`, `${redondo(num, M0[0].tipo)} AS ${a0}`, `${redondo(M0[0].sql, M0[0].tipo)} AS total`]), ...desde(p, usadas), ...donde(resto, p.fechas)].join('\n') + ';', cols: [{ nombre: `Parte de ${f.v.join(', ')}`, tipo: 'pct' }, { nombre: M0[0].nombre, tipo: M0[0].tipo }, { nombre: 'Total', tipo: M0[0].tipo }] };
    }
    if (p.parte === 'grupo') {
      return { sql: [sel([...G.map((g) => `${g.sql} AS ${g.a}`), ...mSel, `ROUND(100.0 * ${M0[0].sql} / SUM(${M0[0].sql}) OVER (), 2) AS porcentaje`]), ...desde(p, usadas), ...donde(p, p.fechas), ...agrupa, `ORDER BY ${ordenG(`${a0} ${p.orden?.s < 0 ? 'ASC' : 'DESC'}`)}`, ...(p.n ? [`LIMIT ${p.n}`] : [])].join('\n') + ';', cols: [...colsG, { nombre: M0[0].nombre, tipo: M0[0].tipo }, { nombre: '% del total', tipo: 'pct' }] };
    }
    if (p.porPeriodo) {
      const P = DIM[p.porPeriodo], l = [sel([...G.map((g) => `${g.sql} AS ${g.a}`), `${P.sql} AS periodo`, `${M0[0].sql} AS valor`]), ...desde(p, usadas), ...donde(p, p.fechas), `GROUP BY ${[...G.map((g) => g.sql), 'periodo'].join(', ')}`];
      return { sql: [sel([...G.map((g) => g.a), `${redondo('AVG(valor)', M0[0].tipo === 'entero' ? 'dias' : M0[0].tipo)} AS promedio`]), 'FROM (', sangrar(l), ')', ...(G.length ? [`GROUP BY ${G.map((g) => g.a).join(', ')}`, 'ORDER BY promedio DESC'] : [])].join('\n') + ';', cols: [...colsG, { nombre: `Promedio por ${P.nombre.toLowerCase()} de ${M0[0].nombre.toLowerCase()}`, tipo: M0[0].tipo }] };
    }
    if (p.dentro) {
      const l = [sel([...G.map((g) => `${g.sql} AS ${g.a}`), ...mSel, `ROW_NUMBER() OVER (PARTITION BY ${G[0].sql} ORDER BY ${M0[0].sql} ${p.orden.s < 0 ? 'ASC' : 'DESC'}) AS puesto`]), ...desde(p, usadas), ...donde(p, p.fechas), ...agrupa, ...tiene];
      return { sql: [`SELECT ${[...G.map((g) => g.a), ...p.med.map(alias)].join(', ')}`, 'FROM (', sangrar(l), ')', `WHERE puesto <= ${p.n}`, `ORDER BY ${G[0].a}, puesto`].join('\n') + ';', cols: [...colsG, ...M0.map((m) => ({ nombre: m.nombre, tipo: m.tipo }))] };
    }
    const l = [sel([...G.map((g) => `${g.sql} AS ${g.a}`), ...mSel]), ...desde(p, usadas), ...donde(p, p.fechas), ...agrupa, ...tiene];
    if (p.contarFilas) { const d = p.dims[0].id; return { sql: `SELECT COUNT(*) AS ${d === 'vendedor' ? 'vendedores' : d === 'ciudad' ? 'ciudades' : `${d}s`}\nFROM (\n${sangrar(l)}\n);`, cols: [{ nombre: `${DIM[d].nombre}${/r$|d$/.test(d) ? 'es' : 's'} que cumplen`, tipo: 'entero' }] }; }
    if (G.length) l.push(`ORDER BY ${p.orden ? `${a0} ${p.orden.s < 0 ? 'ASC' : 'DESC'}` : ordenG(`${a0} DESC`)}`);
    if (p.n && G.length) l.push(`LIMIT ${p.n}`);
    return { sql: l.join('\n') + ';', cols: [...colsG, ...M0.map((m) => ({ nombre: m.nombre, tipo: m.tipo }))] };
  }

  /* ---------- 4. Explicar y redactar ---------- */
  const lista = (v) => (v.length < 2 ? v.join('') : `${v.slice(0, -1).join(', ')} y ${v.at(-1)}`);
  function entendido(p) {
    const c = [];
    if (p.catalogo) c.push(['Contar', { cliente: 'clientes registrados', producto: 'productos registrados', vendedor: 'vendedores registrados' }[p.catalogo]]);
    else if (p.quieto) c.push(['Buscar', `${p.quieto === 'vendedor' ? 'vendedores' : `${p.quieto}s`} sin ventas`]);
    else c.push([p.parte ? 'Porcentaje de' : 'Medida', p.porPeriodo ? `promedio por ${DIM[p.porPeriodo].nombre.toLowerCase()} de ${medida(p.med[0]).nombre.toLowerCase()}` : lista(p.med.map((m) => medida(m).nombre.toLowerCase()))]);
    if (p.dims.length && !p.quieto) c.push([p.contarFilas ? 'Contar' : 'Por', lista(p.dims.map((d) => DIM[d.id].nombre.toLowerCase()))]);
    for (const f of p.filtros) c.push([f.no ? 'Sin contar' : DIM[f.dim].nombre, lista(f.v)]);
    if (p.cmp) c.push(['Comparar', `${p.cmp[0].txt} con ${p.cmp[1].txt}`]);
    else if (!p.catalogo) c.push([p.quieto ? 'Sin ventas en' : 'Periodo', p.fechas.length ? lista(p.fechas.map((x) => x.txt)) : `toda la base (${A0} a ${AC})`]);
    const U = (v) => formato(v, medida(p.med[0]).tipo === 'dinero' ? 'entero_dinero' : medida(p.med[0]).tipo); if (p.umbral) c.push(['Límite', p.umbral.op === 'entre' ? `entre ${U(p.umbral.v)} y ${U(p.umbral.v2)}` : `${{ '>': 'más de', '<': 'menos de', '>=': 'al menos' }[p.umbral.op]} ${U(p.umbral.v)}`]);
    if (p.atraso) c.push(['Atraso', `más de ${p.atraso} días`]);
    if (p.dims.length && (p.orden || p.n) && !p.contarFilas) c.push(['Orden', `${p.cmp && p.cambio?.s < 0 ? 'mayor caída' : p.cmp ? 'mayor cambio' : p.orden?.s < 0 ? 'de menor a mayor' : 'de mayor a menor'}${p.n ? `, ${p.n === 1 ? 'el primero' : `primeros ${p.n}`}` : ''}${p.dentro ? ' de cada grupo' : ''}`]);
    return c;
  }
  const miles = (v, d) => { const [e, f] = Math.abs(v).toFixed(d).split('.'); return e.replace(/\B(?=(\d{3})+(?!\d))/g, '.') + (f ? `,${f}` : ''); };
  function formato(v, tipo, signo) {
    if (v == null) return 'sin dato';
    if (typeof v === 'string') {
      if (tipo === 'mes' && /^\d{4}-\d\d$/.test(v)) return `${MESES[+v.slice(5) - 1]} de ${v.slice(0, 4)}`;
      if (tipo === 'mes_solo') return MESES[+v - 1];
      if (tipo === 'trimestre') return v.replace(/(\d+)-T(\d)/, 'T$2 de $1');
      if ((tipo === 'fecha' || tipo === 'dia') && v.length === 10) return nombreFecha(v);
      return v;
    }
    if (tipo === 'factura') return `Factura ${v}`;
    const d = tipo === 'dinero' ? (Math.abs(v) < 1000 ? 2 : 0) : tipo === 'pct' || tipo === 'pp' || tipo === 'dias' ? 1 : tipo === 'entero' || tipo === 'entero_dinero' ? 0 : Number.isInteger(v) ? 0 : 2, x = miles(v, d);
    const s = v < 0 && +Math.abs(v).toFixed(d) ? '−' : signo && +Math.abs(v).toFixed(d) ? '+' : '';
    return s + (tipo === 'dinero' || tipo === 'entero_dinero' ? `$${x}` : tipo === 'pct' ? `${x} %` : tipo === 'pp' ? `${x} puntos` : tipo === 'dias' ? `${x} días` : x);
  }
  const extremo = (id, menor) => MED[id]?.extremos[menor ? 1 : 0] ?? (menor ? 'el valor más bajo' : 'el valor más alto');
  function redactar(p, cols, filas) {
    const F = (f, i) => formato(f[i], cols[i].tipo, cols[i].signo), may = (s) => s[0].toUpperCase() + s.slice(1);
    if (!filas.length || (filas.length === 1 && filas[0].every((x) => x == null))) return 'No hay datos que cumplan lo que pediste.';
    const cuandoTxt = p.fechas?.length === 1 ? ` (${p.fechas[0].txt})` : '', M = p.med[0] && medida(p.med[0]), que = M?.nombre;
    if (p.catalogo) return `Hay ${F(filas[0], 0)} ${{ cliente: 'clientes', producto: 'productos', vendedor: 'vendedores' }[p.catalogo]} en la base${p.filtros.length ? ` (${lista(p.filtros.flatMap((f) => f.v))})` : ''}.`;
    if (p.contarFilas) return `Son ${F(filas[0], 0)}.`;
    if (p.quieto) return `${filas.length === 1 ? 'Hay 1 caso' : `Hay ${filas.length} casos`}. ${filas.length > 1 ? 'El de más ventas históricas es' : 'Es'} ${filas[0][0]}, ${filas[0][1] ? `con última venta el ${F(filas[0], 1)}` : 'que no registra ninguna venta'}.`;
    if (p.cmp) {
      const g = p.dims.length, f = filas[0], [a, b] = p.cmp, sube = f[g + 2] > 0, verbo = f[g + 2] === 0 ? 'no cambió' : sube ? 'subió' : 'bajó', cuanto = formato(Math.abs(f[g + 2] ?? 0), cols[g + 2].tipo) + (cols[g + 3] && f[g + 3] != null ? ` (${F(f, g + 3)})` : '');
      if (!g) return f[g + 2] === 0 ? `${que}: sin cambios entre ${b.txt} y ${a.txt}.` : `${que}: ${verbo} ${cuanto}, de ${F(f, 1)} en ${b.txt} a ${F(f, 0)} en ${a.txt}.`;
      if (g === 1 && DIM[p.dims[0].id].tiempo && !p.orden && filas.length > 2) { const k = filas.filter((x) => x[3] > 0).length, m = filas.reduce((x, y) => (Math.abs(y[3]) > Math.abs(x[3]) ? y : x)); return `${que}: ${a.txt} supera a ${b.txt} en ${k} de ${filas.length} periodos. El mayor cambio fue en ${F(m, 0)}: ${F(m, 3)}${cols[4] && m[4] != null ? ` (${F(m, 4)})` : ''}.`; }
      if (f[g + 2] == null) return `${que}: ${a.txt} frente a ${b.txt}.`;
      return `${may(F(f, 0))}${g > 1 ? `, ${F(f, 1)},` : ''} ${verbo} ${cuanto} en ${que.toLowerCase()}: de ${F(f, g + 1)} en ${b.txt} a ${F(f, g)} en ${a.txt}.`;
    }
    if (p.parte === 'valor') return `${cols[0].nombre.replace('Parte de ', '')} representa el ${F(filas[0], 0)}: ${F(filas[0], 1)} de ${F(filas[0], 2)}${cuandoTxt}.`;
    const g = p.dims.length;
    if (!g) return `${cols.map((c, i) => `${c.nombre}: ${F(filas[0], i)}`).join('. ')}${cuandoTxt}.`;
    if (p.parte === 'grupo') { const m = filas.reduce((x, y) => (y[2] > x[2] ? y : x)); return `${may(F(m, 0))} es la parte más grande, con el ${F(m, 2)} de ${que.toLowerCase()}${cuandoTxt}.`; }
    if (p.dentro) return `${may(F(filas[0], 0))}: ${F(filas[0], 1)}, con ${F(filas[0], 2)}. El resto está en la tabla.`;
    const total = M.suma && !p.n && !p.umbral && !p.porPeriodo ? filas.reduce((s, f) => s + (f[g] || 0), 0) : null;
    if (filas.length === 1) return `${may(F(filas[0], 0))}: ${F(filas[0], g)}${cuandoTxt}.`;
    if (g === 1 && !p.orden && !p.umbral && DIM[p.dims[0].id].tiempo) { const z = filas.at(-1), alto = filas.reduce((x, y) => (y[1] > x[1] ? y : x)); return `${que}: de ${F(filas[0], 1)} en ${F(filas[0], 0)} a ${F(z, 1)} en ${F(z, 0)}.${alto === z || alto === filas[0] ? '' : ` Lo más alto fue ${F(alto, 1)}, en ${F(alto, 0)}.`}${total != null ? ` Total: ${formato(total, M.tipo)}.` : ''}`; }
    const m = p.orden ? filas[0] : filas.reduce((x, y) => (y[g] > x[g] ? y : x)), etiqueta = may(F(m, 0)) + (g > 1 ? `, ${F(m, 1)}` : '');
    if (p.umbral) return `${filas.length} cumplen. ${p.orden?.s < 0 ? 'El menor' : 'El mayor'} es ${F(m, 0)}, con ${F(m, g)}.`;
    if (g > 1) return `El valor más ${p.orden?.s < 0 ? 'bajo' : 'alto'} es ${F(m, g)}: ${F(m, 0)}, ${F(m, 1)}.${total != null ? ` Total: ${formato(total, M.tipo)}${cuandoTxt}.` : ''}`;
    return `${etiqueta} tiene ${extremo(p.med[0], p.orden?.s < 0)}: ${F(m, g)}${cuandoTxt}.${total != null ? ` Total: ${formato(total, M.tipo)}.` : ''}`;
  }

  function preguntar(texto, previo) {
    const plan = planear(texto, previo);
    if (plan.error) return plan;
    const { sql, cols } = escribir(plan);
    if (plan.cobradoPorFactura) plan.notas.push('En la cartera, el periodo es la fecha de la factura.');
    return { plan, sql, cols, entendido: entendido(plan), notas: plan.notas };
  }
  return { preguntar, redactar, formato, modelo };
}

/** Lee de la base los valores que se pueden nombrar. consultar(sql) devuelve filas como listas. */
function leerCatalogo(consultar) {
  const uno = (c, t) => consultar(`SELECT DISTINCT ${c} FROM ${t} ORDER BY 1`).map((f) => f[0]);
  return { region: uno('region', 'clientes'), ciudad: uno('ciudad', 'clientes'), tipo: uno('tipo', 'clientes'), cliente: uno('nombre', 'clientes'), canal: uno('canal', 'facturas'), categoria: uno('categoria', 'productos'), producto: uno('nombre', 'productos'), vendedor: uno('nombre', 'vendedores') };
}
const api = { crear, leerCatalogo };
if (typeof module !== 'undefined' && module.exports) module.exports = api; else raiz.Motor = api;
})(typeof self !== 'undefined' ? self : this);
