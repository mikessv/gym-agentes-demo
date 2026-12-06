// Lo que esta app comparte con otros sitios: una sola lectura, «preferencias_contacto», solo para el gimnasio.
// Devuelve ÚNICAMENTE {avisos_activos, canal_preferido, horario_silencio}. Esta acción corre en un marco de
// este sitio dentro de la página del gimnasio, con su propio almacenamiento: lee lo que la ventana de
// bridge/sync.html copió ahí después de que la persona permitió la consulta (bridge/espejo.js).
import { CLAVE_ESPEJO, FRESCURA_MS, soloContacto } from "../contacto.js";

export const SITIO_GIMNASIO = "http://127.0.0.1:8102";

function almacenPropio() {
  try {
    return globalThis.localStorage || null;
  } catch {
    return null;
  }
}

export function accionPreferenciasContacto({ almacen = almacenPropio(), ahora = () => Date.now() } = {}) {
  return {
    name: "preferencias_contacto",
    description: "Read how the member wants to be contacted by the gym: avisos_activos (true/false), canal_preferido (aviso or llamada) and horario_silencio (true if now is inside the member's quiet hours). Read only, three fields, nothing else. Never weight, measures, meals or workout.",
    effect: "read",
    availability: "bridge",
    callerOrigins: [SITIO_GIMNASIO],
    inputSchema: { type: "object", additionalProperties: false, properties: {} },
    execute: () => {
      try {
        const copia = JSON.parse(almacen?.getItem(CLAVE_ESPEJO) || "null");
        const prefs = soloContacto(copia?.prefs);
        if (!prefs || !Number.isFinite(copia.ts) || ahora() - copia.ts > FRESCURA_MS) {
          return { ok: false, reason: "La persona aún no permitió compartir sus preferencias de contacto (o ya pasaron más de 2 minutos)." };
        }
        return { ok: true, preferencias: prefs };
      } catch {
        return { ok: false, reason: "No hay preferencias de contacto disponibles." };
      }
    },
  };
}

export function registerActions(actions) {
  actions.register(accionPreferenciasContacto());
}
