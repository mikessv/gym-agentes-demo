// Acciones que usa el asistente de esta página. Envuelven las mismas funciones que los botones.
import { App } from "./app.js";
import { pedirConfirmacion } from "./dialogo.js";
import { T } from "./textos.js";

// El diálogo del sitio. Las pruebas lo cambian por uno de guion.
export const Dialogo = { preguntar: (opciones) => pedirConfirmacion(opciones) };

// La regla del dueño se revisa dentro de la acción, no solo en el diálogo: en rojo no hace nada.
function gobernada(accion, hacer) {
  return async (args) => {
    const decision = App.autonomia.decidir(accion);
    if (!decision.permitido) return { ok: false, reason: decision.reason };
    return hacer(args, decision);
  };
}

export function accionVerClases(fuente, extra = {}) {
  return {
    name: "ver_clases",
    description: "Read the gym classes of the next 7 days: id, date, time, name, minutes, free spots and capacity. Changes nothing. Call it for any question about classes, times or free spots.",
    effect: "read",
    inputSchema: {
      type: "object",
      additionalProperties: false,
      properties: {
        dia: { type: "string", maxLength: 20, description: "Only if a day was asked: hoy, mañana, or a weekday in Spanish such as lunes. Leave out for the whole week." },
      },
    },
    execute: (args) => fuente().verClases(args),
    ...extra,
  };
}

export function registerActions(actions) {
  actions.register(accionVerClases(() => App.page));
  actions.register({
    name: "apartar_clase",
    description: "Reserve one spot in a class, only when the visitor asks. Pass clase and dia (and hora if said), or the id from website_ver_clases. The browser asks the visitor to confirm. It can be cancelled later with website_cancelar_clase. Returns a folio.",
    effect: "irreversible",
    inputSchema: {
      type: "object",
      additionalProperties: false,
      properties: {
        idClase: { type: "string", maxLength: 40, description: "Class id from website_ver_clases, if you have it." },
        clase: { type: "string", maxLength: 40, description: "Class name as the member said it, such as Yoga." },
        dia: { type: "string", maxLength: 20, description: "hoy, mañana, or a weekday in Spanish." },
        hora: { type: "string", maxLength: 12, description: "Only if the member said an hour, such as 19:30." },
      },
    },
    execute: gobernada("apartar_clase", (args) => App.page.apartar(args)),
  });
  actions.register({
    name: "cancelar_clase",
    description: "Cancel one class the visitor already reserved, only when the visitor asks. Pass clase and dia as said (and hora if said), or the folio. It only looks among the visitor's reserved classes; if not exactly one matches, nothing changes and the reason says why. The browser asks the visitor to confirm. Returns the freed class and the free spots.",
    effect: "irreversible",
    inputSchema: {
      type: "object",
      additionalProperties: false,
      properties: {
        idClase: { type: "string", maxLength: 40, description: "Folio such as GD-12011930, or class id, if you have it." },
        clase: { type: "string", maxLength: 40, description: "Class name as the visitor said it, such as Yoga." },
        dia: { type: "string", maxLength: 20, description: "hoy, mañana, or a weekday in Spanish." },
        hora: { type: "string", maxLength: 12, description: "Only if the visitor said an hour, such as 19:30." },
      },
    },
    execute: gobernada("cancelar_clase", (args) => App.page.cancelar(args)),
  });
  // Solo en esta página (no se comparte): la usa Retención para el personal de recepción.
  actions.register({
    name: "ver_bandeja",
    description: "Read the reception inbox: follow-up cases of members who did not answer, with days without coming, reason and status. Changes nothing. Only a person at reception closes a case.",
    effect: "read",
    inputSchema: { type: "object", additionalProperties: false, properties: {} },
    // Es una lectura: el runtime no pide confirmación, así que el amarillo lo pide aquí.
    execute: gobernada("ver_bandeja", async (_args, decision) => {
      if (decision.confirmar && !(await Dialogo.preguntar({ titulo: T.bandejaTitulo, texto: T.bandejaTexto, si: T.bandejaSi, no: T.bandejaNo }))) {
        return { ok: false, reason: T.autonomiaNoAceptada };
      }
      return App.recepcion.verBandeja();
    }),
  });
}
