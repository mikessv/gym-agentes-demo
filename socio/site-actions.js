// Acciones que usan Concierge y Coach. Envuelven las mismas funciones que los botones de la página.
// Peso, grasa y medidas no tienen acción de lectura: ningún asistente puede leerlas.
// calcular_orientativo usa las medidas dentro de la página y al asistente solo le dice si se mostró.
import { App } from "./app.js";

const SIN_ARGUMENTOS = { type: "object", additionalProperties: false, properties: {} };
const objeto = (required, properties) => ({ type: "object", additionalProperties: false, required, properties });

export function registerActions(actions) {
  actions.register({
    name: "ver_rutina",
    description: "Read today's workout of this member: exercise ids, names, sets and done. Changes nothing. Call it again in each turn that needs it, and before changing an exercise.",
    effect: "read",
    inputSchema: SIN_ARGUMENTOS,
    execute: () => App.page.verRutina(),
  });
  actions.register({
    name: "ver_dieta",
    description: "Read the meals this member wrote down, with ids. Private: never copy them into a request to another site. Changes nothing. Call it before changing a meal.",
    effect: "read",
    inputSchema: SIN_ARGUMENTOS,
    execute: () => App.page.verDieta(),
  });
  actions.register({
    name: "agregar_ejercicio",
    description: "Add an exercise to today's workout, only when the member asks. Returns the updated workout.",
    effect: "write",
    inputSchema: objeto(["nombre", "series"], {
      nombre: { type: "string", maxLength: 60, description: "Exercise name in Spanish." },
      series: { type: "string", maxLength: 30, description: "Sets and reps, such as 3 × 10, or minutes." },
    }),
    execute: (args) => App.page.agregarEjercicio(args),
  });
  actions.register({
    name: "cambiar_ejercicio",
    description: "Change the name or sets of one exercise of today's workout, only when the member asks. Call website_ver_rutina first and use its id.",
    effect: "write",
    inputSchema: objeto(["idEjercicio"], {
      idEjercicio: { type: "string", maxLength: 20, description: "Exercise id from website_ver_rutina." },
      nombre: { type: "string", maxLength: 60 },
      series: { type: "string", maxLength: 30 },
    }),
    execute: (args) => App.page.cambiarEjercicio(args),
  });
  actions.register({
    name: "quitar_ejercicio",
    description: "Remove one exercise from today's workout, only when the member asks. Call website_ver_rutina first and use its id. The page asks the member to confirm. It cannot be undone.",
    effect: "irreversible",
    inputSchema: objeto(["idEjercicio"], { idEjercicio: { type: "string", maxLength: 20, description: "Exercise id from website_ver_rutina." } }),
    execute: (args) => App.page.quitarEjercicio(args),
  });
  actions.register({
    name: "agregar_comida",
    description: "Add a meal to the member's plan, only when the member asks. Returns the updated meals.",
    effect: "write",
    inputSchema: objeto(["momento", "texto"], {
      momento: { type: "string", maxLength: 30, description: "When, such as Desayuno, Comida, Cena or Colación." },
      texto: { type: "string", maxLength: 120, description: "What the member eats, in Spanish." },
    }),
    execute: (args) => App.page.agregarComida(args),
  });
  actions.register({
    name: "cambiar_comida",
    description: "Change one meal of the member's plan, only when the member asks. Give the meal's id from website_ver_dieta, or its momento (such as Cena) when you do not have the id, and the new texto.",
    effect: "write",
    inputSchema: objeto(["texto"], {
      id: { type: "integer", minimum: 1, maximum: 999, description: "Meal id from website_ver_dieta, if you have it." },
      momento: { type: "string", maxLength: 30, description: "Which meal, such as Desayuno, Comida or Cena." },
      texto: { type: "string", maxLength: 120, description: "What the member will eat, in Spanish." },
    }),
    execute: (args) => App.page.cambiarComida(args),
  });
  actions.register({
    name: "quitar_comida",
    description: "Remove one meal from the member's plan, only when the member asks. Call website_ver_dieta first and use its id. The page asks the member to confirm. It cannot be undone.",
    effect: "irreversible",
    inputSchema: objeto(["id"], { id: { type: "integer", minimum: 1, maximum: 999, description: "Meal id from website_ver_dieta." } }),
    execute: (args) => App.page.quitarComida(args),
  });
  actions.register({
    name: "calcular_orientativo",
    description: "Show on the page a guidance-only estimate of body fat, daily energy and macros from the member's private measures. Not medical advice. The numbers stay on the page: the result only says whether it was shown or what is missing. Never guess the numbers.",
    effect: "read",
    inputSchema: SIN_ARGUMENTOS,
    execute: () => App.page.calcularParaAsistente(),
  });
}
