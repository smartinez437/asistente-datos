/* El asistente en la terminal, con el mismo motor de la página.
     node motor/consola.js "ventas por ciudad en 2026"
     node motor/consola.js --lote < preguntas.json     lo usa pruebas/evaluar.py */
const { execFileSync } = require('child_process'), fs = require('fs'), path = require('path');
const Motor = require('./motor.js'), raiz = path.join(__dirname, '..');
const consultar = (sql) => JSON.parse(execFileSync(process.env.PYTHON || 'python3', ['-c', 'import sqlite3,sys,json; print(json.dumps(sqlite3.connect(sys.argv[1]).execute(sys.argv[2]).fetchall()))', path.join(raiz, 'datos/ventas.db'), sql], { encoding: 'utf8' }));
const motor = Motor.crear(JSON.parse(fs.readFileSync(path.join(raiz, 'modelo/semantico.json'), 'utf8')), Motor.leerCatalogo(consultar));
if (process.argv[2] === '--lote') {
  const salida = JSON.parse(fs.readFileSync(0, 'utf8')).map((charla) => {
    let previo, r;
    for (const p of charla) { r = motor.preguntar(p, previo); previo = r.plan || previo; }
    return r.error ? { error: r.error } : { sql: r.sql, notas: r.notas, entendido: r.entendido };
  });
  console.log(JSON.stringify(salida));
} else {
  const r = motor.preguntar(process.argv.slice(2).join(' '));
  if (r.error) console.log(r.error);
  else { console.log(`${r.sql}\n`); const filas = consultar(r.sql); console.log(motor.redactar(r.plan, r.cols, filas)); for (const f of filas.slice(0, 20)) console.log('  ' + f.map((v, i) => motor.formato(v, r.cols[i].tipo, r.cols[i].signo)).join(' | ')); for (const n of r.notas) console.log(`* ${n}`); }
}
