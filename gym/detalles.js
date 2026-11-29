// Lo que se muestra antes de confirmar un apartado, en la página y en la ventana del gym.
import { T } from "./textos.js";

export function detallesDeClase(clase) {
  return {
    [T.rotuloClase]: clase.nombre,
    [T.rotuloCuando]: `${clase.dia}, ${clase.hora}`,
    [T.rotuloLibres]: clase.lugares_libres,
  };
}

