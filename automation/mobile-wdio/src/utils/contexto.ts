/** Estado compartido entre los steps de UN escenario (se reinicia en el hook Before). */
export type ContextoEscenario = {
  tc: string | null;
  fecha?: string;
  hora?: string;
  medicoConfirmacion?: string;
  medicoDetalle?: string;
};

export const contexto: ContextoEscenario = { tc: null };

export function reiniciarContexto(tc: string | null): void {
  for (const k of Object.keys(contexto)) delete (contexto as Record<string, unknown>)[k];
  contexto.tc = tc;
}
