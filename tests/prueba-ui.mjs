// Prueba de interfaz con Playwright y Firebase simulado (tests/datos-simulados.js), sin login.
// Recorre la app en vista de celular y de computador, en claro y oscuro, y guarda capturas
// en tests/capturas/ (ignorada por git).
//
// Uso (Playwright instalado fuera del repo):
//   node tests/prueba-ui.mjs
//   PLAYWRIGHT=/ruta/a/playwright/index.mjs node tests/prueba-ui.mjs
//
// Limitación conocida: en un navegador sin ventana no corren los fotogramas de animación y
// los diálogos no disparan "close"; por eso los botones de los diálogos resuelven directamente.

import http from "node:http";
import { readFile, mkdir } from "node:fs/promises";
import { join, extname, dirname } from "node:path";
import { fileURLToPath } from "node:url";
import assert from "node:assert/strict";

const { chromium } = await import(process.env.PLAYWRIGHT ?? "playwright");

const RAIZ = join(dirname(fileURLToPath(import.meta.url)), "..");
const CAPTURAS = join(RAIZ, "tests", "capturas");
await mkdir(CAPTURAS, { recursive: true });

const TIPOS = { ".html": "text/html", ".js": "text/javascript", ".css": "text/css", ".svg": "image/svg+xml",
  ".png": "image/png", ".webmanifest": "application/manifest+json" };

// Servidor local: datos.js se reemplaza por la versión en memoria
const servidor = http.createServer(async (req, res) => {
  let ruta = decodeURIComponent(new URL(req.url, "http://x").pathname);
  if (ruta === "/") ruta = "/index.html";
  if (ruta === "/datos.js") ruta = "/tests/datos-simulados.js";
  try {
    const cuerpo = await readFile(join(RAIZ, ruta));
    res.writeHead(200, { "Content-Type": TIPOS[extname(ruta)] ?? "application/octet-stream" });
    res.end(cuerpo);
  } catch {
    res.writeHead(404);
    res.end("no existe");
  }
});
await new Promise(r => servidor.listen(0, "127.0.0.1", r));
const URL_APP = `http://127.0.0.1:${servidor.address().port}/`;

const navegador = await chromium.launch();
const errores = [];
let pasos = 0;
const paso = t => console.log(`  ${++pasos}. ${t}`);

async function abrir(viewport, extra = {}) {
  const ctx = await navegador.newContext({ viewport, serviceWorkers: "block", acceptDownloads: true, reducedMotion: "reduce", ...extra });
  // Sin red externa: fuentes y Firebase reales no se usan en la prueba
  await ctx.route(u => !u.href.startsWith(URL_APP), r => r.abort());
  const page = await ctx.newPage();
  page.on("pageerror", e => errores.push(e.message));
  page.on("console", m => { if (m.type() === "error" && !/net::ERR_FAILED|Failed to load resource/.test(m.text())) errores.push(m.text()); });
  await page.goto(URL_APP);
  await page.waitForSelector("#pantalla-app:not([hidden])");
  return { ctx, page };
}

const db = (page, col) => page.evaluate(c => [...window.__simulado.db[c]].map(([id, d]) => ({ id, ...d })), col);
const esperarGuardado = page => page.waitForTimeout(1300);
const tarjetas = page => page.locator("#lista .nota");

try {
  console.log("Celular (390 x 844), tema claro");
  const { ctx, page } = await abrir({ width: 390, height: 844 }, { isMobile: true, hasTouch: true });

  paso("Abre con el cursor en la nota nueva");
  assert.equal(await page.evaluate(() => document.activeElement?.id), "captura");

  paso("Escribir crea la nota tras una pausa, sin tocar ningún botón");
  await page.locator("#captura").fill("Lista del súper\npan\nleche");
  await esperarGuardado(page);
  let notas = await db(page, "notas");
  assert.equal(notas.length, 1);
  assert.equal(notas[0].texto, "Lista del súper\npan\nleche");
  assert.equal(notas[0].eliminada, false);
  await page.locator("#captura").fill("Lista del súper\npan\nleche\nhuevos");
  await esperarGuardado(page);
  notas = await db(page, "notas");
  assert.equal(notas.length, 1, "seguir escribiendo actualiza la misma nota");

  paso("Listo deja el cuadro vacío y la nota en la lista");
  await page.click("#captura-listo");
  assert.equal(await page.inputValue("#captura"), "");
  await page.waitForFunction(() => document.querySelectorAll("#lista .nota").length === 1);
  assert.equal(await page.locator("#lista .nota-titulo").first().textContent(), "Lista del súper");

  paso("Crear una categoría desde el menú");
  await page.click("#btn-menu");
  await page.click("#btn-crear-cat");
  await page.fill("#cat-nombre", "Trabajo");
  await page.click("#cat-ok");
  await page.waitForFunction(() => window.__simulado.db.categorias.size === 1);
  await page.click("#fondo-barra", { position: { x: 375, y: 420 } });

  paso("Nota nueva con categoría elegida en el chip");
  await page.click("#captura-cat");
  await page.locator("#menu-flotante .menu-op", { hasText: "Trabajo" }).click();
  await page.locator("#captura").fill("Reunión del lunes\nPreparar la presentación");
  await page.click("#captura-listo");
  notas = await db(page, "notas");
  const cat = (await db(page, "categorias"))[0];
  assert.equal(notas.find(n => n.texto.startsWith("Reunión")).categoriaId, cat.id);
  await page.locator("#captura").fill("Idea suelta sin categoría");
  await page.click("#captura-listo");
  await page.waitForFunction(() => document.querySelectorAll("#lista .nota").length === 3);

  paso("Abrir una nota, editarla y volver");
  await tarjetas(page).filter({ hasText: "Lista del súper" }).click();
  await page.waitForSelector("#editor:not([hidden])");
  assert.equal(await page.textContent("#editor-titulo"), "Lista del súper");
  await page.locator("#editor-texto").fill("Lista del súper\npan\nleche\nhuevos\ncafé");
  await page.click("#editor-cerrar");
  await page.waitForSelector("#editor", { state: "hidden" });
  notas = await db(page, "notas");
  assert.ok(notas.some(n => n.texto.endsWith("café")), "al cerrar se guarda lo escrito");

  paso("El botón atrás del celular cierra el editor");
  await tarjetas(page).filter({ hasText: "Idea suelta" }).click();
  await page.waitForSelector("#editor:not([hidden])");
  await page.goBack();
  await page.waitForSelector("#editor", { state: "hidden" });

  paso("Fijar una nota la deja arriba");
  await tarjetas(page).filter({ hasText: "Reunión" }).click();
  await page.click("#editor-menu");
  await page.locator("#menu-flotante .menu-op", { hasText: "Fijar arriba" }).click();
  await page.click("#editor-cerrar");
  await page.waitForSelector("#lista h3.grupo");
  assert.match(await tarjetas(page).first().textContent(), /Reunión/);

  paso("Buscar sin tildes");
  await page.fill("#buscar", "reunion");
  await page.waitForFunction(() => document.querySelectorAll("#lista .nota").length === 1);
  await page.fill("#buscar", "");

  paso("Filtrar por categoría");
  await page.click("#btn-menu");
  await page.locator("#nav-categorias .nav-item", { hasText: "Trabajo" }).click();
  assert.equal(await page.textContent("#titulo-vista"), "Trabajo");
  assert.equal(await tarjetas(page).count(), 1);
  await page.click("#titulo-app");
  assert.equal(await tarjetas(page).count(), 3);

  await page.screenshot({ path: join(CAPTURAS, "celular-claro-lista.png"), fullPage: true });

  paso("Papelera: enviar, deshacer, enviar y restaurar");
  await tarjetas(page).filter({ hasText: "Idea suelta" }).click();
  await page.click("#editor-menu");
  await page.locator("#menu-flotante .menu-op", { hasText: "Enviar a la papelera" }).click();
  await page.waitForSelector("#aviso:not([hidden])");
  assert.equal(await tarjetas(page).count(), 2);
  await page.click("#aviso-deshacer");
  await page.waitForFunction(() => document.querySelectorAll("#lista .nota").length === 3);
  await tarjetas(page).filter({ hasText: "Idea suelta" }).click();
  await page.click("#editor-menu");
  await page.locator("#menu-flotante .menu-op", { hasText: "Enviar a la papelera" }).click();
  await page.click("#btn-menu");
  await page.click('[data-filtro="papelera"]');
  assert.equal(await tarjetas(page).count(), 1);
  assert.equal((await db(page, "notas")).length, 3, "nada se borra: la nota sigue en la base");
  await page.screenshot({ path: join(CAPTURAS, "celular-claro-papelera.png"), fullPage: true });
  await page.locator("#lista .nota button", { hasText: "Restaurar" }).click();
  await page.waitForFunction(() => document.querySelectorAll("#lista .nota").length === 0);
  await page.click("#titulo-app");

  paso("Una nota que queda vacía al cerrar va a la papelera (no se borra)");
  await page.click("#btn-nueva");
  await page.locator("#editor-texto").fill("temporal");
  await esperarGuardado(page);
  await page.locator("#editor-texto").fill("");
  await page.click("#editor-cerrar");
  notas = await db(page, "notas");
  assert.equal(notas.length, 4);
  assert.equal(notas.find(n => n.texto === "").eliminada, true);

  paso("Un cambio hecho en otro dispositivo aparece en la lista");
  const otra = notas.find(n => n.texto.startsWith("Idea suelta"));
  await page.evaluate(id => window.__simulado.cambiarDesdeFuera("notas", id, { texto: "Idea editada en el computador" }), otra.id);
  await page.waitForFunction(() => [...document.querySelectorAll(".nota-titulo")].some(t => t.textContent === "Idea editada en el computador"));

  paso("Categoría a la papelera: sus notas siguen visibles y marcadas");
  await page.click("#btn-menu");
  await page.locator("#nav-categorias .menu-btn").first().click();
  await page.locator("#menu-flotante .menu-op", { hasText: "Enviar a la papelera" }).click();
  await page.click("#fondo-barra", { position: { x: 375, y: 420 } });
  await page.waitForFunction(() => document.body.textContent.includes("Trabajo (en papelera)"));
  await page.click("#aviso-deshacer");
  await page.waitForFunction(() => !document.body.textContent.includes("(en papelera)"));

  paso("Respaldo: descarga un JSON completo y registra la fecha");
  await page.click("#btn-menu");
  const [descarga] = await Promise.all([page.waitForEvent("download"), page.click("#btn-respaldo")]);
  assert.match(descarga.suggestedFilename(), /^notefast-respaldo-\d{4}-\d{2}-\d{2}\.json$/);
  const respaldo = JSON.parse(await readFile(await descarga.path(), "utf8"));
  assert.equal(respaldo.notas.length, 4);
  assert.equal(respaldo.categorias.length, 1);
  assert.ok(await page.evaluate(() => window.__simulado.prefs.ultimoRespaldo));
  await page.screenshot({ path: join(CAPTURAS, "celular-claro-menu.png") });

  paso("Modo oscuro (se guarda en el dispositivo y en las preferencias)");
  await page.click("#switch-tema");
  assert.equal(await page.getAttribute("html", "data-tema"), "oscuro");
  assert.equal(await page.evaluate(() => window.__simulado.prefs.tema), "oscuro");
  assert.equal(await page.evaluate(() => localStorage.getItem("notefast-tema")), "oscuro");
  await page.screenshot({ path: join(CAPTURAS, "celular-oscuro-menu.png") });
  await page.click("#fondo-barra", { position: { x: 375, y: 420 } });
  await page.screenshot({ path: join(CAPTURAS, "celular-oscuro-lista.png"), fullPage: true });
  await tarjetas(page).filter({ hasText: "Lista del súper" }).click();
  await page.waitForSelector("#editor:not([hidden])");
  await page.screenshot({ path: join(CAPTURAS, "celular-oscuro-editor.png") });
  await page.click("#editor-cerrar");
  await page.click("#switch-tema").catch(() => {});

  paso("Atajo del ícono instalado: ?nueva=1 abre el editor vacío");
  await page.goto(URL_APP + "?nueva=1");
  await page.waitForSelector("#editor:not([hidden])");
  assert.equal(await page.inputValue("#editor-texto"), "");
  await ctx.close();

  console.log("Computador (1280 x 820)");
  const pc = await abrir({ width: 1280, height: 820 });
  paso("Menú lateral visible y nota nueva");
  assert.ok(await pc.page.isVisible("#barra"));
  for (const t of ["Plan de la semana\nlunes: informe\nmartes: reunión con el equipo", "Libros por leer\nEl nombre del viento", "Receta de pan amasado\nharina, agua, sal, levadura"]) {
    await pc.page.locator("#captura").fill(t);
    await pc.page.click("#captura-listo");
  }
  await pc.page.click("#btn-crear-cat");
  await pc.page.fill("#cat-nombre", "Ideas");
  await pc.page.click("#cat-ok");
  await pc.page.waitForTimeout(100);
  await pc.page.screenshot({ path: join(CAPTURAS, "pc-claro-lista.png") });
  await pc.page.locator("#lista .nota").first().click();
  await pc.page.waitForSelector("#editor:not([hidden])");
  assert.equal(await pc.page.evaluate(() => document.activeElement?.id), "editor-texto", "en el computador el editor abre listo para escribir");
  await pc.page.screenshot({ path: join(CAPTURAS, "pc-claro-editor.png") });
  await pc.page.keyboard.press("Escape");
  await pc.page.waitForSelector("#editor", { state: "hidden" });
  await pc.page.click("#switch-tema");
  await pc.page.screenshot({ path: join(CAPTURAS, "pc-oscuro-lista.png") });
  await pc.page.click("#btn-crear-cat");
  await pc.page.screenshot({ path: join(CAPTURAS, "pc-oscuro-dialogo.png") });
  await pc.page.click("#cat-cancelar");
  await pc.ctx.close();

  assert.deepEqual(errores, [], "sin errores en la consola");
  console.log(`\nOK: ${pasos} pasos. Capturas en tests/capturas/`);
} catch (e) {
  console.error("\nFALLÓ:", e);
  if (errores.length) console.error("Errores de la página:", errores);
  process.exitCode = 1;
} finally {
  await navegador.close();
  servidor.close();
}
