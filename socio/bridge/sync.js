// Ventana de unos segundos de esta app: manda al marco oculto del gimnasio SOLO las tres preferencias de contacto.
import { Socio } from "../socio.js";
import { preferenciasDeContacto } from "../contacto.js";

function enviar() {
  const opener = globalThis.opener;
  if (!opener) return;
  const socio = new Socio({ almacen: globalThis.localStorage });
  const { estado, prefs } = socio.verRetencion();
  const mensaje = { protocolo: "socio-demo-espejo", prefs: preferenciasDeContacto({ prefs, retencion: estado }) };
  try {
    for (let i = 0; i < opener.frames.length; i += 1) opener.frames[i].postMessage(mensaje, location.origin);
  } catch {
    // Si la página del gimnasio ya cerró, no hay espejo que actualizar.
  }
}

let veces = 0;
const envio = setInterval(() => {
  enviar();
  veces += 1;
  if (veces >= 8) {
    clearInterval(envio);
    window.close();
  }
}, 250);
