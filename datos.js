// Única capa que habla con Firebase. app.js solo usa estas funciones, así que las pruebas
// pueden reemplazar este archivo por una versión en memoria (tests/datos-simulados.js).
//
// Todo lo del usuario vive bajo usuarios/{uid}/...: notas, categorias y ajustes/prefs.
// Aquí no existe ninguna función para borrar documentos: lo eliminado se marca con
// `eliminada: true` (papelera) y se puede restaurar.

import config from "./firebase-config.js";

export const configurado = !String(config.apiKey).startsWith("TU_");

const V = "13.5.0"; // versión de Firebase en gstatic.com
let fb = null; // módulos de Firebase, cargados solo si hay configuración

async function cargar() {
  if (fb) return fb;
  const [appM, authM, fsM] = await Promise.all([
    import(`https://www.gstatic.com/firebasejs/${V}/firebase-app.js`),
    import(`https://www.gstatic.com/firebasejs/${V}/firebase-auth.js`),
    import(`https://www.gstatic.com/firebasejs/${V}/firebase-firestore.js`)
  ]);
  const app = appM.initializeApp(config);
  // Caché local persistente: la app lee y escribe sin conexión y sincroniza al volver la señal.
  let db;
  try {
    db = fsM.initializeFirestore(app, {
      localCache: fsM.persistentLocalCache({ tabManager: fsM.persistentMultipleTabManager() })
    });
  } catch (e) {
    console.warn("Sin caché persistente:", e);
    db = fsM.getFirestore(app);
  }
  fb = { ...authM, ...fsM, auth: authM.getAuth(app), db };
  return fb;
}

const ruta = (uid, col) => fb.collection(fb.db, "usuarios", uid, col);
const refPrefs = uid => fb.doc(fb.db, "usuarios", uid, "ajustes", "prefs");
const sello = () => fb.serverTimestamp();

// ---------- Sesión ----------

export async function alCambiarSesion(cb) {
  await cargar();
  fb.getRedirectResult(fb.auth).catch(() => {}); // por si se entró con redirección
  fb.onAuthStateChanged(fb.auth, u => cb(u ? { uid: u.uid, nombre: u.displayName, correo: u.email } : null));
}

// Ventana emergente; si el entorno no la permite (algunas apps instaladas), redirección.
export async function entrar() {
  await cargar();
  const proveedor = new fb.GoogleAuthProvider();
  try {
    return await fb.signInWithPopup(fb.auth, proveedor);
  } catch (e) {
    const sinVentana = ["auth/popup-blocked", "auth/operation-not-supported-in-this-environment"];
    if (sinVentana.includes(e.code)) return fb.signInWithRedirect(fb.auth, proveedor);
    throw e;
  }
}

export async function salir() {
  await cargar();
  return fb.signOut(fb.auth);
}

// ---------- Lectura en tiempo real ----------

// Mientras el servidor no confirma, serverTimestamp() llega como una estimación local.
const leer = d => ({ id: d.id, ...d.data({ serverTimestamps: "estimate" }) });

// Escucha una colección completa. cb recibe un arreglo de { id, ...campos }.
export function escuchar(uid, col, cb, onError) {
  return fb.onSnapshot(ruta(uid, col), snap => cb(snap.docs.map(leer)), onError);
}

export function escucharPrefs(uid, cb, onError) {
  return fb.onSnapshot(refPrefs(uid), s => cb(s.exists() ? s.data({ serverTimestamps: "estimate" }) : {}), onError);
}

// ---------- Escritura ----------
// Ninguna función se espera desde la interfaz: con mala red (o sin red) la promesa tarda,
// pero el cambio ya está en la caché local y en pantalla. Los errores llegan por la promesa.

// Devuelve el id del documento nuevo sin esperar al servidor.
export function crear(uid, col, datos) {
  const ref = fb.doc(ruta(uid, col));
  const listo = fb.setDoc(ref, { ...datos, creada: sello(), actualizada: sello() });
  return { id: ref.id, listo };
}

export function actualizar(uid, col, id, cambios) {
  return fb.updateDoc(fb.doc(fb.db, "usuarios", uid, col, id), { ...cambios, actualizada: sello() });
}

export function guardarPrefs(uid, cambios) {
  return fb.setDoc(refPrefs(uid), cambios, { merge: true });
}

// Registra la fecha del último respaldo (las reglas de borrado dependen de ella).
export function marcarRespaldo(uid) {
  return fb.setDoc(refPrefs(uid), { ultimoRespaldo: sello() }, { merge: true });
}
