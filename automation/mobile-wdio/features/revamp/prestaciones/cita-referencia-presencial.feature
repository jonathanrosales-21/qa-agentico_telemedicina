# language: es
@revamp @prestaciones @TL-16352
Característica: App - Prestaciones - Revamp - Cita de referencia interna presencial
  Como paciente con una referencia interna presencial pendiente de agendar
  quiero agendar la cita desde la App Revamp
  para ser atendido por el especialista en un centro de la red.

  Antecedentes:
    Dado que el paciente de prueba inició sesión en la App Revamp

  # Regresión del defecto TL-17043: la confirmación mostraba el médico que refiere y no el que atiende.
  @TL-T8206 @regression @android
  Escenario: TL-T8206 Agendamiento completo de la cita presencial con una referencia
    Cuando paso 1: desde el aviso de Pendientes inicia el flujo de la referencia
    Y paso 2: indica que no tiene síntomas de emergencia
    Y paso 3: marca los 3 consentimientos y continúa
    Y paso 4: elige el centro médico de la referencia
    Y paso 5: elige una fecha y una hora disponibles y continúa
    Entonces paso 6: la confirmación muestra la cita con el médico que atiende
    Y paso 7: la cita aparece Programada en Inicio y en Agenda
    Y paso 8: el detalle de la cita muestra el mismo médico de la confirmación
