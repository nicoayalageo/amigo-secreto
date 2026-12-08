// Pruebas de la lógica: node test.js
const assert = require('node:assert/strict');
const A = require('./core.js');
const qrcode = require('./qrcode.js');

(async () => {
  // Teléfonos
  assert.equal(A.normalizarTelefono('+56 9 1234 5678'), '56912345678');
  assert.equal(A.normalizarTelefono('912345678'), '56912345678');
  assert.equal(A.normalizarTelefono('12345678'), '56912345678');
  assert.equal(A.normalizarTelefono('0054 9 11 2345-6789'), '5491123456789');
  assert.equal(A.normalizarTelefono('123'), '');
  assert.equal(A.normalizarTelefono(''), '');
  assert.equal(A.claveTelefono('+56 9 1234 5678'), A.claveTelefono('12345678'));

  // Sorteo: nadie se toca a sí mismo, todos reciben, y salen todas las combinaciones
  const vistas = new Set();
  for (let r = 0; r < 3000; r++) {
    const n = 2 + (r % 9), p = A.sortear(n);
    assert.equal(new Set(p).size, n);
    assert.ok(p.every((v, i) => v !== i && v >= 0 && v < n));
    if (n === 4) vistas.add(p.join(''));
  }
  assert.equal(vistas.size, 9, 'con 4 personas existen 9 sorteos posibles');
  assert.throws(() => A.sortear(1));

  // Validación
  const g = (nombre, telefono) => ({ nombre, telefono });
  assert.ok(A.validar([g('A', '912345671'), g('B', '912345672')]).length, 'mínimo 3');
  assert.ok(A.validar([g('A', '912345671'), g('a ', '912345672'), g('C', '912345673')]).length, 'nombre repetido');
  assert.equal(A.validar([g('A', '912345671'), g('B', '+56912345671'), g('C', '912345673')]).length, 0, 'se puede compartir teléfono');
  assert.ok(A.validar([g('A', '91234'), g('B', '912345672'), g('C', '912345673')]).length, 'teléfono corto');
  assert.ok(A.validar([g('', '912345671'), g('B', '912345672'), g('C', '912345673')]).length, 'sin nombre');
  assert.ok(A.validar([g('x'.repeat(25), '912345671'), g('B', '912345672'), g('C', '912345673')]).length, 'nombre largo');
  await assert.rejects(A.crearSorteo({}, [g('A', '912345671')]));

  // Ida y vuelta completa con nombres con tildes y emoji
  const gente = [g('María José', '+56 9 1111 2222'), g('Ñandú 🎄', '9 3333 4444'), g('Iñaki', '55556666'),
    g('Sofía', '+54 9 11 7777-8888'), g('Tomás', '56999990000')];
  const info = { evento: 'Navidad ñoña 2026', monto: '$10.000', fecha: '2026-12-24' };
  const txt = await A.crearSorteo(info, gente);
  assert.match(txt, /^[A-Za-z0-9_-]+$/, 'el link solo usa caracteres seguros');
  const s = A.leerSorteo(txt);
  assert.deepEqual([s.evento, s.monto, s.fecha], [info.evento, info.monto, info.fecha]);
  assert.equal(s.entradas.length, gente.length);
  assert.ok(s.entradas.every((c) => c.length === s.entradas[0].length), 'todas las entradas miden lo mismo');
  const tocados = [];
  for (const p of gente) {
    const rs = await A.revelar(s, p.telefono);
    assert.equal(rs.length, 1); assert.equal(rs[0].de, p.nombre);
    const r = rs[0].para;
    assert.ok(r && r !== p.nombre, `${p.nombre} recibe a otra persona`);
    assert.ok(gente.some((x) => x.nombre === r));
    tocados.push(r);
  }
  assert.equal(new Set(tocados).size, gente.length, 'cada persona es regalada una sola vez');
  // Distintas formas de escribir el mismo número dan el mismo resultado
  assert.deepEqual(await A.revelar(s, '11112222'), await A.revelar(s, '+56 9 1111 2222'));
  assert.deepEqual(await A.revelar(s, '56 9 3333-4444'), await A.revelar(s, '933334444'));
  // Números ajenos o incompletos no revelan nada
  assert.deepEqual(await A.revelar(s, '912340000'), []);
  assert.deepEqual(await A.revelar(s, '123'), []);
  assert.deepEqual(await A.revelar(s, ''), []);
  // El link no contiene ningún nombre ni teléfono a la vista
  const crudo = Buffer.from(txt, 'base64url').toString('latin1');
  for (const p of gente) {
    assert.ok(!crudo.includes(Buffer.from(p.nombre).toString('latin1')));
    assert.ok(!crudo.includes(A.claveTelefono(p.telefono)));
  }
  // Un link alterado no revela nada
  const roto = Buffer.from(txt, 'base64url'); for (let i = 14; i < 14 + 64 * gente.length; i += 64) roto[i] ^= 1;
  assert.deepEqual(await A.revelar(A.leerSorteo(roto.toString('base64url')), gente[0].telefono), []);

  // Número compartido (ej. el abuelo sin WhatsApp usa el de la mamá): se ven ambos resultados, con nombre
  for (let r = 0; r < 20; r++) {
    const fam = [g('Mamá', '+56 9 1111 2222'), g('Tata', '911112222'), g('Nico', '933334444'), g('Sofi', '955556666')];
    const sf = A.leerSorteo(await A.crearSorteo({}, fam));
    assert.equal(new Set(sf.entradas.map((c) => Buffer.from(c).toString('hex'))).size, 4);
    const comp = await A.revelar(sf, '11112222');
    assert.deepEqual(comp.map((x) => x.de).sort(), ['Mamá', 'Tata']);
    assert.ok(comp.every((x) => x.para !== x.de && fam.some((f) => f.nombre === x.para)));
    const solo = await A.revelar(sf, '933334444');
    assert.deepEqual(solo.map((x) => x.de), ['Nico']);
    const todos = [...comp, ...solo, ...(await A.revelar(sf, '955556666'))];
    assert.equal(new Set(todos.map((x) => x.para)).size, 4, 'cada persona es regalada una sola vez');
  }

  // Los links del formato anterior siguen abriendo
  const v1 = 'AXkFpYv7CQmZBO2wmAQmiVefy6DaDbCuyGrP_B7aHgdlb6ijyu3jia2VARqmsbRmXACndqqlqlb51jx_9SM0wUqxwlTeJzlNXYnMOO5gjoedhFe7CRgVErXAaoYqQLgIg7Io3or26RF-1wSjHdeNEeNvHgb-G9Sqy5BX63ShowrEJ_4DAwQzN3vcLsiv-QI3WQMr60wErKX4GW5MajxMBLNK8bdh1w0o3_rpNgPwWyJOYXZpZGFkIDIwMjYiLCIkMTAuMDAwIiwiMjAyNi0xMi0yNCJd';
  assert.deepEqual(await A.revelar(A.leerSorteo(v1), '+56 9 1111 2222'), [{ de: '', para: 'Dani' }]);

  // Links dañados
  assert.equal(A.leerSorteo(''), null);
  assert.equal(A.leerSorteo('hola'), null);
  assert.equal(A.leerSorteo(txt.slice(0, -20)), null);
  assert.equal(A.leerSorteo(Buffer.from('{"v":2}').toString('base64url')), null);
  assert.equal(A.leerSorteo('%%%'), null);

  // Links personales: cortos, uno por persona, coherentes con el link general
  const fam = [g('Ana María', '911112222'), g('Tata', '933334444'), g('Mamá', '933334444'), g('Ñandú José', '+54 9 11 2345 6789')];
  const inf = { evento: 'Navidad 2026', monto: '$10.000', fecha: '2026-12-24' };
  for (let r = 0; r < 200; r++) {
    const todo = await A.crearTodo(inf, fam);
    assert.equal(todo.personales.length, fam.length);
    const para = new Set();
    for (let i = 0; i < fam.length; i++) {
      const x = A.leerPersonal(todo.personales[i]);
      assert.equal(x.de, fam[i].nombre); assert.notEqual(x.para, x.de); para.add(x.para);
      assert.deepEqual([x.evento, x.monto, x.fecha], ['Navidad 2026', '$10.000', '2026-12-24']);
      assert.ok(todo.personales[i].length < 90, 'el link personal es corto');
      assert.ok(!Buffer.from(todo.personales[i], 'base64url').toString('latin1').includes(x.para), 'el nombre no va a la vista');
      if (r < 3) assert.ok((await A.revelar(A.leerSorteo(todo.datos), fam[i].telefono)).some((y) => y.de === x.de && y.para === x.para));
    }
    assert.equal(para.size, fam.length, 'todos reciben regalo');
  }
  const per = A.crearPersonal({ evento: '', monto: '', fecha: '' }, 'Ana', 'Beto');
  assert.deepEqual(A.leerPersonal(per), { de: 'Ana', para: 'Beto', evento: '', monto: '', fecha: '' });
  assert.equal(A.leerPersonal(per.slice(0, -2)), null, 'link personal cortado');
  assert.equal(A.leerPersonal(per.slice(0, -1) + (per.endsWith('A') ? 'B' : 'A')), null, 'link personal alterado');
  assert.equal(A.leerPersonal(txt), null); assert.equal(A.leerSorteo(per), null);
  assert.equal(A.leerPersonal(''), null); assert.equal(A.leerPersonal('%%%'), null);

  // 30 personas caben en un QR; el máximo funciona por link
  const grupo = (n) => Array.from({ length: n }, (_, i) => g(`Participante número ${i + 1}`, `9${String(10000000 + i)}`));
  const ev = { evento: 'Un evento con nombre bien largo para probar', monto: '$20.000 máximo', fecha: '2026-12-24' };
  const url = 'https://nicoayalageo.github.io/amigo-secreto/#' + await A.crearSorteo(ev, grupo(30));
  const qr = qrcode(0, 'L'); qr.addData(url, 'Byte'); qr.make();
  assert.ok(qr.getModuleCount() > 0);
  const sm = A.leerSorteo(await A.crearSorteo(ev, grupo(A.MAX)));
  assert.equal(sm.entradas.length, A.MAX);
  assert.equal((await A.revelar(sm, `9${10000000 + A.MAX - 1}`))[0].de, `Participante número ${A.MAX}`);
  assert.ok(A.validar(grupo(A.MAX + 1)).length, 'sobre el máximo se rechaza');
  console.log(`OK · link personal: ${'https://nicoayalageo.github.io/amigo-secreto/#'.length + per.length}–${'https://nicoayalageo.github.io/amigo-secreto/#'.length + 89} caracteres · link de ${gente.length} personas: ${txt.length} caracteres · link de 30: ${url.length} caracteres, QR de ${qr.getModuleCount()} módulos`);
})().catch((e) => { console.error("FALLÓ:", e); process.exit(1); });
