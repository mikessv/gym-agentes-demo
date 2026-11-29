// Pruebas del sitio del gimnasio con el runtime real y un modelo de guion. No llaman a ninguna IA.
import assert from "node:assert/strict";
import { readFile } from "node:fs/promises";
import test from "node:test";
import { ActionRegistry } from "../runtime/actions.js";
import { AgentNetwork, validateNetwork } from "../runtime/kernel.js";
import { buildToolTable, runAgent } from "../runtime/runner.js";
import { TraceBus } from "../runtime/trace.js";
import { App } from "../app.js";
import { Gym } from "../gym.js";
import { registerActions as accionesCompartidas } from "../bridge/bridge-actions.js";
import { registerActions } from "../site-actions.js";
import { ScriptedModel } from "./scripted_model.mjs";

const BASE = "http://127.0.0.1:8102";
const leer = async (nombre) => JSON.parse(await readFile(new URL(`../${nombre}`, import.meta.url), "utf8"));
const manifest = await leer("agent-manifest.json");
const network = new AgentNetwork(await leer("gym_demo.network.json"), "gym_demo");
const scope = { base: BASE, network: "gym_demo" };

// Lunes 30 de noviembre de 2026, 12:00 hora local.
const LUNES = () => new Date(2026, 10, 30, 12, 0);
App.page.ahora = LUNES;

function memoria() {
  const datos = new Map();
  return { getItem: (k) => datos.get(k) ?? null, setItem: (k, v) => datos.set(k, v) };
}

async function registro(registrar) {
  const actions = new ActionRegistry();
  await registrar({ register: actions.register.bind(actions, scope) });
  return actions;
}

function contexto(actions, llm, extra = {}) {
  return {
    network, manifest, actions, llm, baseOrigin: BASE, displayOrigin: new URL(BASE).host,
    trace: new TraceBus(), isTop: true, frontMan: "gym", history: [], ...extra,
  };
}

test("la red es válida, usa el modelo local y no tiene modo demo", () => {
  assert.deepEqual(validateNetwork(network).errors, []);
  assert.equal(network.config.llm_config.model_name, "llama3.2:3b");
  assert.equal(network.config.demo_mode, undefined);
  assert.equal(manifest.peer_policy.mode, "closed");
});

test("solo ofrece clases que aún no empiezan, en 7 días", () => {
  const gym = new Gym({ ahora: LUNES });
  const { clases, hoy } = gym.verClases();
  assert.equal(hoy, "lunes 30 nov");
  assert.ok(!clases.some((c) => c.id === "2026-11-30_0700"), "la clase de las 7 ya pasó");
  assert.ok(clases.some((c) => c.id === "2026-11-30_1800"));
  assert.ok(clases.every((c) => c.id < "2026-12-07"));
});

test("filtra por hoy, mañana y día de la semana, con o sin acentos", () => {
  const gym = new Gym({ ahora: LUNES });
  assert.deepEqual(gym.verClases({ dia: "hoy" }).clases.map((c) => c.hora), ["18:00", "19:30"]);
  assert.deepEqual(gym.verClases({ dia: "Mañana" }).clases.map((c) => c.dia), ["martes 1 dic", "martes 1 dic"]);
  assert.deepEqual(gym.verClases({ dia: "sabado" }).clases, gym.verClases({ dia: "sábado" }).clases);
  assert.equal(gym.verClases({ dia: "semana" }).clases.length, gym.verClases().clases.length);
  assert.equal(gym.verClases({ dia: "pasado" }).ok, false);
});

test("apartar descuenta un lugar, se guarda y no se repite", () => {
  const almacen = memoria();
  const gym = new Gym({ almacen, ahora: LUNES });
  const antes = gym.revisarApartado({ idClase: "2026-11-30_1800" }).clase.lugares_libres;
  const recibo = gym.apartar({ idClase: "2026-11-30_1800" });
  assert.equal(recibo.ok, true);
  assert.equal(antes, 2);
  assert.equal(gym.verClases({ dia: "hoy" }).clases[0].lugares_libres, 1);
  assert.equal(gym.apartar({ idClase: "2026-11-30_1800" }).ok, false);
  assert.equal(new Gym({ almacen, ahora: LUNES }).verClases({ dia: "hoy" }).clases[0].apartada, true);
});

test("rechaza clase llena, pasada o inexistente sin cambiar nada", () => {
  const gym = new Gym({ ahora: LUNES });
  for (const idClase of ["2026-12-01_0700", "2026-11-30_0700", "nada", undefined]) {
    assert.equal(gym.apartar({ idClase }).ok, false, String(idClase));
  }
  assert.deepEqual(gym.apartados, []);
});

test("el asistente lee las clases con la misma función que la página", async () => {
  const actions = await registro(registerActions);
  const llm = new ScriptedModel([{ tool: "website_ver_clases", arguments: { dia: "hoy" } }, { text: "listo" }]);
  await runAgent(contexto(actions, llm), "gym", "¿Qué hay hoy?", null, []);
  const [recibo] = llm.toolResults(1);
  assert.equal(recibo.status, "succeeded");
  assert.deepEqual(recibo.result, App.page.verClases({ dia: "hoy" }));
});

test("apartar pide confirmación: sin diálogo no existe, y negar no cambia nada", async () => {
  const actions = await registro(registerActions);
  const sinDialogo = await buildToolTable(contexto(actions, null), network.getAgentSpec("gym"), [], null);
  assert.ok(!sinDialogo.toolByName.has("website_apartar_clase"));

  const llamada = { tool: "website_apartar_clase", arguments: { idClase: "2026-11-30_1930" } };
  const negado = new ScriptedModel([llamada, { text: "no" }]);
  await runAgent(contexto(actions, negado, { confirmWebsiteActions: async () => false }), "gym", "aparta", null, []);
  assert.equal(negado.toolResults(1)[0].status, "cancelled");
  assert.deepEqual(App.page.apartados, []);

  const aceptado = new ScriptedModel([llamada, { text: "si" }]);
  await runAgent(contexto(actions, aceptado, { confirmWebsiteActions: async () => true }), "gym", "aparta", null, []);
  assert.equal(aceptado.toolResults(1)[0].result.ok, true);
  assert.deepEqual(App.page.apartados, ["2026-11-30_1930"]);
});

test("a otros sitios solo se les comparte la lectura de clases", async () => {
  const actions = await registro(accionesCompartidas);
  const compartidas = actions.catalog(scope);
  assert.deepEqual(compartidas.map((a) => [a.name, a.effect, a.availability]), [["ver_clases", "read", "bridge"]]);
  assert.deepEqual([...actions.entries.values()][0].callerOrigins, ["http://localhost:8101"]);
  const ajeno = contexto(actions, null, { isTop: false, confirmWebsiteActions: async () => true });
  const tabla = await buildToolTable(ajeno, network.getAgentSpec("gym"), [], null);
  assert.deepEqual([...tabla.toolByName.keys()], ["website_ver_clases"]);
});
