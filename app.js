// Interfaz de NoteFast. Habla con Firebase solo a través de datos.js.
// La lógica que no necesita el navegador está en notas.js (con pruebas en tests/).

import * as datos from "./datos.js";
import {
  SIN_CAT, HUES, ms, fechaCorta, tituloDe, cuerpoDe, estaVacia, colorCategoria, hueSiguiente,
  limpiarNombreCategoria, contar, filtrar, armarRespaldo, nombreRespaldo
} from "./notas.js";

const $ = id => document.getElementById(id);
const TEMA_LOCAL = "notefast-tema";
const PAUSA_GUARDADO = 900; // ms sin escribir antes de guardar (no se guarda en cada tecla)
const ESCRITORIO = window.matchMedia("(min-width: 900px)");

let uid = null;
let notas = [];
let categorias = [];
let prefs = {};
let unsubs = [];
let filtro = { vista: "notas", categoria: null, busqueda: "" };
let tema = document.documentElement.dataset.tema === "oscuro" ? "oscuro" : "claro";
const oscuro = () => tema === "oscuro";

// ---------- Ayudas de DOM ----------

// Crea un elemento y pone el texto con textContent (nunca innerHTML con datos del usuario).
function el(tag, clase, texto) {
  const n = document.createElement(tag);
  if (clase) n.className = clase;
  if (texto !== undefined) n.textContent = texto;
  return n;
}

function cuadro(color) {
  const q = el("span", "cuadro");
  q.style.background = color;
  return q;
}

const activas = () => categorias
  .filter(c => !c.eliminada)
  .sort((a, b) => a.nombre.localeCompare(b.nombre, "es", { sensitivity: "base" }));
const categoria = id => (id ? categorias.find(c => c.id === id) : null) ?? null;

// Nombre y color para mostrar la categoría de una nota
function etiquetaCategoria(id) {
  const c = categoria(id);
  if (!c) return { nombre: "Sin categoría", color: colorCategoria(null, oscuro()) };
  return { nombre: c.nombre + (c.eliminada ? " (en papelera)" : ""), color: colorCategoria(c.hue, oscuro()) };
}

// ---------- Avisos y confirmaciones ----------

let avisoTimer = null;
function avisar(texto, deshacer = null, esError = false) {
  const a = $("aviso");
  $("aviso-texto").textContent = texto;
  a.classList.toggle("error", esError);
  const b = $("aviso-deshacer");
  b.hidden = !deshacer;
  b.onclick = () => { ocultarAviso(); deshacer?.(); };
  a.hidden = false;
  clearTimeout(avisoTimer);
  avisoTimer = setTimeout(ocultarAviso, deshacer || esError ? 7000 : 3000);
}
function ocultarAviso() { $("aviso").hidden = true; }

function errorGuardar(e) {
  console.error(e);
  avisar("No se pudo guardar: " + (e?.message || e), null, true);
}
function errorLeer(e) {
  console.error(e);
  avisar("No se pudieron leer las notas: " + (e?.message || e), null, true);
}
// Las escrituras no se esperan: la pantalla ya cambió y el error, si llega, se avisa.
const vigilar = p => { p?.catch?.(errorGuardar); };

function confirmar(mensaje, textoBoton = "Aceptar") {
  return new Promise(resolve => {
    const dlg = $("dlg-confirmar");
    $("confirmar-texto").textContent = mensaje;
    $("confirmar-ok").textContent = textoBoton;
    // Los botones resuelven directamente (sin esperar el evento "close"); Esc cuenta como cancelar
    const terminar = ok => { dlg.close(); resolve(ok); };
    $("confirmar-ok").onclick = () => terminar(true);
    $("confirmar-cancelar").onclick = () => terminar(false);
    dlg.oncancel = e => { e.preventDefault(); terminar(false); };
    dlg.showModal();
  });
}

// ---------- Menú flotante (solo uno abierto a la vez) ----------

let menuAncla = null;

// opciones: [{ texto, color?, actual?, peligro?, accion }] o "sep"
function abrirMenu(ancla, opciones) {
  if (menuAncla === ancla) { cerrarMenu(); return; }
  cerrarMenu();
  const m = $("menu-flotante");
  m.replaceChildren();
  for (const o of opciones) {
    if (o === "sep") { m.append(el("hr", "menu-sep")); continue; }
    const b = el("button", "menu-op" + (o.actual ? " actual" : "") + (o.peligro ? " peligro-txt" : ""));
    b.type = "button";
    if (o.color) b.append(cuadro(o.color));
    b.append(el("span", "", o.texto));
    b.onclick = () => { cerrarMenu(); o.accion(); };
    m.append(b);
  }
  m.hidden = false;
  // Debajo del botón, sin salirse de la pantalla; arriba si no cabe
  const r = ancla.getBoundingClientRect();
  const w = m.offsetWidth, h = m.offsetHeight;
  const izq = Math.max(8, Math.min(r.left, window.innerWidth - w - 8));
  const arriba = r.bottom + 6 + h > window.innerHeight && r.top - 6 - h > 0;
  m.style.left = izq + "px";
  m.style.top = (arriba ? r.top - 6 - h : r.bottom + 6) + "px";
  menuAncla = ancla;
  ancla.setAttribute("aria-expanded", "true");
}

function cerrarMenu() {
  if (!menuAncla) return;
  menuAncla.setAttribute("aria-expanded", "false");
  menuAncla = null;
  $("menu-flotante").hidden = true;
}

document.addEventListener("pointerdown", e => {
  if (menuAncla && !$("menu-flotante").contains(e.target) && !menuAncla.contains(e.target)) cerrarMenu();
});
window.addEventListener("resize", cerrarMenu);

// Menú para elegir la categoría de una nota
function menuCategoria(ancla, actualId, alElegir) {
  const actual = categoria(actualId);
  const ops = [{
    texto: "Sin categoría", color: colorCategoria(null, oscuro()),
    actual: !actual || actual.eliminada, accion: () => alElegir("")
  }];
  for (const c of activas()) {
    ops.push({ texto: c.nombre, color: colorCategoria(c.hue, oscuro()), actual: c.id === actualId, accion: () => alElegir(c.id) });
  }
  ops.push("sep", { texto: "+ Crear categoría", accion: () => dialogoCategoria(null, alElegir) });
  abrirMenu(ancla, ops);
}

function pintarChip(boton, catId) {
  const { nombre, color } = etiquetaCategoria(catId);
  boton.replaceChildren(cuadro(color), el("span", "", nombre));
  boton.title = "Categoría: " + nombre;
}

// ---------- Hoja: un cuadro de texto ligado a una nota, con guardado automático ----------

class Hoja {
  constructor(textarea, estado, chip) {
    this.ta = textarea;
    this.estadoEl = estado;
    this.chip = chip;
    this.id = null;          // null mientras la nota no exista
    this.guardado = "";      // último texto enviado a Firestore
    this.categoriaId = "";
    this.timer = null;
    textarea.addEventListener("input", () => this.programar());
    textarea.addEventListener("blur", () => this.guardarYa());
  }

  estado(t) { this.estadoEl.textContent = t; }
  textoGuardado() { return navigator.onLine ? "Guardado" : "Guardado en este dispositivo"; }
  pendiente() { return this.timer !== null; }

  programar() {
    clearTimeout(this.timer);
    this.estado("…");
    this.timer = setTimeout(() => this.guardarYa(), PAUSA_GUARDADO);
  }

  // Guarda de inmediato si hay cambios. Una nota nueva solo se crea cuando tiene texto.
  guardarYa() {
    clearTimeout(this.timer);
    this.timer = null;
    if (!uid) return;
    const texto = this.ta.value;
    if (texto === this.guardado) { this.estado(this.id ? this.textoGuardado() : ""); return; }
    if (!this.id) {
      if (estaVacia(texto)) { this.estado(""); return; }
      const { id, listo } = datos.crear(uid, "notas", { texto, categoriaId: this.categoriaId, fijada: false, eliminada: false });
      this.id = id;
      vigilar(listo);
    } else {
      vigilar(datos.actualizar(uid, "notas", this.id, { texto }));
    }
    this.guardado = texto;
    this.estado(this.textoGuardado());
  }

  nueva(categoriaId = "") {
    clearTimeout(this.timer);
    this.timer = null;
    this.id = null;
    this.guardado = "";
    this.ta.value = "";
    this.categoriaId = categoriaId;
    this.estado("");
    pintarChip(this.chip, categoriaId);
  }

  cargar(n) {
    clearTimeout(this.timer);
    this.timer = null;
    this.id = n.id;
    this.ta.value = n.texto ?? "";
    this.guardado = this.ta.value;
    this.categoriaId = n.categoriaId ?? "";
    this.estado("");
    pintarChip(this.chip, this.categoriaId);
  }

  ponerCategoria(id) {
    this.categoriaId = id;
    if (this.id) vigilar(datos.actualizar(uid, "notas", this.id, { categoriaId: id }));
    pintarChip(this.chip, id);
  }

  // Si la nota cambió en otro dispositivo y aquí no se está escribiendo, se muestra el cambio.
  sincronizar() {
    if (!this.id) return;
    const n = notas.find(x => x.id === this.id);
    if (!n) return;
    if (n.categoriaId !== undefined && n.categoriaId !== this.categoriaId) this.categoriaId = n.categoriaId;
    if (document.activeElement !== this.ta && !this.pendiente() && n.texto !== this.guardado) {
      this.ta.value = n.texto ?? "";
      this.guardado = this.ta.value;
    }
    pintarChip(this.chip, this.categoriaId);
  }
}

const captura = new Hoja($("captura"), $("captura-estado"), $("captura-cat"));
const editor = new Hoja($("editor-texto"), $("editor-estado"), $("editor-cat"));

// Categoría para una nota nueva: la que se está mirando, si es una categoría real.
function categoriaPorDefecto() {
  const c = categoria(filtro.categoria);
  return filtro.vista === "notas" && c && !c.eliminada ? c.id : "";
}

// ---------- Nueva nota (cuadro de arriba) ----------

function terminarCaptura() {
  captura.guardarYa();
  const habia = captura.id;
  captura.nueva(categoriaPorDefecto());
  return habia;
}

$("captura-listo").onclick = () => {
  if (terminarCaptura()) avisar("Nota guardada");
  enfocarCaptura();
};
$("captura").addEventListener("keydown", e => {
  if (e.key === "Enter" && (e.ctrlKey || e.metaKey)) { e.preventDefault(); $("captura-listo").click(); }
});
$("captura-cat").onclick = e => menuCategoria(e.currentTarget, captura.categoriaId, id => captura.ponerCategoria(id));

function enfocarCaptura() {
  if (filtro.vista === "notas" && !editorAbierto && !$("pantalla-app").hidden) {
    $("captura").focus({ preventScroll: true });
  }
}

// ---------- Editor ----------

let editorAbierto = false;

function abrirEditor(nota) {
  cerrarMenu();
  terminarCaptura();
  if (nota) editor.cargar(nota);
  else editor.nueva(categoriaPorDefecto());
  $("editor").hidden = false;
  editorAbierto = true;
  // El botón "atrás" del celular cierra el editor. En algunos marcos (vistas previas) el historial
  // no está permitido; ahí el editor se cierra solo con ← o Esc.
  try { history.pushState({ editor: true }, ""); } catch {}
  pintarTituloEditor();
  if (!nota || ESCRITORIO.matches) {
    const ta = editor.ta;
    ta.focus();
    ta.setSelectionRange(ta.value.length, ta.value.length);
  }
}

function cerrarEditor({ desdeHistorial = false } = {}) {
  if (!editorAbierto) return;
  editorAbierto = false;
  cerrarMenu();
  editor.guardarYa();
  const id = editor.id;
  const vacia = estaVacia(editor.ta.value);
  $("editor").hidden = true;
  editor.nueva();
  if (id && vacia) enviarAPapelera(id, "Nota vacía enviada a la papelera");
  if (!desdeHistorial && history.state?.editor) history.back();
}

window.addEventListener("popstate", () => { if (editorAbierto) cerrarEditor({ desdeHistorial: true }); });

function pintarTituloEditor() {
  $("editor-titulo").textContent = tituloDe(editor.ta.value) || (editor.id ? "(sin título)" : "Nota nueva");
}
$("editor-texto").addEventListener("input", pintarTituloEditor);
$("editor-cerrar").onclick = () => cerrarEditor();
$("editor-cat").onclick = e => menuCategoria(e.currentTarget, editor.categoriaId, id => editor.ponerCategoria(id));

$("editor-menu").onclick = e => {
  editor.guardarYa();
  const n = notas.find(x => x.id === editor.id);
  const ops = [];
  if (n) {
    ops.push({ texto: n.fijada ? "Desfijar" : "Fijar arriba", accion: () => vigilar(datos.actualizar(uid, "notas", n.id, { fijada: !n.fijada })) });
  }
  ops.push({
    texto: "Copiar texto",
    accion: () => navigator.clipboard?.writeText(editor.ta.value)
      .then(() => avisar("Texto copiado"), () => avisar("No se pudo copiar", null, true))
  });
  if (n) {
    ops.push("sep", {
      texto: "Enviar a la papelera", peligro: true,
      // Se suelta la nota antes de cerrar, para que el cierre no la trate como "nota vacía"
      accion: () => { editor.guardarYa(); editor.id = null; cerrarEditor(); enviarAPapelera(n.id); }
    });
  }
  abrirMenu(e.currentTarget, ops);
};

// ---------- Papelera (nada se borra de forma definitiva) ----------

function enviarAPapelera(id, texto = "Nota enviada a la papelera") {
  vigilar(datos.actualizar(uid, "notas", id, { eliminada: true }));
  avisar(texto, () => vigilar(datos.actualizar(uid, "notas", id, { eliminada: false })));
}

function categoriaAPapelera(c) {
  vigilar(datos.actualizar(uid, "categorias", c.id, { eliminada: true }));
  if (filtro.categoria === c.id) elegirFiltro("notas", null);
  avisar(`Categoría "${c.nombre}" enviada a la papelera`, () => vigilar(datos.actualizar(uid, "categorias", c.id, { eliminada: false })));
}

// ---------- Categorías ----------

function dialogoCategoria(cat, alCrear = null) {
  const dlg = $("dlg-categoria");
  let hue = cat?.hue ?? hueSiguiente(categorias);
  $("dlg-cat-titulo").textContent = cat ? "Editar categoría" : "Nueva categoría";
  $("cat-ok").textContent = cat ? "Guardar" : "Crear";
  $("cat-nombre").value = cat?.nombre ?? "";

  const pintarColores = () => {
    $("cat-colores").replaceChildren(...HUES.map((h, i) => {
      const b = el("button", "color-op" + (h === hue ? " activo" : ""));
      b.type = "button";
      b.style.background = colorCategoria(h, oscuro());
      b.setAttribute("aria-label", `Color ${i + 1}`);
      b.setAttribute("aria-pressed", String(h === hue));
      b.onclick = () => { hue = h; pintarColores(); };
      return b;
    }));
  };
  pintarColores();

  $("form-categoria").onsubmit = e => {
    e.preventDefault();
    const nombre = limpiarNombreCategoria($("cat-nombre").value);
    if (!nombre) { $("cat-nombre").focus(); return; }
    const repetida = activas().some(c => c.id !== cat?.id && c.nombre.toLowerCase() === nombre.toLowerCase());
    if (repetida) { avisar("Ya existe una categoría con ese nombre", null, true); return; }
    if (cat) {
      vigilar(datos.actualizar(uid, "categorias", cat.id, { nombre, hue }));
    } else {
      const { id, listo } = datos.crear(uid, "categorias", { nombre, hue, eliminada: false });
      vigilar(listo);
      alCrear?.(id);
    }
    dlg.close();
  };
  $("cat-cancelar").onclick = () => dlg.close();
  dlg.showModal();
  $("cat-nombre").focus();
}

$("btn-crear-cat").onclick = () => dialogoCategoria(null);

// ---------- Menú lateral ----------

const barraAbierta = () => ESCRITORIO.matches
  ? !$("pantalla-app").classList.contains("sin-barra")
  : $("barra").classList.contains("abierta");

function abrirBarra(abrir) {
  if (ESCRITORIO.matches) {
    $("pantalla-app").classList.toggle("sin-barra", !abrir);
  } else {
    $("barra").classList.toggle("abierta", abrir);
    $("fondo-barra").hidden = !abrir;
  }
  $("btn-menu").setAttribute("aria-expanded", String(abrir));
}

$("btn-menu").onclick = () => abrirBarra(!barraAbierta());
$("fondo-barra").onclick = () => abrirBarra(false);
ESCRITORIO.addEventListener("change", () => {
  $("barra").classList.remove("abierta");
  $("fondo-barra").hidden = true;
  $("pantalla-app").classList.remove("sin-barra");
});

function elegirFiltro(vista, cat = null) {
  filtro.vista = vista;
  filtro.categoria = cat;
  if (!ESCRITORIO.matches) abrirBarra(false);
  if (!captura.id && estaVacia(captura.ta.value)) captura.nueva(categoriaPorDefecto());
  render();
  window.scrollTo(0, 0);
}

document.querySelector('[data-filtro="todas"]').onclick = () => elegirFiltro("notas", null);
document.querySelector('[data-filtro="papelera"]').onclick = () => elegirFiltro("papelera", null);
$("titulo-app").onclick = () => {
  $("buscar").value = "";
  filtro.busqueda = "";
  elegirFiltro("notas", null);
  enfocarCaptura();
};

function itemCategoria(id, nombre, color, conteo, activo) {
  const b = el("button", "nav-item" + (activo ? " activo" : ""));
  b.type = "button";
  b.append(cuadro(color), el("span", "nombre", nombre), el("span", "conteo", conteo ? String(conteo) : ""));
  b.onclick = () => elegirFiltro("notas", id);
  return b;
}

function pintarBarra() {
  const n = contar(notas, categorias);
  $("conteo-todas").textContent = n.todas;
  $("conteo-papelera").textContent = n.papelera || "";
  document.querySelector('[data-filtro="todas"]').classList.toggle("activo", filtro.vista === "notas" && !filtro.categoria);
  document.querySelector('[data-filtro="papelera"]').classList.toggle("activo", filtro.vista === "papelera");

  const filas = [itemCategoria(SIN_CAT, "Sin categoría", colorCategoria(null, oscuro()), n[SIN_CAT],
    filtro.vista === "notas" && filtro.categoria === SIN_CAT)];
  for (const c of activas()) {
    const fila = el("div", "nav-cat");
    const menu = el("button", "menu-btn", "⋮");
    menu.type = "button";
    menu.setAttribute("aria-label", "Opciones de " + c.nombre);
    menu.onclick = e => abrirMenu(e.currentTarget, [
      { texto: "Cambiar nombre y color", accion: () => dialogoCategoria(c) },
      "sep",
      { texto: "Enviar a la papelera", peligro: true, accion: () => categoriaAPapelera(c) }
    ]);
    fila.append(itemCategoria(c.id, c.nombre, colorCategoria(c.hue, oscuro()), n[c.id],
      filtro.vista === "notas" && filtro.categoria === c.id), menu);
    filas.push(fila);
  }
  $("nav-categorias").replaceChildren(...filas);
}

// ---------- Lista de notas ----------

function tituloVista() {
  if (filtro.vista === "papelera") return "Papelera";
  if (filtro.categoria === SIN_CAT) return "Sin categoría";
  return categoria(filtro.categoria)?.nombre ?? "Todas las notas";
}

function tarjeta(n) {
  const enPapelera = filtro.vista === "papelera";
  const t = el("article", "nota ventana" + (enPapelera ? " en-papelera" : ""));
  t.append(el("div", "anillado"));

  const hoja = el("div", "nota-hoja renglones");
  const titulo = tituloDe(n.texto);
  hoja.append(el("div", "nota-titulo" + (titulo ? "" : " vacio"), titulo || "(sin título)"));
  const cuerpo = cuerpoDe(n.texto);
  if (cuerpo) hoja.append(el("div", "nota-texto", cuerpo));

  const { nombre, color } = etiquetaCategoria(n.categoriaId);
  const meta = el("div", "nota-meta");
  meta.append(cuadro(color), el("span", "cat-nombre", nombre));
  if (n.fijada && !enPapelera) meta.append(el("span", "marca-fijada", "Fijada"));
  meta.append(el("span", "fecha", fechaCorta(ms(n.actualizada) ?? ms(n.creada))));
  hoja.append(meta);
  t.append(hoja);

  if (enPapelera) {
    const acciones = el("div", "nota-acciones");
    const restaurar = el("button", "", "Restaurar");
    restaurar.type = "button";
    restaurar.onclick = () => {
      vigilar(datos.actualizar(uid, "notas", n.id, { eliminada: false }));
      avisar("Nota restaurada");
    };
    acciones.append(restaurar);
    t.append(acciones);
  } else {
    t.tabIndex = 0;
    t.setAttribute("role", "button");
    t.setAttribute("aria-label", "Abrir nota: " + (titulo || "sin título"));
    t.onclick = () => abrirEditor(n);
    t.onkeydown = e => { if (e.key === "Enter" || e.key === " ") { e.preventDefault(); abrirEditor(n); } };
  }
  return t;
}

function pintarLista() {
  const papelera = filtro.vista === "papelera";
  $("titulo-vista").textContent = tituloVista();
  $("bloque-captura").hidden = papelera;
  $("info-papelera").hidden = !papelera;

  const visibles = filtrar(notas, categorias, filtro);
  const lista = $("lista");
  const fijadas = papelera ? [] : visibles.filter(n => n.fijada);
  const otras = papelera ? visibles : visibles.filter(n => !n.fijada);
  const piezas = [];
  if (fijadas.length) {
    piezas.push(el("h3", "grupo", "Fijadas"), ...fijadas.map(tarjeta));
    if (otras.length) piezas.push(el("h3", "grupo", "Otras"));
  }
  piezas.push(...otras.map(tarjeta));
  if (!visibles.length) {
    const msg = filtro.busqueda ? "No hay notas que coincidan con la búsqueda."
      : papelera ? "La papelera está vacía."
      : "Todavía no hay notas aquí. Escribe la primera arriba.";
    piezas.push(el("p", "vacio-lista", msg));
  }
  lista.replaceChildren(...piezas);

  // Categorías en la papelera
  const enPapelera = papelera ? categorias.filter(c => c.eliminada) : [];
  const cats = enPapelera.map(c => {
    const fila = el("div", "cat-papelera ventana");
    const b = el("button", "", "Restaurar");
    b.type = "button";
    b.onclick = () => { vigilar(datos.actualizar(uid, "categorias", c.id, { eliminada: false })); avisar("Categoría restaurada"); };
    fila.append(cuadro(colorCategoria(c.hue, oscuro())), el("span", "nombre", "Categoría: " + c.nombre), b);
    return fila;
  });
  $("papelera-cats").replaceChildren(...cats);
}

$("buscar").addEventListener("input", e => { filtro.busqueda = e.target.value; pintarLista(); });

function render() {
  if (!uid) return;
  pintarBarra();
  pintarLista();
  pintarChip(captura.chip, captura.categoriaId);
  pintarChip(editor.chip, editor.categoriaId);
  pintarRespaldo();
}

function alCambiarDatos() {
  // Si la categoría que se estaba mirando ya no existe o se fue a la papelera, volver a todas.
  if (filtro.categoria && filtro.categoria !== SIN_CAT && !activas().some(c => c.id === filtro.categoria)) {
    filtro.categoria = null;
  }
  captura.sincronizar();
  if (editorAbierto) { editor.sincronizar(); pintarTituloEditor(); }
  render();
}

// ---------- Tema ----------

function aplicarTema(t, guardar) {
  tema = t === "oscuro" ? "oscuro" : "claro";
  document.documentElement.dataset.tema = tema;
  $("meta-tema").content = oscuro() ? "#0F380F" : "#C3C8CE";
  $("switch-tema").setAttribute("aria-checked", String(oscuro()));
  try { localStorage.setItem(TEMA_LOCAL, tema); } catch {}
  if (guardar && uid) vigilar(datos.guardarPrefs(uid, { tema }));
  render();
}
$("switch-tema").onclick = () => aplicarTema(oscuro() ? "claro" : "oscuro", true);

// ---------- Respaldo ----------
// Se descarga al dispositivo (carpeta de descargas). Nunca se guarda en la carpeta del repositorio.

function pintarRespaldo() {
  const m = ms(prefs.ultimoRespaldo);
  $("texto-respaldo").textContent = (m ? "Último: " + fechaCorta(m) + "." : "Aún no hay respaldos.")
    + " Queda en la carpeta de descargas de este dispositivo.";
}

$("btn-respaldo").onclick = () => {
  captura.guardarYa();
  editor.guardarYa();
  const contenido = JSON.stringify(armarRespaldo(notas, categorias), null, 2);
  const url = URL.createObjectURL(new Blob([contenido], { type: "application/json" }));
  const a = el("a");
  a.href = url;
  a.download = nombreRespaldo();
  document.body.append(a);
  a.click();
  a.remove();
  setTimeout(() => URL.revokeObjectURL(url), 10000);
  vigilar(datos.marcarRespaldo(uid));
  avisar(`Respaldo descargado: ${notas.length} notas`);
};

// ---------- Sesión ----------

function mostrar(pantalla) {
  for (const p of ["cargando", "sin-config", "login"]) $("pantalla-" + p).hidden = p !== pantalla;
  const app = pantalla === "app";
  $("pantalla-app").hidden = !app;
  $("btn-menu").hidden = !app;
  $("btn-nueva").hidden = !app;
}

function alCambiarSesion(u) {
  unsubs.forEach(f => f());
  unsubs = [];
  if (!u) {
    uid = null;
    notas = [];
    categorias = [];
    prefs = {};
    mostrar("login");
    return;
  }
  uid = u.uid;
  $("usuario").textContent = u.correo || u.nombre || "";
  mostrar("app");
  $("switch-tema").setAttribute("aria-checked", String(oscuro()));
  captura.nueva("");
  unsubs.push(datos.escuchar(uid, "notas", d => { notas = d; alCambiarDatos(); }, errorLeer));
  unsubs.push(datos.escuchar(uid, "categorias", d => { categorias = d; alCambiarDatos(); }, errorLeer));
  unsubs.push(datos.escucharPrefs(uid, p => {
    prefs = p;
    if (p.tema && p.tema !== tema) aplicarTema(p.tema, false); // tema elegido en otro dispositivo
    pintarRespaldo();
  }, errorLeer));
  render();
  // Atajo "Nueva nota" del ícono instalado (manifest): abre el editor vacío
  if (new URLSearchParams(location.search).has("nueva")) {
    history.replaceState(null, "", location.pathname);
    abrirEditor(null);
  } else {
    enfocarCaptura();
  }
}

$("btn-login").onclick = async () => {
  const b = $("btn-login");
  b.disabled = true; // un solo clic: varios clics dan auth/cancelled-popup-request
  try {
    await datos.entrar();
  } catch (e) {
    if (!["auth/popup-closed-by-user", "auth/cancelled-popup-request"].includes(e.code)) {
      avisar("No se pudo entrar: " + e.message, null, true);
    }
  } finally {
    b.disabled = false;
  }
};

$("btn-salir").onclick = async () => {
  if (!(await confirmar("¿Cerrar sesión en este dispositivo?", "Cerrar sesión"))) return;
  captura.guardarYa();
  editor.guardarYa();
  vigilar(datos.salir());
};

$("btn-nueva").onclick = () => abrirEditor(null);

// ---------- Teclado y salida de la app ----------

document.addEventListener("keydown", e => {
  if (e.key !== "Escape") return;
  if (menuAncla) { cerrarMenu(); return; }
  if (document.querySelector("dialog[open]")) return;
  if (editorAbierto) { cerrarEditor(); return; }
  if (!ESCRITORIO.matches && barraAbierta()) abrirBarra(false);
});

// Al cambiar de app o cerrar la pestaña, guardar lo que esté pendiente
document.addEventListener("visibilitychange", () => {
  if (document.visibilityState === "hidden") { captura.guardarYa(); editor.guardarYa(); }
});
window.addEventListener("pagehide", () => { captura.guardarYa(); editor.guardarYa(); });
window.addEventListener("online", () => render());

// ---------- Inicio ----------

async function iniciar() {
  if (!datos.configurado) { mostrar("sin-config"); return; }
  try {
    await datos.alCambiarSesion(alCambiarSesion);
  } catch (e) {
    console.error(e);
    mostrar("login");
    avisar("No se pudo cargar Firebase. Revisa la conexión. " + (e?.message || ""), null, true);
  }
}

iniciar();

// App instalable y sin conexión
if ("serviceWorker" in navigator && location.protocol !== "file:") {
  navigator.serviceWorker.register("sw.js").catch(e => console.warn("Service worker:", e));
}
