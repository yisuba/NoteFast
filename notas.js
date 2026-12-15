// Lógica pura de NoteFast: sin DOM ni Firebase, para probarla con `node --test`.
// Las fechas llegan como Timestamp de Firestore (con toMillis) o como número (pruebas).

export const TZ = "America/Santiago";
export const SIN_CAT = "sin-categoria"; // filtro fijo: notas sin categoría o con una categoría que ya no existe
export const HUES = [215, 150, 335, 265, 25, 50, 190, 165]; // mismos matices que ToDoTasks
export const LARGO_CATEGORIA = 30;
export const LARGO_TITULO = 80;
export const HORAS_RESPALDO_RECIENTE = 24;

// ---------- Fechas ----------

export function ms(v) {
  if (v && typeof v.toMillis === "function") return v.toMillis();
  if (typeof v === "number") return v;
  return null;
}

// Partes de una fecha en hora de Santiago: { anio, mes, dia, hora, min, semana }
function partes(msFecha) {
  const f = new Intl.DateTimeFormat("es-CL", {
    timeZone: TZ, year: "numeric", month: "short", day: "numeric",
    hour: "2-digit", minute: "2-digit", hourCycle: "h23", weekday: "short"
  });
  const p = Object.fromEntries(f.formatToParts(new Date(msFecha)).map(x => [x.type, x.value]));
  return {
    anio: p.year, mes: p.month.replace(".", ""), dia: p.day,
    hora: p.hour, min: p.minute, semana: p.weekday.replace(".", "")
  };
}

// "AAAA-MM-DD" en hora de Santiago
export function diaISO(msFecha) {
  const f = new Intl.DateTimeFormat("en-CA", { timeZone: TZ, year: "numeric", month: "2-digit", day: "2-digit" });
  return f.format(new Date(msFecha));
}

// "hoy, 18:05 hrs", "ayer, 09:12 hrs", "lun 14 dic" o "14 dic 2025"
export function fechaCorta(msFecha, ahora = Date.now()) {
  if (msFecha == null) return "";
  const p = partes(msFecha);
  const hora = `${p.hora}:${p.min} hrs`;
  const dia = diaISO(msFecha);
  if (dia === diaISO(ahora)) return `hoy, ${hora}`;
  if (dia === diaISO(ahora - 86400000)) return `ayer, ${hora}`;
  if (p.anio === partes(ahora).anio) return `${p.semana} ${p.dia} ${p.mes}`;
  return `${p.dia} ${p.mes} ${p.anio}`;
}

// ---------- Texto de las notas ----------

// El título no se guarda: es la primera línea con texto.
export function tituloDe(texto) {
  const linea = String(texto ?? "").split("\n").map(l => l.trim()).find(l => l) ?? "";
  return linea.length > LARGO_TITULO ? linea.slice(0, LARGO_TITULO - 1) + "…" : linea;
}

// Lo que sigue a la línea del título, para la vista previa.
export function cuerpoDe(texto) {
  const lineas = String(texto ?? "").split("\n");
  const i = lineas.findIndex(l => l.trim());
  if (i < 0) return "";
  return lineas.slice(i + 1).join("\n").trim();
}

export const estaVacia = texto => !String(texto ?? "").trim();

// Minúsculas y sin tildes, para buscar "cafe" y encontrar "Café".
export function normalizar(s) {
  return String(s ?? "").normalize("NFD").replace(/[̀-ͯ]/g, "").toLowerCase();
}

// Cada palabra de la búsqueda debe aparecer en el texto o en el nombre de la categoría.
export function coincide(nota, busqueda, nombreCategoria = "") {
  const palabras = normalizar(busqueda).split(/\s+/).filter(Boolean);
  if (!palabras.length) return true;
  const donde = normalizar(nota.texto) + "\n" + normalizar(nombreCategoria);
  return palabras.every(p => donde.includes(p));
}

// ---------- Categorías ----------

export function limpiarNombreCategoria(s) {
  return String(s ?? "").replace(/\s+/g, " ").trim().slice(0, LARGO_CATEGORIA);
}

// Color de la categoría. Sin matiz (sin categoría) se usa gris.
export function colorCategoria(hue, oscuro) {
  if (hue == null) return oscuro ? "hsl(0 0% 45%)" : "hsl(0 0% 62%)";
  return oscuro ? `hsl(${hue} 60% 55%)` : `hsl(${hue} 70% 52%)`;
}

// Matiz para una categoría nueva: el primero que nadie usa, o el siguiente en la rueda.
export function hueSiguiente(categorias) {
  const usados = new Set(categorias.filter(c => !c.eliminada).map(c => c.hue));
  return HUES.find(h => !usados.has(h)) ?? HUES[categorias.length % HUES.length];
}

// Id efectivo para filtrar: vacío o inexistente → SIN_CAT
export function categoriaEfectiva(nota, categorias) {
  const id = nota.categoriaId;
  return id && categorias.some(c => c.id === id) ? id : SIN_CAT;
}

// Conteo de notas activas por categoría efectiva, más "todas" y "papelera".
export function contar(notas, categorias) {
  const r = { todas: 0, papelera: 0, [SIN_CAT]: 0 };
  for (const n of notas) {
    if (n.eliminada) { r.papelera++; continue; }
    r.todas++;
    const c = categoriaEfectiva(n, categorias);
    r[c] = (r[c] ?? 0) + 1;
  }
  return r;
}

// ---------- Lista ----------

// Fijadas primero; dentro de cada grupo, la modificada más recientemente arriba.
export function ordenar(notas) {
  const t = n => ms(n.actualizada) ?? ms(n.creada) ?? 0;
  return [...notas].sort((a, b) => (!!b.fijada - !!a.fijada) || (t(b) - t(a)));
}

// filtro: { vista: "notas" | "papelera", categoria: null | id | SIN_CAT, busqueda }
export function filtrar(notas, categorias, filtro) {
  const nombre = id => categorias.find(c => c.id === id)?.nombre ?? "";
  return ordenar(notas.filter(n => {
    if (filtro.vista === "papelera") { if (!n.eliminada) return false; }
    else {
      if (n.eliminada) return false;
      if (filtro.categoria && categoriaEfectiva(n, categorias) !== filtro.categoria) return false;
    }
    return coincide(n, filtro.busqueda, nombre(n.categoriaId));
  }));
}

// ---------- Respaldo ----------

export function nombreRespaldo(ahora = Date.now()) {
  return `notefast-respaldo-${diaISO(ahora)}.json`;
}

export function respaldoReciente(ultimo, ahora = Date.now()) {
  const m = ms(ultimo);
  return m != null && ahora - m <= HORAS_RESPALDO_RECIENTE * 3600000;
}

// Todo, incluida la papelera. Las fechas van en ISO para que el archivo se pueda leer y restaurar.
export function armarRespaldo(notas, categorias, ahora = Date.now()) {
  const iso = v => { const m = ms(v); return m == null ? null : new Date(m).toISOString(); };
  return {
    app: "NoteFast",
    formato: 1,
    fecha: new Date(ahora).toISOString(),
    categorias: categorias.map(c => ({
      id: c.id, nombre: c.nombre, hue: c.hue ?? null, eliminada: !!c.eliminada,
      creada: iso(c.creada), actualizada: iso(c.actualizada)
    })),
    notas: notas.map(n => ({
      id: n.id, texto: n.texto ?? "", categoriaId: n.categoriaId ?? "", fijada: !!n.fijada,
      eliminada: !!n.eliminada, creada: iso(n.creada), actualizada: iso(n.actualizada)
    }))
  };
}
