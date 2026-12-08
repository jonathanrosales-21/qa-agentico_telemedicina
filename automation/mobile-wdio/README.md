# Suite móvil (WebdriverIO + Cucumber + Appium) — Proyecto Telemedicina

Pruebas BDD de las apps Android del Proyecto Telemedicina. Primer producto: **Revamp & Refactory** (`codigo: revamp`).

## Estructura

```
features/<producto>/<modulo>/*.feature        escenarios (1 escenario = 1 TC, tag @TL-Txxxx en el escenario y clave en el nombre)
step-definitions/<producto>/*.steps.ts        steps; cada step de un TC usa paso() con el número y título de Zephyr
step-definitions/comun/hooks.steps.ts         fija el TC del escenario para la evidencia y valida datos (MissingTestData)
src/screens/BaseScreen.ts                     helpers de selectores UiAutomator2 (texto / content-desc, sin XPath)
src/screens/<producto>/<Pantalla>Screen.ts    una clase por pantalla; TODOS los selectores viven aquí
src/utils/evidencia.ts                        paso(): captura paso-NN-<pantalla>.png por paso, pase o falle
src/utils/datos.ts                            datos de prueba (variable de entorno > data/<codigo>.<entorno>.json)
data/revamp.dev.json                          datos NO secretos de Revamp en DEV
```

TC automatizado: **TL-T8206** (HU TL-16352, regresión del defecto TL-17043) en
`features/revamp/prestaciones/cita-referencia-presencial.feature`.

## Requisitos

- Node 20+ y `npm install` en esta carpeta.
- Android Studio con Android SDK (`ANDROID_HOME` / `ANDROID_SDK_ROOT`) y un emulador encendido (`adb devices`).
- Appium 2 y el driver `uiautomator2` (vienen como dependencias; `npx appium driver list --installed`).
- El APK de DEV de la App Revamp (2.0.12 (244) o superior) o la app ya instalada en el emulador.

## Variables de entorno

Se cargan del archivo de entorno de la raíz del repo (no se versiona) o del entorno del proceso.

| Variable | Uso |
|---|---|
| `ANDROID_DEVICE_NAME` | Nombre del dispositivo (ej. `emulator-5554`) |
| `ANDROID_PLATFORM_VERSION` | Versión de Android del emulador (opcional) |
| `ANDROID_APP_PATH` | Ruta al APK de DEV; **o bien** `ANDROID_APP_PACKAGE` + `ANDROID_APP_ACTIVITY` si ya está instalada |
| `APPIUM_HOST` / `APPIUM_PORT` | Servidor Appium (por defecto `127.0.0.1:4723`, lo levanta el servicio de WDIO) |
| `REVAMP_APP_USER` / `REVAMP_APP_PASSWORD` | Credenciales del paciente de prueba. **Solo** por variables de entorno |
| `REVAMP_ESPECIALIDAD` | Especialidad E1 de la referencia pendiente (ej. Cirugía General) |
| `REVAMP_CENTRO` | Establecimiento donde se agenda (por defecto `QAJON16`) |
| `REVAMP_MEDICO_REFIERE` | Médico que generó la referencia en PM. Obligatorio (verificación del defecto TL-17043) |
| `REVAMP_MEDICO_ESPERADO` | Opcional: especialista que debe atender; si se indica, se compara en confirmación y detalle |

Los datos de prueba también pueden ir en `data/revamp.dev.json` (la variable de entorno tiene prioridad).
Si faltan credenciales o datos obligatorios, el escenario se salta con `MissingTestData` en lugar de fallar.

## Cómo ejecutar

```bash
# Desde la raíz del repo (recomendado: normaliza el JUnit, arma el PDF de evidencia y lo asocia a Zephyr)
python -m tools.runner_tool run --run-id <run_id> --producto "Revamp & Refactory" --tc TL-T8206

# Directo en esta carpeta
npx wdio run wdio.conf.ts --cucumberOpts.tags="@TL-T8206"
npm run test:regression
npm run typecheck
```

Evidencia: `<QA_ARTIFACTS_DIR>/<TL-Txxxx>/paso-NN-<pantalla>.png`, `paso-NN-datos.json` y `pasos.json`
(sin runner: `results/artifacts/`). JUnit: `results/junit.xml`.

## Qué verifica TL-T8206

Los 8 pasos del TC (Pendientes → Importante → consentimientos → centro médico → fecha/hora → confirmación →
Inicio/Agenda → detalle) y, como verificación clave del defecto TL-17043: el médico de la confirmación
(paso 6) es el mismo del detalle de la cita (paso 8) y es distinto del médico que refiere.

## Qué falta

1. **APK de DEV** de Revamp: la suite no se ha ejecutado aún contra la app.
2. **Accessibility ids**: todos los selectores son provisionales (texto visible / content-desc / clase) y están
   marcados con `// TODO selector: pedir accessibility id a Desarrollo`. El médico mostrado se lee por la
   etiqueta "Médico" o el prefijo "Dr./Dra.": hay que confirmarlo con la app real.
3. **Dato por corrida**: cada ejecución consume la referencia (queda agendada). Antes de cada corrida hace falta
   una Referencia Interna Presencial nueva en estado Pendiente de agendar (generada desde PM) para el paciente de
   prueba, con una sola referencia pendiente, y agenda presencial publicada en WFM para el centro.
4. **runner_tool (mobile)**: hoy solo arma `resultado["pasos"]` para web (desde el results.json de Playwright),
   así que en mobile el PDF de evidencia sale con todos los pasos como "No ejecutado por la automatización" y
   sin capturas, y a Zephyr no llega el resultado por paso. Además solo recoge evidencias de TCs que no pasan.
   Ajuste propuesto (en `tools/`, fuera del alcance de esta suite): para mobile, leer
   `artifacts/<run>/mobile/<TC>/pasos.json` (`{tc_key, pasos: [{titulo, estado, error, ...}]}`, mismo formato que
   los pasos web) en `resultado["pasos"]` y recoger las evidencias `paso-NN-*` también cuando el TC pasa.
