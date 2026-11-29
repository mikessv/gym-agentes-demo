// Lo único que este sitio comparte con otros: la lectura de clases. Apartar no se comparte.
import { Gym } from "../gym.js";
import { accionVerClases } from "../site-actions.js";

// Sitios desde los que se pueden leer las clases.
export const SITIOS_PERMITIDOS = ["http://localhost:8101"];

export function registerActions(actions) {
  // Gym nuevo y sin almacenamiento: el marco del puente no ve los apartados de ningún visitante.
  actions.register(accionVerClases(() => new Gym(), {
    availability: "bridge",
    callerOrigins: SITIOS_PERMITIDOS,
  }));
}
