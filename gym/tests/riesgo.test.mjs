// Lista de riesgo con agentes: reglas deterministas, filtro del Redactor, Decisor con preferencias del socio,
// bitácora entre agentes, aprobación humana y panel del dueño. Sin modelo real: runtime con modelo de guion.
import assert from "node:assert/strict";
import { readFile } from "node:fs/promises";
import test from "node:test";
import { ActionRegistry } from "../runtime/actions.js";
import { AgentNetwork, validateNetwork } from "../runtime/kernel.js";
import { runAgent } from "../runtime/runner.js";
import { TraceBus } from "../runtime/trace.js";
import { App } from "../app.js";
import { Autonomia } from "../autonomia.js";
import { ListaRiesgo } from "../lista-riesgo.js";
import { accionAvisosParaSocio } from "../bridge/bridge-actions.js";
import { calcularRiesgo, decidirContacto, filtrarMensaje, nivelDe, plantilla, redactarMensaje, sociosDeEjemplo, soloPermitidas, validarListaVigia, vigia } from "../riesgo.js";
import { Dialogo, registerActions } from "../site-actions.js";
import { ScriptedModel } from "./scripted_model.mjs";

const BASE = "http://127.0.0.1:8102";
const leer = async (nombre) => JSON.parse(await readFile(new URL(`../${nombre}`, import.meta.url), "utf8"));
const manifest = await leer("agent-manifest.json");
const network = new AgentNetwork(await leer("gym_demo.network.json"), "gym_demo");
const scope = { base: BASE, network: "gym_demo" };
const LUNES = () => new Date(2026, 10, 30, 12, 0);
const NOCHE = () => new Date(2026, 10, 30, 23, 30);

const memoria = () => {
  const datos = new Map();
  return { getItem: (k) => datos.get(k) ?? null, setItem: (k, v) => datos.set(k, v) };
};
const PREFS_OK = { avisos_activos: true, canal_preferido: "aviso", horario_silencio: false };
const socioDe = (extra) => ({ id: "S-90", nombre: "Prueba Uno", antiguedad_dias: 300, visitas: [], pago: {}, app_vinculada: false, pausa: false, ...extra });
// visitas: semanas de la más reciente a la más antigua.
const visitasDe = (semanas) => semanas.flatMap((n, w) => Array.from({ length: n }, (_, i) => w * 7 + 1 + Math.floor((i * 7) / n)));

function nuevaLista(opciones = {}) {
  let llamadas = 0;
  const lista = new ListaRiesgo({
    almacen: memoria(), ahora: LUNES,
    consultarSocio: async () => { llamadas += 1; return { ok: true, prefs: PREFS_OK }; },
    ...opciones,
  });
  return { lista, consultas: () => llamadas };
}

// ---- Riesgo determinista ------------------------------------------------------------------------------------
test("los datos de ejemplo son 12, siempre iguales, y cubren alto, medio, bajo y sin riesgo", () => {
  const socios = sociosDeEjemplo();
  assert.equal(socios.length, 12);
  assert.deepEqual(vigia(socios, LUNES()), vigia(sociosDeEjemplo(), LUNES()), "misma semilla, misma lista");
  const niveles = new Set(socios.map((s) => calcularRiesgo(s).nivel));
  assert.deepEqual([...niveles].sort(), ["alto", "bajo", "medio", "ninguno"]);
  const lista = vigia(socios, LUNES());
  assert.equal(lista.items.length + lista.sin_riesgo, 12);
  assert.ok(lista.items.every((i, n, todos) => n === 0 || todos[n - 1].riesgo >= i.riesgo), "ordenada de más a menos riesgo");
});

test("los niveles cortan en 80, 45 y 20", () => {
  assert.deepEqual([100, 80, 79, 45, 44, 20, 19, 0].map(nivelDe), ["alto", "alto", "medio", "medio", "bajo", "bajo", "ninguno", "ninguno"]);
});

test("compara contra SU propio patrón: quien siempre vino poco no sale, quien venía mucho y dejó de venir sí", () => {
  const siempreUnaVez = calcularRiesgo(socioDe({ visitas: visitasDe([1, 1, 1, 1, 1, 1, 1, 1]) }));
  assert.equal(siempreUnaVez.riesgo, 0, "su patrón es poco: no hay caída");
  const dejoDeVenir = calcularRiesgo(socioDe({ visitas: visitasDe([0, 0, 4, 4, 4, 4, 4, 4]) }));
  assert.ok(dejoDeVenir.riesgo >= 70, `riesgo ${dejoDeVenir.riesgo}`);
  const igual = calcularRiesgo(socioDe({ visitas: visitasDe([4, 4, 4, 4, 4, 4, 4, 4]) }));
  assert.equal(igual.riesgo, 0);
  const mejora = calcularRiesgo(socioDe({ visitas: visitasDe([5, 5, 2, 2, 2, 2, 2, 2]) }));
  assert.equal(mejora.riesgo, 0, "venir más que antes no es riesgo");
});

test("socio nuevo no sale alto aunque no venga y tenga todas las señales de pago", () => {
  const nuevo = calcularRiesgo(socioDe({ antiguedad_dias: 20, visitas: [], pago: { cobro_fallido: true, tarde_dias: 9, vence_en_dias: 0 } }));
  assert.ok(nuevo.riesgo <= 40, `riesgo ${nuevo.riesgo}`);
  assert.notEqual(nuevo.nivel, "alto");
  assert.ok(nuevo.codigos.includes("nuevo"));
  const noMedio = calcularRiesgo(socioDe({ antiguedad_dias: 41, visitas: [], pago: { cobro_fallido: true, tarde_dias: 9, vence_en_dias: 0 } }));
  assert.ok(noMedio.riesgo <= 40);
});

test("membresía en pausa: riesgo 0 y no entra a la lista", () => {
  const pausado = socioDe({ id: "S-91", pausa: true, visitas: [], pago: { cobro_fallido: true } });
  assert.equal(calcularRiesgo(pausado).riesgo, 0);
  assert.equal(calcularRiesgo(pausado).nivel, "ninguno");
  assert.deepEqual(vigia([pausado], LUNES()).items, []);
});

test("señales de pago suman, y la cancelación silenciosa es pagar bien y casi no venir", () => {
  const base = visitasDe([0, 0, 4, 4, 4, 4, 4, 4]);
  const silenciosa = calcularRiesgo(socioDe({ visitas: base }));
  assert.equal(silenciosa.cancelacion_silenciosa, true);
  const fallido = calcularRiesgo(socioDe({ visitas: base, pago: { cobro_fallido: true } }));
  assert.equal(fallido.cancelacion_silenciosa, false, "con cobro fallido ya no es silenciosa");
  const solo = (pago) => calcularRiesgo(socioDe({ visitas: visitasDe([4, 4, 4, 4, 4, 4, 4, 4]), pago })).riesgo;
  assert.equal(solo({ vence_en_dias: 3 }), 10);
  assert.equal(solo({ tarde_dias: 5 }), 10);
  assert.equal(solo({ cobro_fallido: true }), 20);
  assert.equal(solo({ vence_en_dias: 30, tarde_dias: 2 }), 0, "vence lejos y pagó casi a tiempo: nada");
});

test("tope de 15: con empates se queda quien lleva más días sin venir y luego el id menor, siempre igual", () => {
  const iguales = Array.from({ length: 20 }, (_, i) => socioDe({ id: `S-${String(i + 1).padStart(2, "0")}`, visitas: visitasDe([0, 0, 4, 4, 4, 4, 4, 4]) }));
  const lista = vigia([...iguales].reverse(), LUNES());
  assert.equal(lista.items.length, 15);
  assert.equal(lista.omitidos_por_tope, 5);
  assert.deepEqual(lista.items.map((i) => i.id), iguales.slice(0, 15).map((s) => s.id));
  assert.deepEqual(vigia(iguales, LUNES()).items.map((i) => i.id), lista.items.map((i) => i.id), "no depende del orden de entrada");
  // Con el mismo riesgo, quien lleva más días sin venir entra primero aunque su id sea mayor.
  const empate = [socioDe({ id: "S-01", visitas: visitasDe([0, 0, 4, 4, 4, 4, 4, 4]) }), socioDe({ id: "S-02", visitas: visitasDe([0, 0, 4, 4, 4, 4, 4, 4]).filter((d) => d > 20 || d % 2 === 0) })];
  const [a, b] = empate.map(calcularRiesgo);
  assert.equal(a.riesgo, b.riesgo);
  assert.deepEqual(vigia(empate, LUNES()).items.map((i) => i.id), a.dias_sin_venir >= b.dias_sin_venir ? ["S-01", "S-02"] : ["S-02", "S-01"]);
});

// ---- Mensaje entre agentes y datos que viajan ---------------------------------------------------------------------
test("el mensaje del Vigía se valida: campos de más (peso, comida) se rechazan", () => {
  const ok = vigia(sociosDeEjemplo(), LUNES());
  assert.equal(validarListaVigia(JSON.stringify(ok)).ok, true);
  const conPeso = JSON.parse(JSON.stringify(ok));
  conPeso.items[0].peso = 68.5;
  const r = validarListaVigia(conPeso);
  assert.equal(r.ok, false);
  assert.match(r.reason, /peso/);
  assert.equal(validarListaVigia("{no es json").ok, false);
  assert.equal(validarListaVigia({ version: 2, items: [] }).ok, false);
  assert.equal(validarListaVigia({ version: 1, items: Array.from({ length: 16 }, () => ok.items[0]) }).ok, false, "más de 15");
});

test("soloPermitidas deja exactamente tres campos y tira lo demás", () => {
  const sucio = { ...PREFS_OK, peso: 68.5, grasa: 22.4, comida: "avena", medidas: { cintura: 82 }, rutina: ["sentadilla"] };
  const limpio = soloPermitidas(sucio);
  assert.deepEqual(Object.keys(limpio).sort(), ["avisos_activos", "canal_preferido", "horario_silencio"]);
  assert.ok(!/68|avena|cintura|sentadilla/.test(JSON.stringify(limpio)));
  assert.equal(soloPermitidas({ ...PREFS_OK, canal_preferido: "correo" }), null);
  assert.equal(soloPermitidas({ avisos_activos: "si", canal_preferido: "aviso", horario_silencio: false }), null);
  assert.equal(soloPermitidas(null), null);
});

// ---- Decisor -----------------------------------------------------------------------------------------------------
const item = (extra) => ({ id: "S-90", nombre: "Prueba Uno", riesgo: 85, nivel: "alto", razones: ["x"], dias_sin_venir: 15, cancelacion_silenciosa: false, app_vinculada: true, ...extra });

test("Decisor: respeta avisos apagados, silencio, 1 contacto por semana y la falta de preferencias", () => {
  const apagado = decidirContacto(item(), { prefs: { ...PREFS_OK, avisos_activos: false } });
  assert.equal(apagado.decision, "esperar");
  assert.match(apagado.razon, /Apagó sus avisos.*se respeta/);
  const silencio = decidirContacto(item(), { prefs: { ...PREFS_OK, horario_silencio: true } });
  assert.equal(silencio.decision, "esperar");
  assert.match(silencio.razon, /horario de silencio/);
  const reciente = decidirContacto(item(), { prefs: PREFS_OK, diasDesdeContacto: 3 });
  assert.equal(reciente.decision, "esperar");
  assert.match(reciente.razon, /1 contacto por semana/);
  assert.equal(decidirContacto(item(), { prefs: PREFS_OK, diasDesdeContacto: 7 }).decision, "escribir", "a los 7 días ya se puede");
  assert.equal(decidirContacto(item(), { prefs: null }).decision, "esperar", "sin consulta no se contacta a ciegas");
});

test("Decisor: canal preferido, riesgo bajo, horario de llamadas y quien no usa la app", () => {
  assert.equal(decidirContacto(item(), { prefs: PREFS_OK }).decision, "escribir");
  assert.equal(decidirContacto(item(), { prefs: { ...PREFS_OK, canal_preferido: "llamada" } }).decision, "llamar");
  assert.equal(decidirContacto(item(), { prefs: { ...PREFS_OK, canal_preferido: "llamada" }, hora: 23 }).decision, "esperar", "no se llama de noche");
  assert.equal(decidirContacto(item({ nivel: "bajo", riesgo: 30 }), { prefs: PREFS_OK }).decision, "esperar");
  assert.equal(decidirContacto(item({ app_vinculada: false }), {}).decision, "llamar", "sin app solo se puede llamar");
  assert.equal(decidirContacto(item({ app_vinculada: false, nivel: "medio", riesgo: 50 }), {}).decision, "llamar");
});

// ---- Redactor ---------------------------------------------------------------------------------------------------
test("filtro del Redactor: largo, enlaces, cifras ajenas, salud, presión y tono", () => {
  const hechos = { dias_sin_venir: 15 };
  assert.equal(filtrarMensaje("Hola Ana, hace 15 días que no te vemos. Tu lugar sigue aquí cuando quieras.", hechos).ok, true);
  const cases = [
    ["a".repeat(281), "largo"], ["", "vacio"],
    ["Mira https://gym.example/volver", "enlace"], ["Escríbenos a hola@gym.example", "enlace"], ["Entra a www.gym.mx", "enlace"],
    ["Hace 16 días que no vienes", "cifra"], ["Tu clase es a las 7", "cifra"],
    ["Si tienes dolor, descansa", "medico"], ["Te recomendamos una dieta nueva", "medico"], ["Consulta a tu médico", "medico"],
    ["Hoy tienes 20% de descuento", "presion"], ["Es tu última oportunidad", "presion"], ["Solo hoy tu lugar", "presion"],
    ["Te extrañamos!!", "tono"],
  ];
  for (const [texto, motivo] of cases) assert.equal(filtrarMensaje(texto, hechos).motivo, motivo, texto.slice(0, 30));
});

test("Redactor: si el borrador no pasa el filtro se usa la plantilla, y la plantilla siempre pasa", () => {
  const it = item({ nombre: "Mariana Luna", dias_sin_venir: 12 });
  const bueno = redactarMensaje(it, "Hola Mariana, hace 12 días que no te vemos y queremos saludarte. Tu lugar sigue aquí.");
  assert.equal(bueno.origen, "agente");
  const malo = redactarMensaje(it, "Mariana, solo hoy 50% de descuento en https://x.com");
  assert.equal(malo.origen, "plantilla");
  assert.equal(malo.texto, plantilla(it));
  assert.equal(redactarMensaje(it, undefined).origen, "plantilla");
  for (const n of [null, 0, 12, 400]) assert.equal(filtrarMensaje(plantilla({ nombre: "Ana Pérez", dias_sin_venir: n }), { dias_sin_venir: n }).ok, true, `plantilla con ${n}`);
  for (const t of [plantilla(it)]) assert.ok(!/descuento|oferta|urgente|\$/i.test(t));
});

// ---- Flujo completo y bitácora ----------------------------------------------------------------------------------------
test("generar: Vigía → Decisor ↔ sitio del socio → Redactor, con bitácora de cada traspaso", async () => {
  const { lista, consultas } = nuevaLista();
  const r = await lista.generar();
  assert.equal(r.ok, true);
  assert.equal(consultas(), 1, "una consulta al sitio del socio por lista");
  const pares = lista.bitacora.map((e) => `${e.de} → ${e.a}`);
  assert.deepEqual(pares.slice(0, 4), ["Vigía → Decisor", "Decisor → Sitio del socio", "Sitio del socio → Decisor", "Decisor → Redactor"]);
  assert.ok(pares.slice(4).every((p) => p === "Redactor → Recepción (persona)"));
  const traspaso = lista.bitacora.find((e) => e.de === "Sitio del socio");
  assert.deepEqual(traspaso.campos, ["avisos_activos", "canal_preferido", "horario_silencio"]);
  assert.ok(lista.bitacora.every((e) => e.porque && Array.isArray(e.campos) && e.n > 0));
  const s12 = lista.items.find((i) => i.id === "S-12");
  assert.equal(s12.decision, "esperar", "S-12 se contactó hace 3 días");
  const s01 = lista.items.find((i) => i.id === "S-01");
  assert.equal(s01.decision, "escribir");
  assert.ok(s01.mensaje.length > 20);
  assert.equal(lista.items.find((i) => i.id === "S-02").decision, "llamar");
  // Sin ningún dato de salud en lo que se guarda.
  assert.ok(!/peso|grasa|comida|cintura/i.test(JSON.stringify(lista.estado)));
});

test("Decisor respeta que el socio apagó sus avisos y lo dice", async () => {
  const { lista } = nuevaLista({ consultarSocio: async () => ({ ok: true, prefs: { ...PREFS_OK, avisos_activos: false } }) });
  await lista.generar();
  const s01 = lista.items.find((i) => i.id === "S-01");
  assert.equal(s01.decision, "esperar");
  assert.match(s01.razon_decision, /Apagó sus avisos/);
  assert.equal(s01.mensaje, "", "no se redacta nada para quien apagó los avisos");
  assert.match(lista.bitacora.find((e) => e.de === "Sitio del socio").porque, /avisos apagados/);
});

test("sin permiso del usuario no se consulta al sitio del socio y no se contacta a ciegas", async () => {
  const { lista, consultas } = nuevaLista();
  const r = await lista.generar({ permiso: async () => false });
  assert.equal(consultas(), 0);
  assert.match(r.sin_preferencias, /No diste permiso/);
  assert.equal(lista.items.find((i) => i.id === "S-01").decision, "esperar");
  const sinPuente = nuevaLista({ consultarSocio: async () => ({ ok: false, reason: "El sitio del socio no respondió." }) });
  await sinPuente.lista.generar();
  assert.equal(sinPuente.lista.items.find((i) => i.id === "S-01").decision, "esperar");
});

test("una respuesta del socio con campos de más se limpia antes de usarla", async () => {
  const { lista } = nuevaLista({ consultarSocio: async () => ({ ok: true, prefs: { ...PREFS_OK, peso: 68.5, comida: "avena" } }) });
  await lista.generar();
  assert.ok(!/68|avena|peso/.test(JSON.stringify(lista.estado)));
  const sucia = nuevaLista({ consultarSocio: async () => ({ ok: true, prefs: { avisos_activos: true, canal_preferido: "otro", horario_silencio: false } }) });
  await sucia.lista.generar();
  assert.equal(sucia.lista.items.find((i) => i.id === "S-01").decision, "esperar", "respuesta inválida = sin preferencias");
});

test("recepción: aprobar deja el aviso en la bandeja de salida, descartar se puede deshacer y el límite semanal corre", async () => {
  const { lista } = nuevaLista();
  await lista.generar();
  assert.equal(lista.aprobar("S-12").ok, false, "esperar no se envía");
  assert.equal(lista.descartar("S-01").ok, true);
  assert.equal(lista.aprobar("S-01").ok, false, "descartado no se envía");
  assert.equal(lista.deshacer("S-01").ok, true);
  assert.equal(lista.deshacer("S-01").ok, false);
  assert.equal(lista.avisosParaSocio().avisos.length, 0, "nada sale sin aprobar");
  const antes = lista.items.find((i) => i.id === "S-01").mensaje;
  const r = lista.aprobar("S-01");
  assert.equal(r.estado, "enviado");
  assert.deepEqual(lista.avisosParaSocio().avisos.map((a) => a.texto), [antes]);
  assert.deepEqual(Object.keys(lista.avisosParaSocio().avisos[0]).sort(), ["id", "texto"], "al socio solo viaja id y texto");
  assert.equal(lista.aprobar("S-01").ok, false, "no se envía dos veces");
  assert.equal(lista.aprobar("S-02").estado, "aprobado", "llamar solo se aprueba para una persona");
  assert.equal(lista.avisosParaSocio().avisos.length, 1, "la llamada no genera aviso");
  // Segunda lista la misma semana: ya no se les contacta.
  await lista.generar();
  assert.equal(lista.items.find((i) => i.id === "S-01").decision, "esperar");
  assert.match(lista.items.find((i) => i.id === "S-01").razon_decision, /1 contacto por semana/);
  assert.equal(lista.items.find((i) => i.id === "S-02").decision, "esperar");
});

test("editar el mensaje a mano pasa por el mismo filtro", async () => {
  const { lista } = nuevaLista();
  await lista.generar();
  assert.equal(lista.editarMensaje("S-01", "Hola, tu lugar sigue aquí cuando quieras volver.").ok, true);
  assert.equal(lista.items.find((i) => i.id === "S-01").mensaje_origen, "persona");
  const mal = lista.editarMensaje("S-01", "Solo hoy 30% de descuento");
  assert.equal(mal.ok, false);
  assert.match(mal.reason, /no pasa el filtro/);
  assert.match(lista.items.find((i) => i.id === "S-01").mensaje, /tu lugar sigue aquí/);
});

test("fuera de horario el gimnasio no llama: las llamadas esperan", async () => {
  const { lista } = nuevaLista({ ahora: NOCHE });
  await lista.generar();
  assert.equal(lista.items.find((i) => i.id === "S-02").decision, "esperar");
  assert.match(lista.items.find((i) => i.id === "S-02").razon_decision, /horario de llamadas/);
});

test("la bandeja de salida se guarda y la lee otra instancia (lo que hace el puente)", async () => {
  const almacen = memoria();
  const lista = new ListaRiesgo({ almacen, ahora: LUNES, consultarSocio: async () => ({ ok: true, prefs: PREFS_OK }) });
  await lista.generar();
  lista.aprobar("S-01");
  const otra = new ListaRiesgo({ almacen, ahora: LUNES });
  assert.equal(otra.avisosParaSocio().avisos.length, 1);
  const espejo = new ListaRiesgo({ almacen: memoria(), ahora: LUNES });
  assert.equal(espejo.reemplazarSalida([...lista.outbox, { id: "x", socio_id: "no-id", texto: "raro" }, { id: "y", socio_id: "S-01", texto: "z".repeat(500) }]).total, 1, "descarta lo mal formado");
});

test("acción compartida avisos_para_socio: solo lectura, solo para la app del socio, solo id y texto", async () => {
  const { lista } = nuevaLista();
  await lista.generar();
  lista.aprobar("S-01");
  const accion = accionAvisosParaSocio(() => lista);
  assert.equal(accion.effect, "read");
  assert.deepEqual(accion.callerOrigins, ["http://localhost:8101"]);
  const r = accion.execute({}, {});
  assert.deepEqual(Object.keys(r.avisos[0]).sort(), ["id", "texto"]);
});

// ---- Agentes con el runtime real y modelo de guion ----------------------------------------------------------------
const AGENTE = { requestId: "3f2a9c1e-0000-4000-8000-000000000000:0" };

function dialogo(respuesta) {
  const veces = [];
  Dialogo.preguntar = async (opciones) => {
    veces.push(opciones.titulo);
    return respuesta;
  };
  return veces;
}

async function correrAgente(agente, pasos) {
  const actions = new ActionRegistry();
  registerActions({ register: actions.register.bind(actions, scope) });
  const llm = new ScriptedModel([...pasos, { text: "listo" }]);
  await runAgent({
    network, manifest, actions, llm, baseOrigin: BASE, displayOrigin: new URL(BASE).host, trace: new TraceBus(),
    isTop: true, frontMan: agente, history: [], confirmWebsiteActions: async () => true,
  }, agente, "pedido", null, []);
  return llm;
}

test("la red tiene Vigía, Decisor y Redactor colgados de Retención, y es válida", () => {
  assert.deepEqual(validateNetwork(network).errors, []);
  assert.deepEqual(network.getAgentSpec("retencion").tools, ["vigia", "decisor", "redactor"]);
  for (const nombre of ["vigia", "decisor", "redactor"]) assert.ok(network.getAgentSpec(nombre), nombre);
  const tools = ["website_calcular_riesgo", "website_decidir_contacto", "website_redactar_aviso"];
  for (const t of tools) assert.ok(manifest.actions.agentTools.includes(t.replace("website_", "")), t);
});

test("agentes en cadena: Vigía → JSON → Decisor → Redactor con un borrador malo cae a la plantilla", async () => {
  const { lista } = nuevaLista();
  App.lista = lista;
  App.autonomia = new Autonomia();
  App.autonomia.cambiar("enviar_aviso_riesgo", "verde");
  const veces = dialogo(true);
  const v = await correrAgente("vigia", [{ tool: "website_calcular_riesgo", arguments: {} }]);
  const listaVigia = v.toolResults(1)[0].result;
  assert.equal(listaVigia.version, 1);
  assert.equal(listaVigia.items.length, 9);
  const d = await correrAgente("decisor", [{ tool: "website_decidir_contacto", arguments: { lista_json: JSON.stringify(listaVigia) } }]);
  const decisiones = d.toolResults(1)[0].result.decisiones;
  assert.equal(decisiones.find((x) => x.id === "S-01").decision, "escribir");
  assert.deepEqual(veces, ["¿Dejar que el Decisor consulte al sitio del socio?"], "pidió permiso explícito para consultar");
  const r = await correrAgente("redactor", [{ tool: "website_redactar_aviso", arguments: { id: "S-01", borrador: "Solo hoy 40% de descuento, entra a https://x.mx" } }]);
  const res = r.toolResults(1)[0].result;
  assert.equal(res.origen, "plantilla");
  assert.equal(res.motivo_plantilla, "enlace");
  const r2 = await correrAgente("redactor", [{ tool: "website_redactar_aviso", arguments: { id: "S-01", borrador: "Hola, hace 15 días que no te vemos y queremos saludarte. Tu lugar sigue aquí." } }]);
  assert.equal(r2.toolResults(1)[0].result.origen, "agente");
  assert.equal(lista.outbox.length, 0, "ningún agente envía nada: solo una persona");
  assert.ok(lista.bitacora.some((e) => e.de === "Redactor"));
});

test("el Decisor sin lista_json usa la última del Vigía y rechaza un JSON con campos de salud", async () => {
  const { lista } = nuevaLista();
  App.lista = lista;
  App.autonomia = new Autonomia();
  dialogo(true);
  lista.ejecutarVigia();
  const solo = await correrAgente("decisor", [{ tool: "website_decidir_contacto", arguments: {} }]);
  assert.equal(solo.toolResults(1)[0].result.ok, true);
  const sucia = JSON.parse(JSON.stringify(vigia(sociosDeEjemplo(), LUNES())));
  sucia.items[0].peso = 70;
  const mal = await correrAgente("decisor", [{ tool: "website_decidir_contacto", arguments: { lista_json: JSON.stringify(sucia) } }]);
  assert.equal(mal.toolResults(1)[0].result.ok, false);
  assert.match(mal.toolResults(1)[0].result.reason, /peso/);
});

test("autonomía «Enviar aviso de riesgo»: amarillo por defecto, rojo bloquea a los tres agentes, verde nunca envía", async () => {
  assert.equal(new Autonomia({ almacen: memoria() }).nivel("enviar_aviso_riesgo"), "amarillo");
  const roja = new Autonomia();
  roja.cambiar("enviar_aviso_riesgo", "verde");
  assert.deepEqual(roja.decidir("enviar_aviso_riesgo"), { permitido: true, confirmar: true, nivel: "verde" }, "enviar es irreversible: la persona confirma aunque sea verde");

  const { lista, consultas } = nuevaLista();
  App.lista = lista;
  App.autonomia = new Autonomia();
  App.autonomia.cambiar("enviar_aviso_riesgo", "rojo");
  const veces = dialogo(true);
  for (const [agente, paso] of [
    ["vigia", { tool: "website_calcular_riesgo", arguments: {} }],
    ["decisor", { tool: "website_decidir_contacto", arguments: {} }],
    ["redactor", { tool: "website_redactar_aviso", arguments: { id: "S-01" } }],
  ]) {
    const m = await correrAgente(agente, [paso]);
    const resultado = m.toolResults(1)[0].result;
    assert.equal(resultado.ok, false, agente);
    assert.match(resultado.reason, /solo una persona/, agente);
  }
  assert.deepEqual(veces, [], "en rojo ni siquiera pregunta");
  assert.equal(lista.items.length, 0, "en rojo no se preparó nada");
  assert.equal(consultas(), 0, "ni se consultó al sitio del socio");
});

test("autonomía amarillo: el Redactor pide confirmación; verde la deja pasar; en ambos nada se envía", async () => {
  const { lista } = nuevaLista();
  App.lista = lista;
  await lista.generar();
  App.autonomia = new Autonomia();
  const llamada = { tool: "website_redactar_aviso", arguments: { id: "S-01", borrador: "Hola, hace 15 días que no te vemos. Tu lugar sigue aquí." } };
  let veces = dialogo(false);
  const negado = await correrAgente("redactor", [llamada]);
  assert.equal(negado.toolResults(1)[0].result.ok, false);
  assert.equal(veces.length, 1, "amarillo (por defecto) pregunta");
  veces = dialogo(true);
  assert.equal((await correrAgente("redactor", [llamada])).toolResults(1)[0].result.ok, true);
  App.autonomia.cambiar("enviar_aviso_riesgo", "verde");
  veces = dialogo(true);
  assert.equal((await correrAgente("redactor", [llamada])).toolResults(1)[0].result.ok, true);
  assert.deepEqual(veces, [], "verde: lo hace solo");
  assert.equal(lista.outbox.length, 0);
  assert.ok(!registerNames().some((n) => /enviar|aprobar/.test(n)), "el asistente no tiene ninguna acción que envíe");
});

function registerNames() {
  const actions = new ActionRegistry();
  registerActions({ register: actions.register.bind(actions, scope) });
  return [...actions.entries.values()].map((e) => e.name);
}
