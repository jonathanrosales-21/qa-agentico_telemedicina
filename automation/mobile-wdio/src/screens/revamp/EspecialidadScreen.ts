import { BaseScreen, porTexto } from '../BaseScreen';

/** Selección de especialidad: con UNA sola referencia NO debe mostrarse (Figma). */
export class EspecialidadScreen extends BaseScreen {
  // TODO selector: pedir accessibility id a Desarrollo (título de la selección de especialidad; confirmar texto en Figma)
  protected readonly ancla = porTexto('Selecciona la especialidad');
}
