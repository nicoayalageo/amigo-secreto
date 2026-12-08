// Lógica del amigo secreto: sorteo, cifrado y armado del link.
// Funciona igual en el navegador y en Node (para las pruebas).
(function (root) {
  'use strict';
  const C = root.crypto;
  const enc = new TextEncoder();
  const dec = new TextDecoder('utf-8', { fatal: true });
  const ITER = 150000;
  const LARGO = 24;   // bytes máximos de un nombre (se rellena para no delatar el largo)
  const MIN = 3, MAX = 60;
  const ENTRADA = 2 * LARGO + 16; // quién regala + a quién, cifrados, + sello de AES-GCM
  const ENTRADA_V1 = LARGO + 16;

  const b64 = (u8) => btoa(String.fromCharCode(...u8)).replace(/\+/g, '-').replace(/\//g, '_').replace(/=+$/, '');
  const unb64 = (s) => Uint8Array.from(atob(s.replace(/-/g, '+').replace(/_/g, '/')), (c) => c.charCodeAt(0));

  // Deja el número listo para wa.me (solo dígitos, con código de país). Devuelve '' si no sirve.
  function normalizarTelefono(txt) {
    let d = String(txt || '').replace(/\D/g, '').replace(/^00/, '');
    if (d.length === 8) d = '569' + d;                       // celular chileno sin el 9
    else if (d.length === 9 && d[0] === '9') d = '56' + d;   // celular chileno
    return d.length >= 10 && d.length <= 15 ? d : '';
  }
  // La clave de cada persona son los últimos 8 dígitos: así da lo mismo si escribe +56, 9 o nada.
  const claveTelefono = (txt) => {
    const d = String(txt || '').replace(/\D/g, '');
    return d.length >= 8 ? d.slice(-8) : '';
  };

  function azar(n) { // entero uniforme en [0, n)
    const tope = Math.floor(0x100000000 / n) * n, b = new Uint32Array(1);
    do C.getRandomValues(b); while (b[0] >= tope);
    return b[0] % n;
  }
  // Permutación al azar en que nadie se toca a sí mismo: p[i] = índice de quien le toca a i.
  function sortear(n) {
    if (n < 2) throw new Error('Se necesitan al menos 2 personas');
    for (;;) {
      const p = Array.from({ length: n }, (_, i) => i);
      for (let i = n - 1; i > 0; i--) { const j = azar(i + 1); [p[i], p[j]] = [p[j], p[i]]; }
      if (p.every((v, i) => v !== i)) return p;
    }
  }

  async function derivar(clave, sal) {
    const base = await C.subtle.importKey('raw', enc.encode(clave), 'PBKDF2', false, ['deriveKey']);
    return C.subtle.deriveKey({ name: 'PBKDF2', hash: 'SHA-256', salt: sal, iterations: ITER },
      base, { name: 'AES-GCM', length: 256 }, false, ['encrypt', 'decrypt']);
  }
  // Un IV distinto por entrada: dos personas pueden compartir número (y por lo tanto clave).
  const iv = (i) => { const v = new Uint8Array(12); v[11] = i; return v; };

  function validar(gente) {
    const err = [];
    if (gente.length < MIN) err.push(`Agrega al menos ${MIN} participantes.`);
    if (gente.length > MAX) err.push(`Máximo ${MAX} participantes.`);
    const nombres = new Set();
    gente.forEach((g, i) => {
      const n = (g.nombre || '').trim(), k = n.toLowerCase(), f = normalizarTelefono(g.telefono);
      const quien = n || `Participante ${i + 1}`;
      if (!n) err.push(`Falta el nombre del participante ${i + 1}.`);
      else if (enc.encode(n).length > LARGO) err.push(`El nombre "${n}" es muy largo.`);
      else if (nombres.has(k)) err.push(`El nombre "${n}" está repetido.`);
      nombres.add(k);
      if (!f) err.push(`${quien}: el WhatsApp no es válido (usa código de país, ej. +56 9 1234 5678).`);
    });
    return err;
  }

  // Link personal y corto: lleva solo el resultado de una persona, disimulado (no se lee a simple vista).
  // Formato: versión 3 (1) · sal (4) · suma de control (1) · "de\npara\nevento\nmonto\nfecha" mezclado con la sal
  function flujo(sal, n) {
    let x = ((sal[0] << 24) | (sal[1] << 16) | (sal[2] << 8) | sal[3]) >>> 0 || 0x9e3779b9;
    const o = new Uint8Array(n);
    for (let i = 0; i < n; i++) { x ^= x << 13; x >>>= 0; x ^= x >>> 17; x ^= x << 5; x >>>= 0; o[i] = x & 255; }
    return o;
  }
  function crearPersonal(info, de, para) {
    const t = enc.encode([de, para, info.evento, info.monto, info.fecha].map((v) => String(v || '').trim().replace(/\s+/g, ' ')).join('\n'));
    const sal = C.getRandomValues(new Uint8Array(4)), k = flujo(sal, t.length + 1), out = new Uint8Array(6 + t.length);
    let suma = 0;
    t.forEach((b, i) => { suma = (suma + b) & 255; out[6 + i] = b ^ k[i + 1]; });
    out[0] = 3; out.set(sal, 1); out[5] = suma ^ k[0];
    return b64(out);
  }
  // Devuelve { de, para, evento, monto, fecha } o null si el link está dañado.
  function leerPersonal(txt) {
    try {
      const u = unb64(String(txt).trim());
      if (u[0] !== 3 || u.length < 13) return null;
      const n = u.length - 6, k = flujo(u.subarray(1, 5), n + 1), t = new Uint8Array(n);
      let suma = 0;
      for (let i = 0; i < n; i++) { t[i] = u[6 + i] ^ k[i + 1]; suma = (suma + t[i]) & 255; }
      if (suma !== (u[5] ^ k[0])) return null;
      const c = dec.decode(t).split('\n');
      if (c.length !== 5 || !c[0] || !c[1]) return null;
      return { de: c[0], para: c[1], evento: c[2], monto: c[3], fecha: c[4] };
    } catch { return null; }
  }

  // Hace el sorteo y devuelve el texto que va después del # en el link general.
  async function crearSorteo(info, gente) { return (await crearTodo(info, gente)).datos; }
  // Lo mismo, más un link personal por participante (en el mismo orden de la lista).
  async function crearTodo(info, gente) {
    const err = validar(gente);
    if (err.length) throw new Error(err[0]);
    const p = sortear(gente.length), sal = C.getRandomValues(new Uint8Array(12));
    // Se desordena el orden de las entradas para que no diga nada.
    const orden = Array.from({ length: gente.length }, (_, i) => i);
    for (let i = orden.length - 1; i > 0; i--) { const j = azar(i + 1); [orden[i], orden[j]] = [orden[j], orden[i]]; }
    const e = [];
    for (let pos = 0; pos < orden.length; pos++) {
      const i = orden[pos], claro = new Uint8Array(2 * LARGO);
      claro.set(enc.encode(gente[i].nombre.trim()));
      claro.set(enc.encode(gente[p[i]].nombre.trim()), LARGO);
      const k = await derivar(claveTelefono(normalizarTelefono(gente[i].telefono)), sal);
      e.push(new Uint8Array(await C.subtle.encrypt({ name: 'AES-GCM', iv: iv(pos) }, k, claro)));
    }
    // Formato: versión (1) · sal (12) · cantidad (1) · entradas (64 c/u) · datos del evento (JSON)
    const meta = enc.encode(JSON.stringify([(info.evento || '').trim(), (info.monto || '').trim(), info.fecha || '']));
    const out = new Uint8Array(14 + e.length * ENTRADA + meta.length);
    out[0] = 2; out.set(sal, 1); out[13] = e.length;
    e.forEach((c, i) => out.set(c, 14 + i * ENTRADA));
    out.set(meta, 14 + e.length * ENTRADA);
    const personales = gente.map((g, i) => crearPersonal(info, g.nombre, gente[p[i]].nombre));
    return { datos: b64(out), personales };
  }

  // Lee el link. Devuelve null si está dañado o incompleto.
  function leerSorteo(txt) {
    try {
      const u = unb64(String(txt).trim()), v = u[0], n = u[13];
      const ENT = v === 2 ? ENTRADA : ENTRADA_V1, fin = 14 + n * ENT;
      if ((v !== 1 && v !== 2) || n < 2 || u.length <= fin) return null;
      const meta = JSON.parse(dec.decode(u.subarray(fin)));
      if (!Array.isArray(meta) || meta.length !== 3) return null;
      const entradas = Array.from({ length: n }, (_, i) => u.slice(14 + i * ENT, 14 + (i + 1) * ENT));
      return { evento: String(meta[0]), monto: String(meta[1]), fecha: String(meta[2]), sal: u.slice(1, 13), entradas, v };
    } catch { return null; }
  }

  // Devuelve la lista de resultados de ese número: [{ de, para }] (más de uno si el número se comparte).
  // Lista vacía si el número no participa.
  async function revelar(sorteo, telefono) {
    const clave = claveTelefono(telefono), res = [];
    if (!clave) return res;
    const k = await derivar(clave, sorteo.sal);
    const texto = (u) => { let fin = u.indexOf(0); if (fin < 0) fin = u.length; return dec.decode(u.subarray(0, fin)); };
    for (let i = 0; i < sorteo.entradas.length; i++) {
      try {
        const claro = new Uint8Array(await C.subtle.decrypt({ name: 'AES-GCM', iv: sorteo.v === 1 ? iv(0) : iv(i) }, k, sorteo.entradas[i]));
        res.push(sorteo.v === 1 ? { de: '', para: texto(claro) } : { de: texto(claro.subarray(0, LARGO)), para: texto(claro.subarray(LARGO)) });
      } catch { /* no era esta entrada */ }
    }
    return res;
  }

  const api = { normalizarTelefono, claveTelefono, sortear, validar, crearSorteo, crearTodo, crearPersonal, leerPersonal, leerSorteo, revelar, MIN, MAX };
  if (typeof module !== 'undefined' && module.exports) module.exports = api; else root.Amigo = api;
})(typeof globalThis !== 'undefined' ? globalThis : this);
