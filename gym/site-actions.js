// Acciones que usa el asistente de esta página. Envuelven las mismas funciones que los botones.
import { App } from "./app.js";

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
    description: "Reserve one spot in a class, only when the visitor asks. First call website_ver_clases to get the id. The browser asks the visitor to confirm. It cannot be cancelled. Returns a folio.",
    effect: "irreversible",
    inputSchema: {
      type: "object",
      additionalProperties: false,
      required: ["idClase"],
      properties: {
        idClase: { type: "string", maxLength: 20, description: "Class id from website_ver_clases." },
      },
    },
    execute: (args) => App.page.apartar(args),
  });
}
