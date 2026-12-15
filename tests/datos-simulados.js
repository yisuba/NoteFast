// Reemplazo en memoria de datos.js para probar la interfaz sin Firebase ni inicio de sesión.
// La prueba (tests/prueba-ui.mjs) sirve este archivo cuando el navegador pide datos.js.
// Tiene las mismas funciones exportadas que datos.js (y tampoco tiene ninguna para borrar).

export const configurado = true;

const COLS = ["notas", "categorias"];
const db = Object.fromEntries(COLS.map(c => [c, new Map()]));
let prefs = {};
const oyentes = Object.fromEntries(COLS.map(c => [c, new Set()]));
const oyentesPrefs = new Set();
let sesionCb = null;
let n = 0;

const copia = col => [...db[col]].map(([id, d]) => ({ id, ...structuredClone(d) }));
const emitir = col => setTimeout(() => oyentes[col].forEach(cb => cb(copia(col))), 0);
const emitirPrefs = () => setTimeout(() => oyentesPrefs.forEach(cb => cb(structuredClone(prefs))), 0);
const ahora = () => Date.now() + (n++); // reemplaza serverTimestamp()

// Acceso para la prueba: window.__simulado.db, etc.
window.__simulado = {
  db,
  get prefs() { return prefs; },
  // Cambio "desde otro dispositivo"
  cambiarDesdeFuera(col, id, cambios) { db[col].set(id, { ...db[col].get(id), ...cambios, actualizada: ahora() }); emitir(col); }
};

export async function alCambiarSesion(cb) {
  sesionCb = cb;
  setTimeout(() => cb({ uid: "usuario-prueba", nombre: "Usuario de prueba", correo: "prueba@example.com" }), 0);
}
export async function entrar() { sesionCb?.({ uid: "usuario-prueba", nombre: "Usuario de prueba", correo: "prueba@example.com" }); }
export async function salir() { sesionCb?.(null); }

export function escuchar(uid, col, cb) {
  oyentes[col].add(cb);
  setTimeout(() => cb(copia(col)), 0);
  return () => oyentes[col].delete(cb);
}
export function escucharPrefs(uid, cb) {
  oyentesPrefs.add(cb);
  setTimeout(() => cb(structuredClone(prefs)), 0);
  return () => oyentesPrefs.delete(cb);
}

export function crear(uid, col, datos) {
  const id = "id" + (++n);
  db[col].set(id, { ...structuredClone(datos), creada: ahora(), actualizada: ahora() });
  emitir(col);
  return { id, listo: Promise.resolve() };
}
export async function actualizar(uid, col, id, cambios) {
  if (!db[col].has(id)) throw new Error("No existe " + col + "/" + id);
  db[col].set(id, { ...db[col].get(id), ...structuredClone(cambios), actualizada: ahora() });
  emitir(col);
}
export async function guardarPrefs(uid, cambios) { prefs = { ...prefs, ...structuredClone(cambios) }; emitirPrefs(); }
export async function marcarRespaldo() { prefs = { ...prefs, ultimoRespaldo: ahora() }; emitirPrefs(); }
