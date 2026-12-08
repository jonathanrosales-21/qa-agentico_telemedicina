# language: es
# Escenario solicitado por QA; aún sin caso de prueba en Zephyr (@sin-tc): no tiene clave TL-T.
# Usa la cuenta de prueba: está autorizado marcar sus notificaciones como leídas.
@revamp @notificaciones @android
Característica: App - Revamp - Notificaciones del paciente
  Como paciente de la App Revamp
  quiero revisar mis notificaciones
  para no dejar avisos sin leer.

  Antecedentes:
    Dado que el paciente de prueba inició sesión en la App Revamp

  @sin-tc
  Escenario: Leer todas las notificaciones no leídas de la cuenta
    Cuando paso 1: abre las notificaciones desde la campana de Inicio
    Y paso 2: abre y lee cada notificación no leída hasta el final de la lista
    Entonces paso 3: la lista no tiene notificaciones sin leer
    Y paso 4: la campana de Inicio no muestra contador de no leídas
