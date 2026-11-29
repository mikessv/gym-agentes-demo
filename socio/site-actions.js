// Acciones que usa Concierge. Envuelven las mismas funciones que la página.
// Peso y grasa no tienen acción a propósito: ningún asistente puede leerlos.
import { App } from "./app.js";

const SIN_ARGUMENTOS = { type: "object", additionalProperties: false, properties: {} };

export function registerActions(actions) {
  actions.register({
    name: "ver_rutina",
    description: "Read today's workout of this member (exercises, sets, done) and the link to the gym's page. Changes nothing. Call it for questions about training today.",
    effect: "read",
    inputSchema: SIN_ARGUMENTOS,
    execute: () => App.page.verRutina(),
  });
  actions.register({
    name: "ver_dieta",
    description: "Read the meals this member wrote down. Private: never copy them into a request to another site. Changes nothing. Call it only for questions about food.",
    effect: "read",
    inputSchema: SIN_ARGUMENTOS,
    execute: () => App.page.verDieta(),
  });
}
