# Suite móvil (WebdriverIO + Cucumber + Appium) — Proyecto Telemedicina

Pruebas BDD de las apps Android del Proyecto Telemedicina. Primer producto: **Revamp & Refactory** (`codigo: revamp`).

## Estructura

```
features/<producto>/<modulo>/*.feature        escenarios (1 escenario = 1 TC, tag @TL-Txxxx en el escenario y clave en el nombre)
step-definitions/<producto>/*.steps.ts        steps; cada step de un TC usa paso() con el número y título de Zephyr
step-definitions/comun/hooks.steps.ts         fija el TC del escenario para la evidencia y valida datos (MissingTestData)
src/screens/BaseScreen.ts                     helpers de selectores UiAutomator2 (porId = testID; texto / content-desc; sin XPath)
src/utils/exploracion.ts                      volcarPantalla(): page source + captura para descubrir testIDs (QA_VOLCAR_PANTALLAS=true)
step-definitions/revamp/sesion.steps.ts       precondición común: tutorial → bienvenida → login → Inicio
src/screens/<producto>/<Pantalla>Screen.ts    una clase por pantalla; TODOS los selectores viven aquí
src/utils/evidencia.ts                        paso(): captura paso-NN-<pantalla>.png por paso, pase o falle
src/utils/datos.ts                            datos de prueba (variable de entorno > data/<codigo>.<entorno>.json)
data/revamp.dev.json                          datos NO secretos de Revamp en DEV
```

Escenarios:

| Feature | Tags | Qué hace |
|---|---|---|
| `features/revamp/prestaciones/cita-referencia-presencial.feature` | `@TL-T8206 @regression @android` | TL-T8206 (HU TL-16352, regresión del defecto TL-17043). **Agenda una cita real y consume la referencia.** |
| `features/revamp/notificaciones/notificaciones.feature` | `@revamp @notificaciones @android @sin-tc` | Abre y lee todas las notificaciones no leídas de la cuenta de prueba y verifica que no quede ninguna (lista y contador de la campana). Aún sin TC en Zephyr. |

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
| `ANDROID_PLATFORM_VERSION` | Versión de Android del emulador (opcional; si no coincide con el emulador, Appium no lo encuentra: déjala vacía) |
| `ANDROID_APP_PACKAGE` / `ANDROID_APP_ACTIVITY` | App ya instalada (por defecto `com.tcass.goes.doctorsv` / `com.tcass.goes.doctorsv.MainActivity`). Es el modo por defecto: no reinstala el APK |
| `ANDROID_INSTALL_APP` + `ANDROID_APP_PATH` | Con `ANDROID_INSTALL_APP=true` instala el APK de `ANDROID_APP_PATH` (~240 MB) en lugar de abrir la app instalada |
| `APPIUM_NO_RESET` | Por defecto `true` (`appium:noReset`): conserva la sesión de la app y el tutorial visto entre escenarios y corridas, así el login se hace una sola vez. `false` borra los datos de la app al iniciar |
| `ANDROID_HOME` | SDK de Android; si no está exportado, `wdio.conf.ts` usa `%LOCALAPPDATA%\Android\Sdk` |
| `QA_VOLCAR_PANTALLAS` | `true` para guardar page source + captura en `results/exploracion/` y listar en consola los resource-id (nunca textos) |
| `APPIUM_HOST` / `APPIUM_PORT` | Servidor Appium (por defecto `127.0.0.1:4723`, lo levanta el servicio de WDIO) |
| `REVAMP_APP_USER` / `REVAMP_APP_PASSWORD` | Credenciales del paciente de prueba (`REVAMP_APP_USER` = número de DUI; el login usa tipo de documento DUI). **Solo** por variables de entorno |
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
npx wdio run wdio.conf.ts --cucumberOpts.tags=@notificaciones     # solo notificaciones (npm run test:notificaciones)
npx wdio run wdio.conf.ts --cucumberOpts.tags="@TL-T8206"          # OJO: agenda una cita real
npm run test:regression

# Descubrir testIDs de una pantalla nueva (vuelca results/exploracion/NN-<pantalla>.xml|.png)
QA_VOLCAR_PANTALLAS=true npx wdio run wdio.conf.ts --cucumberOpts.tags=@notificaciones
npm run typecheck
```

Evidencia: `<QA_ARTIFACTS_DIR>/<TL-Txxxx>/paso-NN-<pantalla>.png`, `paso-NN-datos.json` y `pasos.json`
(sin runner: `results/artifacts/`). Escenarios sin TC (`@sin-tc`): carpeta `sin-tc-<nombre-del-escenario>`.
JUnit: `results/junit.xml`.

## Selectores (testID de React Native)

La App Revamp es React Native: cada `testID` aparece como `resource-id` **sin** prefijo de paquete. Selector:
`porId('<id>')` → `android=new UiSelector().resourceId("<id>")`. Donde aún no hay testID se usa texto o
content-desc y queda `// TODO selector`. IDs verificados en DSV 2.0.17:

| Pantalla | testIDs |
|---|---|
| Tutorial | `onboarding_list`, `onboarding_skip_button` (X "Cerrar tutorial"), `onboarding_continue_button`, `onboarding_slide_title_telemedicine` |
| Bienvenida | `on_boarding_login_button`, `on_boarding_sign_up_button`, `on_boarding_emergency_button`, `on_boarding_support_assistance_button` |
| Login | `login_header_title` ("Bienvenido"), `login_cancel_header_button`, `login_doc_type_dropdown` (+ `-input`, por defecto "DUI"), `login_doc_number_input`, `login_password_input`, `login_password_visibility_toggle`, `login_submit_button` (deshabilitado hasta llenar los campos), `login_forgot_password_button`, `login_support_button`, `login_register_link` |
| Inicio | `home_logo_image`, `home_emergency_button`, `home_patient_avatar`, `home_notifications_button` (campana; content-desc "Centro de notificaciones, N no leídas"), `home_notifications_badge` (contador, muestra hasta "9+"; no existe sin no leídas), `schedule_appointment_button`, `home_chronic_program_service_button`, `home_prescriptions_service_button`, `home_clinical_studies_service_button` |
| Barra inferior | `main_tab_home`, `main_tab_agenda`, `main_tab_schedule` ("Agendar una cita"), `main_tab_programs`, `main_tab_profile` |
| Notificaciones | `notif_back_button`, `notif_header_title`, `notif_unread_count` ("N sin leer"), `notif_tabs` (pestañas "Sin leer"/"Leídas" sin testID propio: TODO), `notifications_list` (ScrollView), `notif_card_item_<id>`, `notif_unread_indicator_<id>` (content-desc "No leída"). Detalle: `notif_detail_icon`, `notif_detail_title`, `notif_detail_message`, `notif_detail_action` (vuelve con `notif_back_button`) |
| Sistema (Android 13+) | `com.android.permissioncontroller:id/permission_allow_button`: el diálogo "permitir notificaciones" se acepta en la precondición (la app no se instala vía Appium, así que `autoGrantPermissions` no lo evita) |

Las tarjetas de notificación llevan el nombre del paciente en su content-desc: la suite solo usa los ids y los
datos de apoyo de la evidencia solo guardan conteos.

## Qué verifica Notificaciones

Precondición (`sesion.steps.ts`): si la app ya está en Inicio (por `noReset`) no hace login; si está en tutorial,
bienvenida o login hace el flujo; acepta el diálogo de permiso de notificaciones si aparece.

1. Inicio: captura y lee el contador de la campana; abre la lista (pestaña "Sin leer") y cuenta las no leídas
   (encabezado "N sin leer" y recorrido de la lista con scroll, por ids únicos). La lista es paginada: el conteo por
   lista solo ve el bloque cargado (16 en DSV 2.0.17); el total real es el del encabezado y la campana.
2. Abre una a una cada no leída (si abre un detalle, vuelve con "atrás") hasta el final de la lista; falla si una
   sigue "No leída" tras abrirla dos veces. "Marcar todas
   como leídas" solo se usa como respaldo si quedan no leídas que no se pudieron abrir, y queda registrado en
   `paso-02-datos.json` (`metodo`).
3. La lista "Sin leer" no tiene ninguna y el encabezado no reporta no leídas (captura "después" y de la pestaña "Leídas").
4. De vuelta en Inicio, la campana no muestra contador (captura "después").

Evidencia local (sin subir nada a Zephyr ni a Drive): `npm run evidencia:local -- results/artifacts/<carpeta>`
genera `evidencia.html` (y `evidencia.pdf` si hay Edge/Chrome) en la carpeta del escenario.

## Qué verifica TL-T8206

Los 8 pasos del TC (Pendientes → Importante → consentimientos → centro médico → fecha/hora → confirmación →
Inicio/Agenda → detalle) y, como verificación clave del defecto TL-17043: el médico de la confirmación
(paso 6) es el mismo del detalle de la cita (paso 8) y es distinto del médico que refiere.

## Qué falta

1. **TC de Zephyr para Notificaciones**: hoy es `@sin-tc` (no trazable a Zephyr).
2. **testIDs pendientes**: pestañas de Notificaciones, la sección Pendientes/Atención médica de Inicio
   y el flujo de TL-T8206 siguen con selectores provisionales marcados con `// TODO selector`. El médico mostrado se lee por la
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
