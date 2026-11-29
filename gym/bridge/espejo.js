// Recibe de la ventana del gimnasio la lista de apartados y la guarda en el almacenamiento
// de este marco. Un mensaje de cualquier otro origen se ignora.
import { Gym } from "../gym.js";
import { almacenPropio } from "./ventana.js";

export function recibirEspejo(evento, gym) {
  if (evento.origin !== location.origin || evento.data?.protocolo !== "gimnasio-demo-espejo") return false;
  return gym.reemplazarApartados(evento.data.apartados).ok;
}

if (typeof window !== "undefined") {
  const gym = new Gym({ almacen: almacenPropio() });
  window.addEventListener("message", (evento) => {
    if (evento.origin !== location.origin) return;
    recibirEspejo(evento, gym);
  });
}
