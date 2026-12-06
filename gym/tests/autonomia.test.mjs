// Límites de autonomía del panel del dueño: se respetan dentro de las acciones, no solo en pantalla.
// Runtime real con modelo de guion y ventana falsa. No llaman a ninguna IA.
import assert from "node:assert/strict";
import { readFile } from "node:fs/promises";
import test from "node:test";
import { ActionRegistry } from "../runtime/actions.js";
import { AgentNetwork } from "../runtime/kernel.js";
import { runAgent } from "../runtime/runner.js";
import { TraceBus } from "../runtime/trace.js";
import { App } from "../app.js";
import { Autonomia } from "../autonomia.js";
import { Gym } from "../gym.js";
import { Recepcion } from "../recepcion.js";
import { accionApartarCompartida, accionAvisarRecepcion, accionCancelarCompartida } from "../bridge/bridge-actions.js";
import { Dialogo, registerActions } from "../site-actions.js";
import { AssistantMount } from "../site.js";
import { ScriptedModel } from "./scripted_model.mjs";

const BASE = "http://127.0.0.1:8102";
const leer = async (nombre) => JSON.parse(await readFile(new URL(`../${nombre}`, import.meta.url), "utf8"));
const manifest = await leer("agent-manifest.json");
const network = new AgentNetwork(await leer("gym_demo.network.json"), "gym_demo");
const scope = { base: BASE, network: "gym_demo" };
const LUNES = () => new Date(2026, 10, 30, 12, 0);
const SOCIO = "http://localhost:8101";
const AGENTE = { callerOrigin: SOCIO, requestId: "3f2a9c1e-0000-4000-8000-000000000000:0" }; // como lo pone el runtime
const BOTON = { callerOrigin: SOCIO, requestId: "socio-0123456789abcdef01234567" }; // como lo pone puente-gym.js
App.page.ahora = LUNES;
globalThis.document = { URL: `${BASE}/` }; // AssistantMount.review lee el origen de la página

function memoria() {
  const datos = new Map();
  return { getItem: (k) => datos.get(k) ?? null, setItem: (k, v) => datos.set(k, v) };
}

// Diálogo de guion: cuenta las veces que se mostró y contesta lo que se le diga.
function dialogo(respuesta) {
  const veces = [];
  Dialogo.preguntar = async (opciones) => {
    veces.push(opciones.titulo);
    return respuesta;
  };
  return veces;
}

async function correr(llamada) {
  const actions = new ActionRegistry();
  registerActions({ register: actions.register.bind(actions, scope) });
  const llm = new ScriptedModel([llamada, { text: "listo" }]);
  await runAgent({
    network, manifest, actions, llm, baseOrigin: BASE, displayOrigin: new URL(BASE).host, trace: new TraceBus(),
    isTop: true, frontMan: "gym", history: [], confirmWebsiteActions: AssistantMount.review,
  }, "gym", "pedido", null, []);
  return llm.toolResults(1)[0];
}

const reiniciar = () => {
  App.page.apartados = [];
  App.autonomia = new Autonomia();
  App.recepcion = new Recepcion({ ahora: LUNES });
};

test("reglas: valores base, niveles válidos y lo irreversible siempre se confirma", () => {
  const a = new Autonomia({ almacen: memoria() });
  assert.deepEqual(a.todas(), { apartar_clase: "amarillo", cancelar_clase: "amarillo", avisar_recepcion: "amarillo", ver_bandeja: "verde", enviar_aviso_riesgo: "amarillo" });
  assert.equal(a.cambiar("apartar_clase", "morado").ok, false);
  assert.equal(a.cambiar("borrar_todo", "verde").ok, false);
  assert.equal(a.nivel("borrar_todo"), "rojo", "una acción desconocida no se hace sola");
  a.cambiar("apartar_clase", "verde");
  a.cambiar("cancelar_clase", "verde");
  assert.deepEqual(a.decidir("apartar_clase"), { permitido: true, confirmar: false, nivel: "verde" });
  assert.equal(a.decidir("cancelar_clase").confirmar, true, "cancelar es irreversible: la persona confirma aunque sea verde");
  a.cambiar("apartar_clase", "rojo");
  assert.equal(a.decidir("apartar_clase").permitido, false);
  assert.match(a.decidir("apartar_clase").reason, /solo una persona.*No se hizo nada/);
});

test("el panel se guarda en el almacenamiento del gym y lo lee otra instancia (la ventana)", () => {
  const almacen = memoria();
  new Autonomia({ almacen }).cambiar("avisar_recepcion", "rojo");
  assert.equal(new Autonomia({ almacen }).nivel("avisar_recepcion"), "rojo");
  almacen.setItem("gimnasio-demo.autonomia", "{dañado");
  assert.equal(new Autonomia({ almacen }).nivel("avisar_recepcion"), "amarillo");
});

test("asistente del gym, apartar: verde sin diálogo, amarillo con diálogo, rojo se niega sin cambiar nada", async () => {
  reiniciar();
  const llamada = { tool: "website_apartar_clase", arguments: { clase: "Yoga", dia: "hoy" } };
  App.autonomia.cambiar("apartar_clase", "verde");
  let veces = dialogo(true);
  assert.equal((await correr(llamada)).result.ok, true);
  assert.deepEqual(veces, [], "verde: lo hizo solo");
  assert.deepEqual(App.page.apartados, ["2026-11-30_1930"]);

  reiniciar();
  App.autonomia.cambiar("apartar_clase", "amarillo");
  veces = dialogo(false);
  assert.equal((await correr(llamada)).status, "cancelled");
  assert.equal(veces.length, 1, "amarillo: pidió confirmación");
  assert.deepEqual(App.page.apartados, []);

  reiniciar();
  App.autonomia.cambiar("apartar_clase", "rojo");
  veces = dialogo(true);
  const recibo = await correr(llamada);
  assert.equal(recibo.result.ok, false);
  assert.match(recibo.result.reason, /solo una persona/);
  assert.deepEqual(veces, [], "rojo: ni siquiera pregunta");
  assert.deepEqual(App.page.apartados, []);
});

test("rojo se respeta en la acción aunque alguien conteste que sí", async () => {
  reiniciar();
  App.autonomia.cambiar("cancelar_clase", "rojo");
  App.page.apartar({ idClase: "2026-11-30_1930" });
  const actions = new ActionRegistry();
  registerActions({ register: actions.register.bind(actions, scope) });
  const [entrada] = [...actions.entries.values()].filter((e) => e.name === "cancelar_clase");
  const plan = actions.prepare({ kind: "action", action: entrada.ref, arguments: { clase: "Yoga" } });
  const receipts = await actions.execute(plan, async () => true, "x");
  assert.equal(receipts[0].result.ok, false);
  assert.deepEqual(App.page.apartados, ["2026-11-30_1930"]);
});

test("cancelar en verde sigue pidiendo confirmación (irreversible)", async () => {
  reiniciar();
  App.page.apartar({ idClase: "2026-11-30_1930" });
  App.autonomia.cambiar("cancelar_clase", "verde");
  const veces = dialogo(true);
  assert.equal((await correr({ tool: "website_cancelar_clase", arguments: { clase: "Yoga" } })).result.ok, true);
  assert.equal(veces.length, 1);
});

test("leer la bandeja: verde la lee, amarillo pregunta, rojo se niega", async () => {
  const llamada = { tool: "website_ver_bandeja", arguments: {} };
  reiniciar();
  let veces = dialogo(true);
  assert.equal((await correr(llamada)).result.ok, true);
  assert.deepEqual(veces, []);
  App.autonomia.cambiar("ver_bandeja", "amarillo");
  veces = dialogo(false);
  assert.equal((await correr(llamada)).result.ok, false);
  assert.equal(veces.length, 1);
  App.autonomia.cambiar("ver_bandeja", "rojo");
  veces = dialogo(true);
  const recibo = await correr(llamada);
  assert.equal(recibo.result.ok, false);
  assert.ok(!("casos" in recibo.result));
  assert.deepEqual(veces, []);
});

// Ventana falsa del gimnasio: registra si pidió confirmación o solo avisó.
function ventanaFalsa(confirma = true) {
  const registro = { pedidos: 0, avisos: [] };
  registro.ventana = {
    pedir: async ({ hacer }) => {
      registro.pedidos += 1;
      return confirma ? hacer() : { ok: false, reason: "canceló" };
    },
    aviso: ({ titulo }) => registro.avisos.push(titulo),
  };
  return registro;
}

test("ventana del gimnasio: rojo niega al asistente pero no a una persona con su botón", async () => {
  const gym = new Gym({ almacen: memoria(), ahora: LUNES });
  const autonomia = new Autonomia({ almacen: memoria() });
  autonomia.cambiar("apartar_clase", "rojo");
  const r = ventanaFalsa();
  const accion = accionApartarCompartida(() => gym, { autonomia, ventana: r.ventana });
  const negado = await accion.execute({ clase: "Yoga", dia: "hoy" }, AGENTE);
  assert.equal(negado.ok, false);
  assert.match(negado.reason, /solo una persona/);
  assert.equal(r.pedidos, 0);
  assert.deepEqual(gym.listaApartados(), []);
  const persona = await accion.execute({ clase: "Yoga", dia: "hoy" }, BOTON);
  assert.equal(persona.ok, true);
  assert.equal(r.pedidos, 1, "la persona confirma en la ventana");
});

test("ventana del gimnasio: verde aparta sin el clic, pero cancelar y los botones siempre confirman", async () => {
  const gym = new Gym({ almacen: memoria(), ahora: LUNES });
  const autonomia = new Autonomia({ almacen: memoria() });
  for (const a of ["apartar_clase", "cancelar_clase", "avisar_recepcion"]) autonomia.cambiar(a, "verde");
  const r = ventanaFalsa();
  const solo = await accionApartarCompartida(() => gym, { autonomia, ventana: r.ventana }).execute({ clase: "Yoga", dia: "hoy" }, AGENTE);
  assert.equal(solo.ok, true);
  assert.equal(solo.sin_confirmar, true);
  assert.equal(r.pedidos, 0);
  assert.equal(r.avisos.length, 1, "la ventana dice que lo hizo el asistente");
  await accionCancelarCompartida(() => gym, { autonomia, ventana: r.ventana }).execute({ clase: "Yoga" }, AGENTE);
  assert.equal(r.pedidos, 1, "cancelar pide confirmación aunque sea verde");
  await accionApartarCompartida(() => gym, { autonomia, ventana: r.ventana }).execute({ clase: "Yoga", dia: "hoy" }, BOTON);
  assert.equal(r.pedidos, 2, "un botón de persona confirma siempre");
  const recepcion = new Recepcion({ almacen: memoria(), ahora: LUNES });
  autonomia.cambiar("avisar_recepcion", "amarillo");
  await accionAvisarRecepcion(() => recepcion, { autonomia, ventana: r.ventana }).execute({ diasSinVenir: 5, motivo: "sin_respuesta" }, AGENTE);
  assert.equal(r.pedidos, 3, "amarillo pide confirmación");
});
