# Bike Fit 3.2 — PC y Android

App de captura de movimiento para bike fit. Un solo código (HTML/JavaScript)
que funciona en **PC** (Chrome/Edge, instalable como app) y en **Android**
(APK). Todo el análisis corre en el propio dispositivo: el video no se sube a
ningún servidor.

## Novedades 3.2: vista frontal

Nueva opción **Vista de la cámara → De frente o desde atrás**. Mide lo que
de perfil no se ve, para cada pierna:

- **Recorrido lateral de la rodilla** (cuánto se mueve de lado a lado en cada
  pedalada) y la **inclinación de su recorrido** (si se abre o se cierra al subir).
- **Recorrido lateral de la cadera**, **balanceo de la pelvis** e
  **inclinación de hombros**.
- **Rodilla sobre el pie** en la fase de fuerza (informativo, para calas/cuñas).
- **Simetría**: avisa si una rodilla se mueve mucho más que la otra o si una
  cadera va más baja.
- Detecta sola si se filmó de frente o desde atrás. Las piernas se asignan
  por su posición en la imagen, así que no importa si MediaPipe confunde
  izquierda y derecha.
- Sobre el video dibuja el camino de cada rodilla y una línea vertical de
  referencia: lo ideal es que la rodilla suba y baje recta.

## Novedades 3.1

- **Lado filmado automático:** la app usa la pierna que la cámara ve mejor
  (la del lado lejano queda tapada por la bici). Si el ciclista avanza hacia
  la **derecha** de la imagen, la cámara ve su lado **derecho**.
- **Tobillo como Retul:** ángulo entre la línea rodilla-tobillo y la línea
  talón-pie (antes rodilla-tobillo-punta, que daba otra geometría).
- **Tarjetas siempre detrás de la espalda**, sin tapar al ciclista.
- Mensaje claro cuando no se encuentra el círculo del pedal.
- Probada con un video real: rodilla 31° de flexión, tobillo 100° (rangos Retul).

## Qué hace

- Detecta el esqueleto con **MediaPipe Pose Landmarker** (Google).
- **Video grabado** (elegir o grabar con el celular) o **cámara en vivo**.
- Mide rodilla, cadera, codo, hombro, tobillo y torso **en movimiento**, y
  los evalúa con un semáforo para **ruta recreativa, ruta competitiva, MTB y
  triatlón**, con rangos basados en estudios (ver Fuentes).
- **Altura de sillín:**
  - con la **estatura**, convierte el ángulo de rodilla en mm a subir/bajar;
  - con la **entrepierna**, da la referencia LeMond (× 0,883);
  - con el **sillín actual**, compara las dos y sugiere la medida final.
- **Medidas reales desde el video:** el pedal gira en un círculo cuyo radio es
  el largo de la biela. La app ajusta ese círculo con RANSAC + un loop de
  refinamiento que descarta los cuadros mal detectados, y así encuentra el
  **eje pedalier** y la **escala mm/píxel**. Con eso mide muslo, pierna,
  torso, brazos, la estatura y la altura del sillín, y lo cruza con la
  estatura ingresada para avisar si la toma tiene perspectiva.
- **Calibración:** si ingresas la altura real del sillín, un botón la guarda
  para que las próximas sesiones midan el sillín con ±8 mm en vez de ±20 mm.
- Revisión cuadro a cuadro del video con los ángulos y el eje pedalier.
- Exporta **reporte HTML** (se imprime a PDF), **CSV**, **JSON** y, en vivo,
  el **video con los ángulos**. Abre CSV de la versión Python anterior.

## 1. Subirlo a GitHub (una sola vez)

1. Crea una cuenta en github.com si no tienes.
2. Instala **GitHub Desktop** (desktop.github.com) e inicia sesión.
3. *File → Add local repository →* elige esta carpeta `bikefit-app`. Te dirá
   que no es un repositorio: pulsa **create a repository** y luego **Publish
   repository** (puede ser privado).
4. En github.com, abre el repositorio → **Settings → Pages → Source: GitHub
   Actions** (para la versión de PC).
5. Pestaña **Actions**: verás "Compilar Bike Fit" corriendo (~6-8 min).

> Usa GitHub Desktop, no "arrastrar archivos" en la web: la carpeta oculta
> `.github` (la que compila el APK) a veces no se sube arrastrando.

## 2. Instalar en Android

En el celular, abre el repositorio en GitHub → **Releases** → última versión →
descarga **BikeFit.apk** e instálalo (Android pedirá permitir "instalar apps
desconocidas" para el navegador). Cada cambio que subas genera un APK nuevo.

> Para actualizar sin desinstalar, el APK tiene que firmarse siempre con la
> misma clave (opcional, ver sección 7).

## 3. Usar en PC

Abre la dirección de GitHub Pages (Settings → Pages la muestra; algo como
`https://TU-USUARIO.github.io/bikefit-app/`) en Chrome o Edge. Con el ícono
"Instalar" de la barra de direcciones queda como app en el escritorio y
funciona sin internet.

Para desarrollar localmente (con Node.js 22+): `npm install` y `npm run dev`.

## 4. Cómo filmar (importante)

- **De perfil**, cámara perpendicular a la bici, a la altura del pedalier.
- **Aléjate 3-4 m y usa zoom** si hace falta: reduce la distorsión de
  perspectiva, que es la mayor fuente de error en las medidas en mm.
- Que se vea todo el cuerpo **y el pie completo** (el círculo del pedal sale del pie).
- Ropa ajustada que contraste con el fondo y buena luz. Sin textos encima.
- 15-30 s pedaleando de forma continua, a ritmo moderado.
- "Lado filmado": déjalo en **Automático**.

**Vista frontal:**
- Cámara **centrada con la bici**, a la altura de la cadera, a 2-3 m. De
  frente se ven mejor las rodillas; desde atrás, las caderas.
- Que se vean caderas, rodillas y tobillos de las dos piernas (que el
  manubrio o los brazos no tapen las rodillas).
- Ingresa la **estatura**: la escala en mm sale del largo de la pierna. Sin
  estatura se supone 175 cm y las medidas son aproximadas.

## 5. Rangos y fuentes

Ángulos interiores medidos en movimiento. La zona verde tiene ±2,5° de
tolerancia de medición. Después viene un margen ámbar propio de cada ángulo y,
fuera de eso, rojo.

| Ángulo (momento) | Ruta recreativa | Ruta competitiva | MTB | Triatlón | Solidez |
|---|---|---|---|---|---|
| Rodilla (extensión máx.) | 140–148° (32–40° flex.) | 142–150° (30–38°) | 138–148° (32–42°) | 140–150° | estudios |
| Cadera (más cerrada) | 62–72° | 55–65° | 66–76° | 50–60° | referencia |
| Torso vs. horizontal | 45–55° | 30–45° | 50–65° | 15–25° | referencia |
| Codo (interior) | 150–160° (20–30° flex.) | 150–160° | 150–160° | — | referencia |
| Hombro (cadera-hombro-codo) | 80–95° | 80–95° | 60–70° | — | orientativo en ruta |
| Tobillo (punto bajo, rodilla-tobillo vs. talón-pie) | 90–100° | 90–100° | 90–100° | 90–100° | referencia |

- **Rodilla:** en dinámico se recomiendan 30–40° de flexión (Ferrer-Roca et
  al., 2012, *J Strength Cond Res* 26:3025). El estático clásico de 25–35°
  (Holmes 1994; Bini, Hume & Croft 2011, *Sports Med* 41:463) da ~8° menos
  flexión que pedaleando (Bini & Hume 2014), por eso aquí se usa el dinámico.
  En la base 3D de Retul la extensión máxima es 32–42° (Scoz et al. 2021,
  *BMJ Open Sport Exerc Med* 7:e001096, 160 ciclistas de MTB).
- **Cadera, torso, hombro y tobillo en MTB:** valores de referencia 3D de Retul
  publicados en Scoz et al. 2021 (cadera cerrada 66–76°, espalda 50–65°,
  hombro 60–70°, tobillo en el punto bajo 90–100°).
- **Ruta:** cadera 55–65° en el punto alto y torso 45–55° recreativo / 30–45°
  rápido (Burt 2014, *Bike Fit*), codo 20–30° de flexión (Burt 2014; 19±8°
  en Holliday & Swart 2021, PMC9219349). El torso erguido es
  el más cómodo para recreativos (Priego Quesada et al. 2017, *J Sports Sci*).
- **Hombro en ruta:** no hay valor científico publicado (Holliday & Swart 2021
  lo reportan como "none to date"). El 80–95° es práctica de fitters y se marca
  "orientativo".
- **Triatlón:** codo y hombro no se evalúan (los aerobars cambian la geometría).
  Cadera y torso son práctica de fitters.
- Las revisiones sistemáticas coinciden en que solo la altura de sillín tiene
  consenso fuerte. Para el resto la evidencia es escasa (Wainwright et al.
  2024), así que trata esos semáforos como guía y no como diagnóstico.

**Cálculo del sillín:** segmentos por estatura con proporciones de
Dempster/Winter (muslo 0,245·H, pierna 0,246·H). LeMond = entrepierna × 0,883,
del centro del eje pedalier a la parte superior del sillín, para bielas de
170 mm. La app compensa 1:1 si tu biela es distinta. Si el cálculo pide mover
más de 40 mm, la app no da la cifra y pide revisar la toma.

**Vista frontal** (rangos de la base de datos de Retul publicados por
Scoz et al. 2021, BMJ Open Sport Exerc Med 7:e001096 y Sensors 21:4473):

| Medida | Referencia | Solidez |
|---|---|---|
| Recorrido lateral de la rodilla | 5-36 mm | referencia (Retul) |
| Inclinación del recorrido de la rodilla | -2° a 4° (+ = se aleja del cuadro al subir) | referencia (Retul) |
| Recorrido lateral de la cadera | 5-20 mm | referencia (Retul) |
| Balanceo de la pelvis | ≤ 10° (sanos 7 ± 2,5°, BMC Musculoskelet Disord 2021) | orientativo |
| Inclinación de hombros | ≤ 3° | orientativo (práctica de fitters) |

Con video 2D los mm son aproximados: la escala sale del largo de la pierna
(0,246 × estatura, Winter 2009), que de frente se ve casi entera cuando está
vertical. Para la rodilla y la cadera solo se marca "fuera de rango" por
exceso: moverse menos que 5 mm no es un problema.

Para cambiar rangos: `src/config.js` (perfil) y `src/frontal.js` (frontal).

## 6. Estructura

```
src/config.js      rangos, fuentes, semáforo
src/analisis.js    pedaladas, pedaleo real, extremos por pedalada, evaluación
src/medidas.js     círculo del pedal (RANSAC + loop), escala, medidas en mm
src/sillin.js      ajuste de sillín por estatura / LeMond
src/pose.js        MediaPipe Pose Landmarker (GPU con respaldo CPU)
src/geometria.js   ángulos + filtro One-Euro
src/overlay.js     dibujo sobre el video (perfil)
src/frontal.js     vista frontal: puntos, pedaladas, medidas, rangos, CSV
src/overlay_frontal.js  dibujo sobre el video (frontal)
src/main.js        interfaz
scripts/test-analisis.mjs   pruebas del perfil (npm test, corren en GitHub antes de compilar)
scripts/test-frontal.mjs    pruebas de la vista frontal con datos sintéticos
.github/workflows/build.yml compila web + APK
```

## 7. (Opcional) Firma fija del APK

Sin esto, cada APK nuevo se firma con una clave distinta y Android obliga a
desinstalar el anterior. Para evitarlo, genera una clave una vez (con Java):

```bash
keytool -genkeypair -v -keystore bikefit.jks -alias bikefit -keyalg RSA -keysize 2048 -validity 10000
```

y en GitHub → Settings → Secrets and variables → Actions crea:
`ANDROID_KEYSTORE_BASE64` (el archivo .jks en base64), `ANDROID_KEYSTORE_PASSWORD`
y `ANDROID_KEY_ALIAS` (`bikefit`). **No subas el .jks al repositorio.**
