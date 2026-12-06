// Pruebas de la app del socio con el runtime real y un modelo de guion. No llaman a ninguna IA.
import assert from "node:assert/strict";
import { readFile } from "node:fs/promises";
import test from "node:test";
import { ActionRegistry } from "../runtime/actions.js";
import { AgentNetwork, validateNetwork } from "../runtime/kernel.js";
import { runAgent } from "../runtime/runner.js";
import { TraceBus } from "../runtime/trace.js";
import { App } from "../app.js";
import { revisarSalida } from "../privacidad.js";
import { registerActions } from "../site-actions.js";
import { Socio } from "../socio.js";
import { ScriptedModel } from "./scripted_model.mjs";

const BASE = "http://localhost:8101";
const PARTNER = "http://127.0.0.1:8102/gym_demo";
const leer = async (nombre) => JSON.parse(await readFile(new URL(`../${nombre}`, import.meta.url), "utf8"));
const manifest = await leer("agent-manifest.json");
const config = await leer("socio_concierge.network.json");
const network = new AgentNetwork(config, "socio_concierge");
const scope = { base: BASE, network: "socio_concierge" };
const privados = new Socio().datosPrivados();

async function registro() {
  const actions = new ActionRegistry();
  await registerActions({ register: actions.register.bind(actions, scope) });
  return actions;
}

async function preguntar(decision) {
  const llm = new ScriptedModel([
    { tool: "gym_demo", arguments: { request: "¿Qué clases hay mañana?" } },
    { text: "fin" },
  ]);
  const visto = { tarjetas: [], redes: [], pedidos: [] };
  await runAgent({
    network, manifest, llm, actions: await registro(), baseOrigin: BASE, displayOrigin: "localhost:8101",
    trace: new TraceBus(), isTop: true, frontMan: "concierge", history: [], slyData: { peso: 68.5 },
    requestConsent: async (info) => { visto.tarjetas.push(info); return decision; },
    resolveRemote: async (url) => {
      visto.redes.push(url);
      return { invoke: async (peticion) => { visto.pedidos.push(peticion); return { text: "Hay Yoga." }; } };
    },
  }, "concierge", "¿Qué clases hay mañana?", null, []);
  return { visto, resultado: llm.calls[1].messages.at(-1).content };
}

test("la red es válida, nombra a su aliado y no permite otros", () => {
  assert.deepEqual(validateNetwork(network).errors, []);
  assert.deepEqual(network.getAgentSpec("concierge").tools, ["coach", PARTNER]);
  assert.deepEqual(network.getAgentSpec("coach").tools ?? [], []);
  assert.equal(config.link_labels[PARTNER], "Gimnasio Demo");
  assert.deepEqual(manifest.allowed_peers, ["http://127.0.0.1:8102"]);
  assert.equal(manifest.peer_policy.mode, "closed");
});

test("este sitio comparte UNA sola acción con otro sitio: preferencias_contacto, solo lectura y solo al gimnasio", async () => {
  const puente = await leer("bridge/agent-manifest.json");
  assert.equal(puente.actions.module, "./bridge-actions.js");
  const { registerActions } = await import("../bridge/bridge-actions.js");
  const compartidas = new ActionRegistry();
  registerActions({ register: compartidas.register.bind(compartidas, scope) });
  const todas = [...compartidas.entries.values()];
  assert.deepEqual(todas.map((e) => e.name), ["preferencias_contacto"]);
  assert.equal(todas[0].effect, "read");
  assert.deepEqual(todas[0].callerOrigins, ["http://127.0.0.1:8102"]);
});

test("ninguna acción del asistente entrega peso, grasa ni medidas", async () => {
  const actions = await registro();
  const ejemplo = {
    agregar_ejercicio: { nombre: "Remo", series: "3 × 10" },
    cambiar_ejercicio: { idEjercicio: "x", nombre: "Remo" },
    quitar_ejercicio: { idEjercicio: "x" },
    agregar_comida: { momento: "Colación", texto: "Manzana" },
    cambiar_comida: { momento: "Merienda", texto: "Pan" },
    quitar_comida: { id: 99 },
  };
  assert.ok(!manifest.actions.agentTools.some((n) => /medida|peso|grasa/.test(n)));
  for (const accion of actions.catalog(scope)) {
    const plan = actions.prepare({ kind: "action", action: accion.ref, arguments: ejemplo[accion.name] || {} });
    const [recibo] = await actions.execute(plan, async () => true, accion.name);
    const texto = JSON.stringify(recibo.result);
    assert.doesNotMatch(texto, /68\.5|22\.4|\b170\b|\b82\b|\b37\b|peso|grasa estimada|kcal/i, accion.name);
  }
});

test("negar el permiso: no se pide nada al gimnasio y el asistente lo sabe", async () => {
  const { visto, resultado } = await preguntar("decline");
  assert.equal(visto.tarjetas.length, 1);
  assert.equal(visto.tarjetas[0].peerLabel, "Gimnasio Demo");
  assert.deepEqual(visto.redes, []);
  assert.match(resultado, /^The user declined to contact 127\.0\.0\.1:8102/);
});

test("permitir: viaja solo el texto de la pregunta, sin datos del socio", async () => {
  const { visto, resultado } = await preguntar("allow");
  assert.deepEqual(visto.redes, [PARTNER]);
  assert.deepEqual(visto.pedidos[0].sly_data, {});
  assert.equal(visto.pedidos[0].user_message.text, "¿Qué clases hay mañana?");
  assert.match(resultado, /Hay Yoga/);
});

test("el filtro deja pasar preguntas normales sobre clases", () => {
  for (const texto of [
    "¿Qué clases hay mañana y cuántos lugares quedan?",
    "¿Cómo está de lleno el lunes 7 a las 18:00?",
    "¿Hay Yoga o Funcional el sábado 22 de noviembre?",
    "¿Cuándo hay clase de Pilates esta semana?",
  ]) assert.deepEqual(revisarSalida(texto, privados), { ok: true }, texto);
});

test("el filtro detiene peso, grasa y comida", () => {
  for (const texto of [
    "Peso 68 y quiero clases", "Mido 68.5, ¿qué clase me toca?", "Tengo 68,5: ¿qué hay?", "Mi grasa es alta",
    "Voy en 22.4, recomienda", "Estoy al 22 % hoy", "Soy de 70 kg", "Ceno yogur, ¿hay clase?",
    "Después de la avena con plátano, ¿qué hay?", "Según mi dieta, ¿qué clase?", "Antes del DESAYUNO hay clase?",
    "Classes that fit my weight", "¿Qué clase quema más calorías?",
  ]) assert.equal(revisarSalida(texto, privados).ok, false, texto);
});

test("el filtro usa los datos actuales, no los de ejemplo", () => {
  const socio = new Socio();
  socio.guardarMedidas({ peso: 91, grasa: 30.5 });
  socio.guardarComida({ id: 1, momento: "Desayuno", texto: "Chilaquiles verdes" });
  assert.equal(revisarSalida("Hoy 91, ¿qué hay?", socio.datosPrivados()).ok, false);
  assert.equal(revisarSalida("Comí chilaquiles", socio.datosPrivados()).ok, false);
});

test("la rutina cambia con el día y marcar un ejercicio solo vale para hoy", () => {
  let hoy = new Date(2026, 10, 30, 12);
  const socio = new Socio({ ahora: () => hoy });
  assert.equal(socio.verRutina().rutina, "Pierna");
  assert.equal(socio.marcarEjercicio({ idEjercicio: "prensa", hecho: true }).ejercicios[1].hecho, true);
  assert.equal(socio.marcarEjercicio({ idEjercicio: "remo", hecho: true }).ok, false);
  hoy = new Date(2026, 11, 7, 12);
  assert.equal(socio.verRutina().ejercicios[1].hecho, false);
});

test("la comida se edita, se agrega y se quita; lo inválido no cambia nada", () => {
  const socio = new Socio();
  assert.equal(socio.guardarComida({ id: 1, momento: "Desayuno", texto: "Huevo" }).comidas[0].texto, "Huevo");
  assert.equal(socio.guardarComida({ id: 1, momento: "", texto: "x" }).ok, false);
  assert.equal(socio.guardarComida({ id: 99, momento: "a", texto: "b" }).ok, false);
  assert.equal(socio.agregarComida({ momento: "Colación", texto: "Manzana" }).comidas.length, 4);
  assert.equal(socio.quitarComida({ id: 4 }).comidas.length, 3);
  assert.equal(socio.guardarMedidas({ peso: "abc", grasa: 20 }).ok, false);
  assert.equal(socio.verMedidas().peso, 68.5);
  assert.equal(socio.verMedidas().grasa, 22.4);
});

test("la página y el asistente comparten la misma instancia", async () => {
  App.page.guardarComida({ id: 2, momento: "Comida", texto: "Sopa" });
  const actions = await registro();
  const llm = new ScriptedModel([{ tool: "website_ver_dieta" }, { text: "fin" }]);
  await runAgent({
    network, manifest, llm, actions, baseOrigin: BASE, displayOrigin: "localhost:8101",
    trace: new TraceBus(), isTop: true, frontMan: "concierge", history: [],
  }, "concierge", "¿Qué como?", null, []);
  assert.equal(llm.toolResults(1)[0].result.comidas[1].texto, "Sopa");
});
