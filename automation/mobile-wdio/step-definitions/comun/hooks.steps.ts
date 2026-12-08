import { After, Before } from '@wdio/cucumber-framework';
import { cerrarEvidencia, iniciarEvidencia } from '../../src/utils/evidencia';
import { reiniciarContexto } from '../../src/utils/contexto';
import { faltantes } from '../../src/utils/datos';

/** Diagnóstico sin valores: solo los NOMBRES de las variables REVAMP_* definidas (para detectar errores de nombre). */
const nombresRevamp = (): string => Object.keys(process.env).filter((k) => k.startsWith('REVAMP_')).sort().join(', ') || '(ninguna)';

/** Fija el TC (tag @TL-Txxxx; o la carpeta sin-tc-<escenario>) para la evidencia por paso y reinicia el estado. */
Before(function (escenario) {
  const tc = iniciarEvidencia(escenario.pickle.tags.map((t) => t.name), escenario.pickle.name);
  reiniciarContexto(tc);
});

/** Sin credenciales o datos de prueba el escenario no se ejecuta (MissingTestData), en vez de fallar. */
Before({ tags: '@TL-T8206' }, function () {
  const faltan = [
    ...['REVAMP_APP_USER', 'REVAMP_APP_PASSWORD'].filter((n) => !process.env[n]?.trim()),
    ...faltantes('revamp', ['REVAMP_ESPECIALIDAD', 'REVAMP_CENTRO', 'REVAMP_MEDICO_REFIERE']),
  ];
  if (faltan.length) {
    console.warn(`MissingTestData: faltan ${faltan.join(', ')}`);
    return 'skipped';
  }
  return undefined;
});

/** Notificaciones solo necesita las credenciales del paciente de prueba. */
Before({ tags: '@notificaciones' }, function () {
  const faltan = ['REVAMP_APP_USER', 'REVAMP_APP_PASSWORD'].filter((n) => !process.env[n]?.trim());
  if (faltan.length) {
    console.warn(`MissingTestData: faltan ${faltan.join(', ')}. Variables REVAMP_* definidas: ${nombresRevamp()}`);
    return 'skipped';
  }
  return undefined;
});

After(function () {
  cerrarEvidencia();
});
