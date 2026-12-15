# Guía: configurar y publicar NoteFast (gratis)

Pasos para dejar NoteFast funcionando con inicio de sesión de Google, notas privadas en Firestore y código publicado con GitHub Pages en `https://yisuba.github.io/NoteFast/`.

Reemplaza en todo el documento:
- `TU_CORREO@gmail.com`: el correo de Google con el que entras.
- `TU-PROYECTO`: el ID del proyecto de Firebase (aparece en la consola).

## Qué es público y qué es privado

- **Público:** el código y la configuración de Firebase (`firebase-config.js`). Cualquiera puede verlos.
- **Privado:** tus datos, guardados en Firestore. Solo tu cuenta puede leerlos o escribirlos.
- La configuración de Firebase no es un secreto. La protección real está en las reglas de Firestore y en las restricciones de la clave.

## Paso 1: repositorio en GitHub

La carpeta del proyecto ya es un repositorio de git con el primer commit.

1. (Opcional) Cambia el nombre de la carpeta a `NoteFast`, con GitHub Desktop cerrado.
2. En GitHub Desktop: **File > Add local repository** y elige la carpeta.
3. **Publish repository**: nombre `NoteFast`, **desmarca "Keep this code private"** (GitHub Pages gratis necesita un repo público) y publica.

Todo lo que subas a un repo público es visible. Por eso las notas NO se guardan en GitHub, y el `.gitignore` bloquea los respaldos.

## Paso 2: proyecto en Firebase

1. En console.firebase.google.com, crea un proyecto llamado `NoteFast`, separado de tus otras apps. Puedes desactivar Google Analytics.
2. **Authentication > Get started > Sign-in method**: activa **Google**, escribe un nombre público y un correo de asistencia, y guarda.
3. **Firestore Database > Create database**: **modo producción**, ubicación **southamerica-west1** (Santiago).
4. **Firestore > Rules**: pega estas reglas con tu correo y publica:

```
rules_version = '2';
service cloud.firestore {
  match /databases/{database}/documents {
    match /usuarios/{uid}/{documento=**} {
      allow read, write: if request.auth != null
        && request.auth.uid == uid
        && request.auth.token.email == "TU_CORREO@gmail.com";
    }
  }
}
```

5. **Authentication > Settings > Authorized domains > Add domain**: agrega `yisuba.github.io`.
6. Engranaje > **Tus apps** > ícono **</>** (web). Alias `NoteFast`. **No marques Firebase Hosting.** Registra la app y copia los valores de `firebaseConfig` en `firebase-config.js`.

No hace falta instalar nada con npm: los módulos de Firebase se cargan desde una URL.

## Paso 3: subir y publicar

1. En GitHub Desktop: escribe un mensaje de commit, **Commit to main** y **Push origin**.
2. En GitHub, en el repo: **Settings > Pages**, *Source* **Deploy from a branch**, rama **main**, carpeta **/ (root)**, y guarda.
3. Espera un minuto y abre `https://yisuba.github.io/NoteFast/`.

## Paso 4: restringir la clave de Google Cloud

GitHub detectará la `apiKey` como "Google API Key" y mostrará una alerta. Es normal: la clave de Firebase es pública por diseño, pero conviene restringirla.

1. En console.cloud.google.com, elige el proyecto y entra a **APIs y servicios > Credenciales**.
2. Abre la clave de navegador ("Browser key (auto created by Firebase)").
3. **Restricciones de aplicación > Referentes HTTP**, agrega:
   - `https://yisuba.github.io/*`
   - `https://TU-PROYECTO.firebaseapp.com/*` (obligatorio: el inicio de sesión pasa por esta página)
   - `http://localhost/*` (opcional, para probar en el computador)
4. **Restricciones de API > Restringir clave**: solo **Identity Toolkit API**, **Token Service API** y **Cloud Firestore API**.
5. Guarda y espera unos minutos.
6. En GitHub, cierra la alerta en **Security > Secret scanning** indicando que es una clave pública de Firebase.

Borrar la clave del código no sirve, porque queda en el historial de commits.

## Paso 5: instalar en el celular y el computador

- **Android (Chrome):** abre la dirección, entra con Google y usa el menú ⋮ > **Instalar app** (o **Agregar a la pantalla principal**).
- **iPhone (Safari):** abre la dirección, botón **Compartir** > **Agregar a pantalla de inicio**. Tiene que ser desde Safari.
- **Computador (Chrome o Edge):** ícono de instalar en la barra de direcciones.

Después de instalarla, revisa que el login siga activo al abrirla desde el ícono.

## Paso 6: probar

1. Entra con Google una sola vez.
2. Crea, edita, envía a la papelera y restaura un elemento.
3. Abre la app en el celular con la misma cuenta: los cambios deben aparecer.
4. Activa el modo avión, haz un cambio y vuelve a conectarte: debe sincronizarse.
5. Descarga un respaldo y revisa que esté completo.

## Solución de problemas

- **`auth/cancelled-popup-request`:** hiciste clic varias veces en el botón de login. Haz clic una sola vez.
- **"The requested action is invalid" en `firebaseapp.com/__/auth/handler`:** falta `TU-PROYECTO.firebaseapp.com` en los referentes de la clave (Paso 4).
- **Error de inicio de sesión desde tu sitio:** revisa que `yisuba.github.io` esté en *Authorized domains* (Paso 2, punto 5).
- **No se ven los datos o aparece "Missing or insufficient permissions":** revisa que las reglas estén publicadas con tu correo exacto y que las rutas coincidan con `usuarios/{uid}`.
- **La app instalada no muestra los cambios nuevos:** el service worker sirve la versión guardada. Cierra la app por completo y ábrela de nuevo; si sigue igual, revisa que se haya subido la versión del caché en `sw.js`.
- **La página no se actualiza en el navegador:** espera un par de minutos tras el push o recarga sin caché (Ctrl+F5).
- **Una extensión bloquea la ventana de login:** prueba en incógnito con las extensiones desactivadas.
