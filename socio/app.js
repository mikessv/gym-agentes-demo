// La única instancia de la página: la comparten los botones y las acciones del asistente.
import { Socio } from "./socio.js";

function almacenDelNavegador() {
  try {
    return globalThis.localStorage || null;
  } catch {
    return null;
  }
}

export class App {
  static page = new Socio({ almacen: almacenDelNavegador() });
}
