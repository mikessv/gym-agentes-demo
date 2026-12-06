// La única instancia de la página: la comparten los botones y las acciones del asistente.
import { Gym } from "./gym.js";
import { Recepcion } from "./recepcion.js";
import { Autonomia } from "./autonomia.js";
import { ListaRiesgo } from "./lista-riesgo.js";
import { PuenteSocio } from "./puente-socio.js";

function almacenDelNavegador() {
  try {
    return globalThis.localStorage || null;
  } catch {
    return null;
  }
}

export class App {
  static page = new Gym({ almacen: almacenDelNavegador() });
  static recepcion = new Recepcion({ almacen: almacenDelNavegador() });
  static autonomia = new Autonomia({ almacen: almacenDelNavegador() });
  static socio = new PuenteSocio();
  static lista = new ListaRiesgo({ almacen: almacenDelNavegador(), consultarSocio: () => App.socio.consultarPreferencias() });
}
