// Pruebas de la lógica pura: node --test tests/*.test.mjs
// Usan notas inventadas: nunca datos reales.
import test from "node:test";
import assert from "node:assert/strict";
import {
  SIN_CAT, HUES, tituloDe, cuerpoDe, estaVacia, normalizar, coincide, limpiarNombreCategoria,
  hueSiguiente, categoriaEfectiva, contar, ordenar, filtrar, fechaCorta, diaISO,
  nombreRespaldo, respaldoReciente, armarRespaldo, ms
} from "../notas.js";

test("título: primera línea con texto, recortada", () => {
  assert.equal(tituloDe("\n\n  Comprar pan  \nleche"), "Comprar pan");
  assert.equal(tituloDe(""), "");
  assert.equal(tituloDe(null), "");
  const largo = "a".repeat(100);
  assert.equal(tituloDe(largo).length, 80);
  assert.ok(tituloDe(largo).endsWith("…"));
});

test("cuerpo: lo que sigue al título", () => {
  assert.equal(cuerpoDe("Título\nlínea 1\nlínea 2"), "línea 1\nlínea 2");
  assert.equal(cuerpoDe("\nTítulo"), "");
  assert.equal(cuerpoDe(""), "");
});

test("nota vacía", () => {
  assert.ok(estaVacia("   \n "));
  assert.ok(estaVacia(undefined));
  assert.ok(!estaVacia(" x "));
});

test("búsqueda sin tildes ni mayúsculas, todas las palabras", () => {
  assert.equal(normalizar("Café ÁRBOL"), "cafe arbol");
  const n = { texto: "Reunión con el equipo\nllevar café" };
  assert.ok(coincide(n, "reunion"));
  assert.ok(coincide(n, "CAFE equipo"));
  assert.ok(!coincide(n, "cafe azucar"));
  assert.ok(coincide(n, "trabajo", "Trabajo"), "también busca en el nombre de la categoría");
  assert.ok(coincide(n, "   "));
});

test("nombre de categoría: espacios y largo máximo", () => {
  assert.equal(limpiarNombreCategoria("  Ideas   sueltas "), "Ideas sueltas");
  assert.equal(limpiarNombreCategoria("x".repeat(40)).length, 30);
});

test("matiz de una categoría nueva: el primero libre", () => {
  assert.equal(hueSiguiente([]), HUES[0]);
  assert.equal(hueSiguiente([{ hue: HUES[0] }]), HUES[1]);
  assert.equal(hueSiguiente([{ hue: HUES[0], eliminada: true }]), HUES[0], "las de la papelera no cuentan");
});

const cats = [{ id: "c1", nombre: "Trabajo", hue: 215 }, { id: "c2", nombre: "Casa", hue: 150, eliminada: true }];

test("categoría efectiva: vacía o inexistente es Sin categoría", () => {
  assert.equal(categoriaEfectiva({ categoriaId: "" }, cats), SIN_CAT);
  assert.equal(categoriaEfectiva({ categoriaId: "zz" }, cats), SIN_CAT);
  assert.equal(categoriaEfectiva({ categoriaId: "c1" }, cats), "c1");
  assert.equal(categoriaEfectiva({ categoriaId: "c2" }, cats), "c2", "una categoría en papelera sigue existiendo");
});

const notas = [
  { id: "a", texto: "Alfa", categoriaId: "c1", actualizada: 100 },
  { id: "b", texto: "Beta", categoriaId: "", actualizada: 300 },
  { id: "c", texto: "Gama", categoriaId: "c1", fijada: true, actualizada: 50 },
  { id: "d", texto: "Delta", eliminada: true, actualizada: 400 }
];

test("conteo por categoría y papelera", () => {
  const c = contar(notas, cats);
  assert.equal(c.todas, 3);
  assert.equal(c.papelera, 1);
  assert.equal(c.c1, 2);
  assert.equal(c[SIN_CAT], 1);
});

test("orden: fijadas primero, luego la más reciente", () => {
  assert.deepEqual(ordenar(notas.filter(n => !n.eliminada)).map(n => n.id), ["c", "b", "a"]);
});

test("filtrar por vista, categoría y búsqueda", () => {
  const ids = f => filtrar(notas, cats, { vista: "notas", categoria: null, busqueda: "", ...f }).map(n => n.id);
  assert.deepEqual(ids({}), ["c", "b", "a"]);
  assert.deepEqual(ids({ categoria: "c1" }), ["c", "a"]);
  assert.deepEqual(ids({ categoria: SIN_CAT }), ["b"]);
  assert.deepEqual(ids({ busqueda: "alfa" }), ["a"]);
  assert.deepEqual(ids({ vista: "papelera" }), ["d"]);
});

test("fechas en hora de Santiago, 24 horas con hrs", () => {
  const ahora = Date.UTC(2026, 11, 14, 21, 0); // 14 dic 2026, 18:00 en Santiago (UTC-3)
  assert.equal(diaISO(ahora), "2026-12-14");
  assert.equal(fechaCorta(Date.UTC(2026, 11, 14, 12, 5), ahora), "hoy, 09:05 hrs");
  assert.equal(fechaCorta(Date.UTC(2026, 11, 13, 23, 30), ahora), "ayer, 20:30 hrs");
  assert.match(fechaCorta(Date.UTC(2026, 10, 2, 15, 0), ahora), /^\S+ 2 nov$/);
  assert.equal(fechaCorta(Date.UTC(2025, 2, 9, 15, 0), ahora), "9 mar 2025");
  assert.equal(fechaCorta(null, ahora), "");
});

test("ms acepta Timestamp de Firestore y números", () => {
  assert.equal(ms({ toMillis: () => 42 }), 42);
  assert.equal(ms(7), 7);
  assert.equal(ms(undefined), null);
});

test("respaldo: nombre, vigencia de 24 horas y contenido completo", () => {
  const ahora = Date.UTC(2026, 11, 14, 21, 0);
  assert.equal(nombreRespaldo(ahora), "notefast-respaldo-2026-12-14.json");
  assert.ok(respaldoReciente(ahora - 23 * 3600000, ahora));
  assert.ok(!respaldoReciente(ahora - 25 * 3600000, ahora));
  assert.ok(!respaldoReciente(undefined, ahora));
  const r = armarRespaldo(notas, cats, ahora);
  assert.equal(r.app, "NoteFast");
  assert.equal(r.notas.length, 4, "incluye la papelera");
  assert.equal(r.categorias.length, 2);
  assert.equal(r.notas[0].actualizada, new Date(100).toISOString());
  assert.deepEqual(JSON.parse(JSON.stringify(r)), r, "se puede guardar como JSON");
});
