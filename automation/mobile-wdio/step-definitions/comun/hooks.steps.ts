import { After, Before } from '@wdio/cucumber-framework';
import { cerrarEvidencia, iniciarEvidencia } from '../../src/utils/evidencia';
import { reiniciarContexto } from '../../src/utils/contexto';
import { faltantes } from '../../src/utils/datos';

/** Fija el TC (tag @TL-Txxxx) para la evidencia por paso y reinicia el estado del escenario. */
Before(function (escenario) {
  const tc = iniciarEvidencia(escenario.pickle.tags.map((t) => t.name));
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

After(function () {
  cerrarEvidencia();
});
