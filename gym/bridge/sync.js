// Ventana de unos segundos del propio gimnasio: manda la lista de apartados a los espejos de la página que la abrió.
import { Gym } from "../gym.js";
import { ListaRiesgo } from "../lista-riesgo.js";
import { almacenPropio, avisarEspejos } from "./ventana.js";

let veces = 0;
const envio = setInterval(() => {
  avisarEspejos(new Gym({ almacen: almacenPropio() }).listaApartados(), new ListaRiesgo({ almacen: almacenPropio() }).outbox);
  veces += 1;
  if (veces >= 8) {
    clearInterval(envio);
    window.close();
  }
}, 250);
