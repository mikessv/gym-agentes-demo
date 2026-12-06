// Recibe de la ventana de esta app (bridge/sync.html) las preferencias de contacto y las guarda en el
// almacenamiento de este marco. Un mensaje de cualquier otro origen se ignora; solo se guardan los tres campos.
import { CLAVE_ESPEJO, soloContacto } from "../contacto.js";

export function recibirEspejo(evento, almacen, ahora = () => Date.now()) {
  if (evento.origin !== location.origin || evento.data?.protocolo !== "socio-demo-espejo") return false;
  const prefs = soloContacto(evento.data.prefs);
  if (!prefs) return false;
  almacen.setItem(CLAVE_ESPEJO, JSON.stringify({ prefs, ts: ahora() }));
  return true;
}

if (typeof window !== "undefined") {
  window.addEventListener("message", (evento) => {
    if (evento.origin !== location.origin) return;
    recibirEspejo(evento, window.localStorage);
  });
}
