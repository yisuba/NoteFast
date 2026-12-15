# NoteFast: contexto para Claude

App web personal para tomar notas rápido, sobre todo desde el celular, y también desde el navegador del computador. Abre con el cursor en una nota nueva: se escribe y se guarda sola. Se instala como app (PWA) y funciona sin conexión. Se publica con GitHub Pages y usa Firebase (Authentication con Google y Firestore), con el mismo esquema que ToDoTasks y FinanzasPersonales.

**Estado:** primera versión programada y probada con Firebase simulado (2026-12-14). Falta crear el proyecto de Firebase, publicar y probar en el celular real (ver Pendientes).

Este archivo es el contexto de trabajo: mantenerlo al día cuando cambie algo importante. El tutorial para configurar y publicar está en `GUIA-CONFIGURACION.md`. No hay otros archivos de contexto: el estado y los pendientes viven aquí.

## Cómo empezar una sesión

Mensaje sugerido para una sesión nueva:

> Lee CLAUDE.md y GUIA-CONFIGURACION.md. Resume en pocas líneas el estado del proyecto y los pendientes, y dime qué propones hacer primero. No toques archivos todavía.

Claude no puede entrar a las consolas de Firebase ni de Google Cloud: para esos pasos guía al usuario y le pide capturas si algo no coincide. Sin el proyecto real tampoco puede verificar el login con Google, las reglas de Firestore ni la sincronización entre dispositivos.

## Preferencias de trabajo

Copia de `preferencias-de-trabajo.md` (versión maestra en `Proyectos Claude/Base`), más las pruebas de este proyecto.

- Responder siempre en español, incluido el texto visible de la interfaz.
- Ante decisiones de diseño grandes, mostrar un ejemplo (maqueta o captura) antes de cambiar.
- Si pido una lista de cambios "para evaluar si entendiste", enumerarlos y esperar mi confirmación antes de tocar archivos.
- Después de cada implementación pedida, responder en este orden:
  1. Lo que entendiste, resumido.
  2. Preguntas o propuestas, solo si hay ambigüedad o ideas que valgan la pena.
  3. Al final, siempre: **¿QUIERES QUE HAGA COMMIT Y PUSH A MAIN?** Si ya se hizo por la regla de abajo, decir que se hizo y cómo revertirlo.

### Commit y push

- **Sin preguntar**, solo si se cumplen las dos condiciones:
  1. El cambio se puede deshacer por completo con `git revert`.
  2. No cambia cómo se guardan los datos en Firestore (rutas, nombres de campos, tipos), no cambia las reglas de Firestore y no borra ni modifica notas guardadas.
- **Preguntando antes** con **¿QUIERES QUE HAGA COMMIT Y PUSH A MAIN?** y esperando un "sí": todo lo demás, o cuando haya duda. "si", "sí", "yes" o "dale" significan commit y push.
- Antes de hacer push, `git fetch`. Si hay commits remotos que no están en local, integrarlos con un merge normal y avisarlo. Nunca force push sin autorización explícita.
- Los commits no llevan línea de coautoría de Claude ni línea `Claude-Session`. Autor: el usuario (`YisuhCraist`, correo noreply de GitHub).
- Si el dispositivo no tiene credenciales de GitHub, explicarlo antes de intentar un push. El usuario sube los cambios con GitHub Desktop.

### Borrado

- Nunca borrar una base de datos, colección, grupo de notas o archivo de datos sin un respaldo de las últimas 24 horas (`ajustes/prefs.ultimoRespaldo`, o un respaldo que el usuario confirme). Si no lo hay, pedir que lo descargue desde la app (Menú > Descargar respaldo) y comprobar que el archivo está completo.
- Aun con respaldo, el borrado definitivo se pregunta antes, diciendo qué se borra y que no se puede deshacer.
- En la app, lo que el usuario elimina va a la papelera y se puede restaurar. `datos.js` no tiene ninguna función para borrar documentos, y así debe seguir salvo decisión explícita.
- Antes de pedir permiso de borrado en una carpeta del computador, preguntar: **¿QUIERES QUE PIDA PERMISO DE BORRADO EN LA CARPETA?** El borrado es permanente (no hay papelera). En la carpeta de este repo ya se autorizó para que git funcione.

### Pendientes

- Lo que no se hace ahora se anota en la sección **Pendientes** de este archivo, con fecha (`AAAA-MM-DD`) y de dónde salió.
- Si digo "a pendiente" o "déjalo pendiente", se anota y no se implementa.
- Al terminar uno: se marca `[x]` con la fecha y pasa a "Hechos". No se borran pendientes; los descartados van a "Descartados" con el motivo.
- Al cerrar una sesión de trabajo, revisar que los pendientes reflejen lo que quedó a medias.

### Verificación antes de commitear

- `node --check` en cada `.js` y `node --test tests/*.test.mjs`.
- Si cambia la interfaz: `node tests/prueba-ui.mjs` (Playwright instalado fuera del repo; si no está en la ruta normal, `PLAYWRIGHT=/ruta/a/playwright/index.mjs`). Recorre la app en celular y computador, en claro y oscuro, y guarda capturas en `tests/capturas/` (ignorada por git). Mirar las capturas.
- Si cambia algún archivo de la app, subir `VERSION` en `sw.js` (si no, el celular sigue mostrando la versión vieja).
- Revisar `git status` y el texto de los `.md`: no deben aparecer notas reales, respaldos ni capturas con contenido real.
- Como la app pide login, al terminar decir qué revisar a mano en el celular y en el computador.

## Archivos

- `index.html`: estructura. Cabecera (☰, título, +), pantallas de carga, falta configuración y login; menú lateral (`aside#barra`), cuadro de nota nueva (`#bloque-captura`), buscador, lista (`#lista`), editor (`#editor`), menú flotante único (`#menu-flotante`), diálogos (`dlg-categoria`, `dlg-confirmar`) y aviso (`#aviso`, con "Deshacer"). Un script en `<head>` aplica el tema guardado antes de pintar.
- `app.js`: interfaz. Clase `Hoja` (un cuadro de texto ligado a una nota, con guardado automático), editor, categorías, papelera, menú lateral, lista, tema, respaldo y sesión. Registra el service worker.
- `datos.js`: **única capa que habla con Firebase** (`crear`, `actualizar`, `escuchar`, `escucharPrefs`, `guardarPrefs`, `marcarRespaldo`, sesión). Firebase 13.5.0 desde gstatic.com (constante `V`), con caché persistente de Firestore. Login con ventana emergente y, si el entorno no la permite, con redirección.
- `notas.js`: lógica pura (título, cuerpo, búsqueda sin tildes, orden, filtros, conteos, fechas en hora de Santiago, colores de categoría, respaldo). Sin DOM ni Firebase.
- `firebase-config.js`: configuración web del proyecto (pública). Con los valores `TU_...` la app muestra "Falta configurar Firebase".
- `firestore.rules`: copia de referencia de las reglas publicadas en la consola.
- `style.css`: estilos. Colores como variables en `:root` (claro) y `[data-tema="oscuro"]`. Bajo 900 px el menú es un panel que se abre con ☰; desde 900 px es una columna fija.
- `manifest.webmanifest`, `sw.js`, `iconos/`, `favicon.svg`: app instalable y sin conexión. El manifiesto trae el atajo "Nueva nota" (`?nueva=1`).
- `tests/`: `notas.test.mjs` (node), `datos-simulados.js` (Firebase en memoria, mismas funciones que `datos.js`) y `prueba-ui.mjs` (Playwright).
- `.gitignore`: bloquea respaldos (`*.json`, `*respaldo*`), textos y planillas sueltas, `.env` y capturas de pruebas.
- No hay build, ni npm, ni dependencias locales.

## Modelo de datos (Firestore)

Todo vive bajo `usuarios/{uid}`.

- `notas/{id}`: `texto` (string), `categoriaId` (id en `categorias`; vacío = Sin categoría), `fijada` (bool), `eliminada` (bool, papelera), `creada`, `actualizada` (timestamps del servidor). El título **no se guarda**: es la primera línea con texto (`tituloDe`).
- `categorias/{id}`: `nombre` (máx. 30), `hue` (uno de `HUES`: 215, 150, 335, 265, 25, 50, 190, 165, los mismos de ToDoTasks), `eliminada` (bool), `creada`, `actualizada`.
- `ajustes/prefs`: `tema` (`"claro"` u `"oscuro"`), `ultimoRespaldo` (timestamp).

Reglas: solo el correo del dueño, y dentro de `usuarios/{uid}` solo el propio `uid` (texto en `firestore.rules` y en la guía). Si cambian las rutas, actualizar las reglas en la consola; si no, la app recibe "Missing or insufficient permissions".

## Decisiones tomadas

- **Nombre:** NoteFast. Proyecto de Firebase propio y separado. Repo público `NoteFast` en GitHub (lo crea el usuario con GitHub Desktop).
- **Primero el celular.** Al abrir, el cursor queda en el cuadro de nota nueva. Escribir crea la nota tras una pausa de 0,9 s (no en cada tecla); "Listo" (o Ctrl+Enter) deja el cuadro vacío para la siguiente. Una nota solo se crea cuando tiene texto.
- **Editor:** pantalla completa en el celular y ventana centrada en el computador. Se abre al tocar una nota o con +. Guarda solo, también al salir de la app. El botón atrás del celular y Esc lo cierran. En el celular, al abrir una nota existente no aparece el teclado (se toca el texto para editar); en el computador queda listo para escribir. Una nota que queda vacía al cerrar va a la papelera.
- **Categorías** (tomadas de ToDoTasks): una por nota, con color, editables y con papelera. El menú lateral muestra "Sin categoría" fija y cada categoría con conteo y menú ⋮ (cambiar nombre y color, enviar a la papelera). Se filtra tocando una categoría (una a la vez). Una nota nueva toma la categoría que se está mirando. Las notas de una categoría en papelera siguen visibles, marcadas "(en papelera)". Crear y editar categorías se hace en un diálogo (nombre y 8 colores).
- **Orden y búsqueda:** fijadas arriba; después, la modificada más recientemente. La búsqueda ignora tildes y mayúsculas, exige todas las palabras y también mira el nombre de la categoría.
- **Papelera sin borrado definitivo** para notas y categorías, con aviso "Deshacer" y botón "Restaurar".
- **Respaldo:** Menú > Descargar respaldo baja un JSON con todo (incluida la papelera) a la carpeta de descargas del dispositivo, nunca a la carpeta del repo, y registra `ultimoRespaldo`. El `.gitignore` bloquea igual cualquier respaldo que se copie al repo por error. Restaurar desde un respaldo todavía no existe (pendiente).
- **Edición en dos dispositivos:** gana el último que guarda (el texto es un solo campo). Si llega un cambio de otro dispositivo y aquí no se está escribiendo en esa nota, se muestra.
- **Sin conexión:** caché persistente de Firestore para las notas; el service worker guarda los archivos de la app, Firebase y las fuentes (responde con lo guardado y busca la versión nueva en paralelo).

## Diseño

Base **Retro NUEVO** (la de ToDoTasks; detalle en `Proyectos Claude/Base/disenos-retro-y-escritorio95.md`): cabecera, menú, diálogos y avisos son ventanas con barra de título a rayas, bordes de 2 px, esquinas rectas y sombra dura. **Claro (Platino) por defecto**; oscuro (consola verde) en Menú > Modo oscuro.

Lo propio de NoteFast: **las notas son hojas de bloc.** El cuadro de nota nueva, cada nota de la lista y el editor llevan anillado arriba (agujeros y línea de corte punteada), renglones alineados con el texto (`--alto-renglon: 26px`) y margen rojo. Las notas en la papelera tienen el anillado teñido de rojo.

- Fuentes: Pixelify Sans (títulos) e IBM Plex Mono (texto), desde Google Fonts.
- Colores (en `style.css`): claro `#C3C8CE` con puntos, ventanas `#FFFFFF`, bordes y texto `#111111`, secundario `#555555`, peligro `#B3121A`; oscuro `#071A07` con líneas de barrido, ventanas `#0F380F`, bordes `#8BAC0F`, texto `#9BBC0F`, peligro `#FF6B5A`.
- Ícono: bloc anillado en pixel art (16 × 16), colores Platino. Lo genera un script fuera del repo; si hay que cambiarlo, regenerar `iconos/*.png` y `favicon.svg`.

## Convenciones

- Textos de interfaz en español. Sin emojis; símbolos de texto simples (☰, +, ⋮, ←, ✓, [!]).
- Nunca insertar texto del usuario con `innerHTML`. Usar `el()`, que pone el texto con `textContent`.
- Confirmaciones con `confirmar()` (diálogo propio cuyos botones resuelven directamente), nunca `confirm()` ni `alert()`. Errores con `avisar(..., true)` (aviso rojo con "[!]").
- Las escrituras no se esperan con `await` desde la interfaz: se pasan a `vigilar()`, que avisa si fallan.
- Todo color que cambie entre claro y oscuro va como variable en las dos secciones del inicio de `style.css`.
- Campos de texto de 16 px o más (el iPhone hace zoom con menos) y zonas táctiles de al menos 44 × 44 px.
- Solo un menú flotante abierto a la vez; se cierra al tocar fuera o con Esc.
- Fechas en hora de Santiago, formato de 24 horas con "hrs" ("hoy, 18:05 hrs").
- La lógica que se pueda probar sin navegador va en `notas.js`, con su prueba en `tests/notas.test.mjs`.

## Pendientes

### Por hacer

- [ ] **Configuración inicial** (2026-12-14, guía): crear el repo `NoteFast` con GitHub Desktop, proyecto de Firebase `NoteFast`, reglas, dominio autorizado, `firebase-config.js`, GitHub Pages, restringir la clave y cerrar la alerta de secret scanning.
- [ ] **Probar en el celular real** (2026-12-14, evaluación inicial): login con Google en la app instalada (Android e iPhone), instalación, atajo "Nueva nota" en Android, modo avión y sincronización. Si el login falla en la app instalada, evaluar alternativas antes de seguir.
- [ ] **Revisar que las fuentes y Firebase se guarden para usar sin conexión** (2026-12-14): la prueba automática bloquea la red externa, así que esto solo se puede comprobar en el navegador real (abrir la app, activar modo avión y recargar).
- [ ] **Aviso de edición en otro dispositivo** (2026-12-14, evaluación inicial): hoy gana el último que guarda; evaluar avisar "esta nota cambió en otro dispositivo" si llega un cambio mientras se escribe.
- [ ] **Restaurar desde un respaldo** (2026-12-14): leer el JSON descargado y recrear lo que falte, sin pisar notas existentes.

### Decisiones pendientes

- **Teclado al abrir la app en el celular** (2026-12-14): el cursor queda en la nota nueva, pero el celular puede no mostrar el teclado hasta que se toque el cuadro (los navegadores lo exigen). Ver en el celular real si molesta o si conviene otra cosa.

### Ideas guardadas

- Recibir texto compartido desde otras apps en Android (Web Share Target). En iPhone no está disponible. (2026-12-14)
- Atajos de teclado en el computador (por ejemplo, una tecla para nota nueva o para buscar). (2026-12-14)
- Formato simple dentro de las notas (listas con casillas, negrita). (2026-12-14)
- Filtrar por varias categorías a la vez, como las casillas de ToDoTasks. (2026-12-14)
- Ordenar categorías arrastrando. (2026-12-14)
- Escritorio 95 como tema alternativo (ojo: usa Tahoma, que no existe en Android ni en iPhone). (2026-12-14)

### Hechos

- [x] App instalable (manifiesto, íconos, service worker, atajo "Nueva nota"). (2026-12-14)
- [x] Funciona sin conexión (caché persistente de Firestore y archivos guardados por el service worker). (2026-12-14)
- [x] Abre directo a escribir, con guardado tras una pausa y al salir de la app. (2026-12-14)
- [x] Primera versión: lista, editor, categorías, búsqueda, fijadas, papelera, tema claro y oscuro, respaldo y pruebas. (2026-12-14)

### Descartados

(vacío)
