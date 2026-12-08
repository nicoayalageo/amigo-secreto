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
  assert.ok(A.validar([g('A', '912345671'), g('B', '+56912345671'), g('C', '912345673')]).length, 'teléfono repetido');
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
    const r = await A.revelar(s, p.telefono);
    assert.ok(r && r !== p.nombre, `${p.nombre} recibe a otra persona`);
    assert.ok(gente.some((x) => x.nombre === r));
    tocados.push(r);
  }
  assert.equal(new Set(tocados).size, gente.length, 'cada persona es regalada una sola vez');
  // Distintas formas de escribir el mismo número dan el mismo resultado
  assert.equal(await A.revelar(s, '11112222'), await A.revelar(s, '+56 9 1111 2222'));
  assert.equal(await A.revelar(s, '56 9 3333-4444'), await A.revelar(s, '933334444'));
  // Números ajenos o incompletos no revelan nada
  assert.equal(await A.revelar(s, '912340000'), null);
  assert.equal(await A.revelar(s, '123'), null);
  assert.equal(await A.revelar(s, ''), null);
  // El link no contiene ningún nombre ni teléfono a la vista
  const crudo = Buffer.from(txt, 'base64url').toString('latin1');
  for (const p of gente) {
    assert.ok(!crudo.includes(Buffer.from(p.nombre).toString('latin1')));
    assert.ok(!crudo.includes(A.claveTelefono(p.telefono)));
  }
  // Un link alterado no revela nada
  const roto = Buffer.from(txt, 'base64url'); for (let i = 14; i < 14 + 40 * gente.length; i += 40) roto[i] ^= 1;
  assert.equal(await A.revelar(A.leerSorteo(roto.toString('base64url')), gente[0].telefono), null);

  // Links dañados
  assert.equal(A.leerSorteo(''), null);
  assert.equal(A.leerSorteo('hola'), null);
  assert.equal(A.leerSorteo(txt.slice(0, -20)), null);
  assert.equal(A.leerSorteo(Buffer.from('{"v":2}').toString('base64url')), null);
  assert.equal(A.leerSorteo('%%%'), null);

  // Grupo máximo: el link completo cabe en un QR
  const muchos = Array.from({ length: A.MAX }, (_, i) => g(`Participante número ${i + 1}`, `9${String(10000000 + i)}`));
  const largo = await A.crearSorteo({ evento: 'Un evento con nombre bien largo para probar', monto: '$20.000 máximo', fecha: '2026-12-24' }, muchos);
  const url = 'https://nicoayalageo.github.io/amigo-secreto/#' + largo;
  const qr = qrcode(0, 'L'); qr.addData(url, 'Byte'); qr.make();
  assert.ok(qr.getModuleCount() > 0);
  console.log(`OK · link de ${gente.length} personas: ${txt.length} caracteres · link de ${A.MAX}: ${url.length} caracteres, QR de ${qr.getModuleCount()} módulos`);
})().catch((e) => { console.error("FALLÓ:", e); process.exit(1); });
