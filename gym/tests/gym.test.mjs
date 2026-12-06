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
import { accionApartarCompartida, accionCancelarCompartida, registerActions as accionesCompartidas } from "../bridge/bridge-actions.js";
import { Recepcion } from "../recepcion.js";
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

test("política de lo compartido: la lectura de clases a cualquier sitio, lo demás solo al socio", async () => {
  const actions = await registro(accionesCompartidas);
  const porNombre = Object.fromEntries([...actions.entries.values()].map((e) => [e.name, e]));
  assert.deepEqual(Object.keys(porNombre).sort(), ["apartar_clase", "avisar_recepcion", "avisos_para_socio", "cancelar_clase", "ver_clases"]);
  // Decisión del dueño: solo la lectura de clases es pública.
  assert.deepEqual(porNombre.ver_clases.callerOrigins, ["*"]);
  assert.equal(porNombre.ver_clases.effect, "read");
  for (const nombre of ["apartar_clase", "cancelar_clase", "avisar_recepcion"]) {
    assert.deepEqual(porNombre[nombre].callerOrigins, ["http://localhost:8101"], nombre);
    assert.notEqual(porNombre[nombre].effect, "read", nombre);
    assert.equal(porNombre[nombre].confirmsInWindow, true, nombre);
  }
  for (const e of Object.values(porNombre)) {
    if (e.name !== "ver_clases") assert.ok(!e.callerOrigins.includes("*"), `${e.name} no debe ser público`);
  }
});

test("la lectura pública devuelve solo lo que muestra la página: sin apartados, folios ni recepción", async () => {
  const almacen = memoria();
  const gym = new Gym({ almacen, ahora: LUNES });
  gym.apartar({ idClase: "2026-11-30_1930" });
  const publica = gym.verClasesPublicas();
  const permitidos = new Set(["id", "dia", "hora", "nombre", "minutos", "capacidad_total", "lugares_libres", "disponibilidad"]);
  for (const clase of publica.clases) {
    assert.deepEqual(Object.keys(clase).filter((k) => !permitidos.has(k)), [], JSON.stringify(clase));
  }
  const texto = JSON.stringify(publica);
  assert.ok(!/folio|GD-|REC-|apartada|socio|recepci/i.test(texto));
  // Los lugares libres sí reflejan el apartado, como en la página.
  assert.equal(publica.clases.find((c) => c.id === "2026-11-30_1930").lugares_libres, 8);
});

test("la escritura compartida rechaza antes de abrir formulario y nunca aparta una clase inventada", async () => {
  const gym = new Gym({ almacen: memoria(), ahora: LUNES });
  const definicion = accionApartarCompartida(() => gym);
  for (const inventada of [{ idClase: "2030-01-01_0000" }, { clase: "natación", dia: "mañana" }, {}]) {
    const r = await definicion.execute(inventada, { callerOrigin: "http://localhost:8101" });
    assert.equal(r.ok, false);
  }
  assert.deepEqual(gym.listaApartados(), []);
  const lleno = await definicion.execute({ idClase: "2026-12-01_0700" }, { callerOrigin: "http://localhost:8101" });
  assert.deepEqual(lleno, { ok: false, reason: "Esa clase ya no tiene lugares." });
  const recibo = gym.apartar({ idClase: "2026-11-30_1930" });
  assert.equal(recibo.lugares_libres, 8);
  assert.equal(recibo.idClase, "2026-11-30_1930");
});

test("el espejo solo acepta mensajes del propio gimnasio y ids con forma de clase", async () => {
  globalThis.location = { origin: BASE };
  try {
    const { recibirEspejo } = await import("../bridge/espejo.js");
    const gym = new Gym({ almacen: memoria(), ahora: LUNES });
    const mensaje = { protocolo: "gimnasio-demo-espejo", apartados: ["2026-11-30_1930", "<script>", 5] };
    assert.equal(recibirEspejo({ origin: "http://localhost:8101", data: mensaje }, gym), false);
    assert.deepEqual(gym.apartados, []);
    assert.equal(recibirEspejo({ origin: BASE, data: mensaje }, gym), true);
    assert.deepEqual(gym.apartados, ["2026-11-30_1930"]);
  } finally {
    delete globalThis.location;
  }
});

test("recepción: un caso pendiente a la vez, sin datos de salud, y lo cierra una persona", () => {
  const recepcion = new Recepcion({ almacen: memoria(), ahora: LUNES });
  assert.equal(recepcion.agregarCaso({ diasSinVenir: 0, motivo: "sin_respuesta" }).ok, false);
  assert.equal(recepcion.agregarCaso({ diasSinVenir: 5, motivo: "otro" }).ok, false);
  const caso = recepcion.agregarCaso({ diasSinVenir: 5, motivo: "sin_respuesta", peso: 80 });
  assert.equal(caso.referencia, "REC-1");
  assert.ok(!/peso|80/.test(JSON.stringify(recepcion.casos)));
  assert.equal(recepcion.agregarCaso({ diasSinVenir: 6, motivo: "sin_respuesta" }).ok, false);
  assert.equal(recepcion.marcarAtendido({ numero: 1 }).ok, true);
  assert.equal(recepcion.agregarCaso({ diasSinVenir: 6, motivo: "pidio_llamada" }).referencia, "REC-2");
  assert.deepEqual(recepcion.verBandeja().casos.map((c) => c.estado), ["atendido", "pendiente"]);
});

test("apartar por nombre y día: una sola coincidencia o no se aparta nada", () => {
  const gym = new Gym({ ahora: () => new Date(2026, 10, 29, 5, 0) }); // domingo
  assert.equal(gym.resolverClase({ clase: "yoga", dia: "mañana" }).clase.hora, "19:30");
  assert.equal(gym.resolverClase({ idClase: "Yoga mañana" }).clase.dia.startsWith("lunes"), true);
  assert.equal(gym.resolverClase({ clase: "Funcional", dia: "lunes", hora: "7:00" }).clase.hora, "07:00");
  assert.equal(gym.resolverClase({ clase: "yoga" }).ok, false, "hay dos yogas en la semana: pregunta cuál");
  assert.equal(gym.resolverClase({ clase: "yoga", dia: "mañana", hora: "10:00" }).ok, false, "una hora que no existe no aparta otra");
  assert.equal(gym.resolverClase({ clase: "natación", dia: "mañana" }).ok, false);
  assert.equal(gym.resolverClase({}).ok, false);
  const recibo = gym.apartar({ clase: "Fuerza", dia: "mañana" });
  assert.equal(recibo.ok, true);
  assert.equal(recibo.lugares_libres, 1);
});

test("cancelar: solo entre las apartadas, una sola coincidencia, libera el lugar y se guarda", () => {
  const almacen = memoria();
  const gym = new Gym({ almacen, ahora: () => new Date(2026, 10, 29, 5, 0) }); // domingo
  assert.equal(gym.cancelar({ clase: "yoga" }).reason, "No tienes ninguna clase apartada que aún no empiece. No se canceló nada.");
  gym.apartar({ clase: "yoga", dia: "mañana" }); // lunes 19:30
  gym.apartar({ clase: "yoga", dia: "viernes" });
  gym.apartar({ clase: "Fuerza", dia: "mañana" });
  const antes = gym.verClases({ dia: "mañana" }).clases.find((c) => c.nombre === "Yoga").lugares_libres;
  // Dos yogas apartados: no adivina.
  assert.match(gym.cancelar({ clase: "Yoga" }).reason, /varias.*No se canceló nada/);
  // Una clase que no apartó no se cancela, aunque exista.
  assert.equal(gym.cancelar({ clase: "Funcional", dia: "lunes" }).ok, false);
  assert.equal(gym.cancelar({ clase: "yoga", dia: "mañana", hora: "07:00" }).ok, false, "otra hora no cancela la de las 19:30");
  assert.equal(gym.apartados.length, 3, "nada cambió");
  const recibo = gym.cancelar({ clase: "yoga", dia: "mañana" });
  assert.equal(recibo.ok, true);
  assert.equal(recibo.cancelado, true);
  assert.equal(recibo.folio, "GD-11301930");
  assert.equal(recibo.lugares_libres, antes + 1);
  // Por folio también, y queda guardado para la página.
  assert.equal(gym.cancelar({ idClase: "gd-12040700" }).ok, true);
  assert.deepEqual(new Gym({ almacen, ahora: () => new Date(2026, 10, 29, 5, 0) }).listaApartados(), ["2026-11-30_1800"]);
  // La única que queda sí se puede cancelar sin decir cuál.
  assert.equal(gym.cancelar({}).clase.startsWith("Fuerza"), true);
});

test("el asistente del gym cancela con confirmación: negar no cambia nada", async () => {
  App.page.apartados = [];
  App.page.apartar({ idClase: "2026-11-30_1930" });
  const actions = await registro(registerActions);
  const llamada = { tool: "website_cancelar_clase", arguments: { clase: "Yoga", dia: "hoy" } };
  const negado = new ScriptedModel([llamada, { text: "no" }]);
  await runAgent(contexto(actions, negado, { confirmWebsiteActions: async () => false }), "gym", "cancela", null, []);
  assert.equal(negado.toolResults(1)[0].status, "cancelled");
  assert.deepEqual(App.page.apartados, ["2026-11-30_1930"]);
  const aceptado = new ScriptedModel([llamada, { text: "si" }]);
  await runAgent(contexto(actions, aceptado, { confirmWebsiteActions: async () => true }), "gym", "cancela", null, []);
  assert.equal(aceptado.toolResults(1)[0].result.ok, true);
  assert.deepEqual(App.page.apartados, []);
});

test("la cancelación compartida rechaza antes de abrir la ventana si no hay una sola apartada", async () => {
  const gym = new Gym({ almacen: memoria(), ahora: LUNES });
  const definicion = accionCancelarCompartida(() => gym);
  assert.equal((await definicion.execute({ clase: "Yoga", dia: "hoy" }, { callerOrigin: "http://localhost:8101" })).ok, false);
  gym.apartar({ idClase: "2026-11-30_1930" });
  assert.equal((await definicion.execute({ clase: "Pilates" }, { callerOrigin: "http://localhost:8101" })).ok, false);
  assert.deepEqual(gym.listaApartados(), ["2026-11-30_1930"]);
});
