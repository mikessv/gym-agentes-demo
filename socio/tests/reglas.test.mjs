// Reglas nuevas de la app del socio: retención, avisos, rutina editable, cálculo y confirmaciones.
// Funciones puras y runtime real con modelo de guion. No llaman a ninguna IA.
import assert from "node:assert/strict";
import { readFile } from "node:fs/promises";
import test from "node:test";
import { ActionRegistry } from "../runtime/actions.js";
import { AgentNetwork } from "../runtime/kernel.js";
import { runAgent } from "../runtime/runner.js";
import { TraceBus } from "../runtime/trace.js";
import { App } from "../app.js";
import { calculoOrientativo } from "../calculo.js";
import * as R from "../retencion.js";
import { registerActions } from "../site-actions.js";
import { Socio } from "../socio.js";
import { ScriptedModel } from "./scripted_model.mjs";

// site.js arranca el runtime solo en el navegador; aquí se prueban sus funciones.
const { apartadoDeResultado, cancelacionDeResultado, detallesParaConfirmar } = await import("../site.js");

const BASE = "http://localhost:8101";
const leer = async (nombre) => JSON.parse(await readFile(new URL(`../${nombre}`, import.meta.url), "utf8"));
const manifest = await leer("agent-manifest.json");
const network = new AgentNetwork(await leer("socio_concierge.network.json"), "socio_concierge");
const scope = { base: BASE, network: "socio_concierge" };
const LUNES = () => new Date(2026, 10, 30, 12, 0);

function memoria() {
  const datos = new Map();
  return { getItem: (k) => datos.get(k) ?? null, setItem: (k, v) => datos.set(k, v), removeItem: (k) => datos.delete(k) };
}

const avanzar = (estado, veces) => {
  let e = estado;
  for (let i = 0; i < veces; i += 1) e = R.avanzarDia(e);
  return e;
};

test("escalera: día 2 aviso, día 3 segundo aviso, día 5 llamada; días 1 y 4 nada", () => {
  const tipos = [];
  let e = { ...R.ESTADO_BASE };
  for (let d = 1; d <= 6; d += 1) {
    e = R.avanzarDia(e);
    const { entregar } = R.evaluarAvisos(e);
    e = R.registrarEntrega(e, entregar);
    tipos.push(entregar.map((a) => a.tipo).join(",") || "-");
  }
  assert.deepEqual(tipos, ["-", "aviso1", "aviso2", "-", "llamada", "-"]);
});

test("máximo 1 aviso de regreso al día: evaluar dos veces no repite", () => {
  let e = avanzar({ ...R.ESTADO_BASE }, 2);
  const primero = R.evaluarAvisos(e);
  e = R.registrarEntrega(e, primero.entregar);
  assert.deepEqual(R.evaluarAvisos(e).entregar, []);
  // Si ya hubo uno hoy y aparece otro paso, se retiene por máximo.
  const forzado = { ...e, entregados: [`${e.dia}:regreso:aviso2`] };
  assert.deepEqual(R.evaluarAvisos(forzado).retenidos, [{ tipo: "aviso1", motivo: "maximo" }]);
});

test("horario de silencio retiene el aviso y llega al salir del silencio", () => {
  let e = R.cambiarHora(avanzar({ ...R.ESTADO_BASE }, 2), 23);
  assert.deepEqual(R.evaluarAvisos(e).retenidos, [{ tipo: "aviso1", motivo: "silencio" }]);
  assert.deepEqual(R.evaluarAvisos(e).entregar, []);
  assert.equal(R.enSilencio(3, R.PREFS_BASE), true);
  assert.equal(R.enSilencio(7, R.PREFS_BASE), false);
  assert.equal(R.enSilencio(13, { silencioDesde: 13, silencioHasta: 15 }), true);
  e = R.cambiarHora(e, 8);
  assert.deepEqual(R.evaluarAvisos(e).entregar.map((a) => a.tipo), ["aviso1"]);
});

test("el socio puede apagar los avisos: no llegan, no hay llamada y no pasa a recepción", () => {
  const prefs = { ...R.PREFS_BASE, avisosRegreso: false };
  const e = avanzar({ ...R.ESTADO_BASE }, 5);
  assert.deepEqual(R.evaluarAvisos(e, prefs), { entregar: [], retenidos: [{ tipo: "llamada", motivo: "apagado" }] });
  assert.equal(R.debeIrARecepcion({ ...e, llamada: "sin_respuesta" }, prefs), false);
});

test("recordatorios de comida y resumen solo si el socio los enciende, una vez al día", () => {
  const e = { ...R.ESTADO_BASE, hora: 15 };
  assert.deepEqual(R.evaluarAvisos(e).entregar, []);
  const prefs = { ...R.PREFS_BASE, recordarComida: true, resumenDia: true };
  const { entregar } = R.evaluarAvisos(e, prefs);
  assert.deepEqual(entregar.map((a) => a.tipo), ["comida", "resumen"]);
  assert.deepEqual(R.evaluarAvisos(R.registrarEntrega(e, entregar), prefs).entregar, []);
  assert.deepEqual(R.evaluarAvisos({ ...e, hora: 12 }, { ...prefs, resumenDia: false }).entregar, []);
});

test("llamada sin respuesta pasa a recepción una sola vez; contestar no", () => {
  let e = R.registrarEntrega(avanzar({ ...R.ESTADO_BASE }, 5), [{ tipo: "llamada", clave: "5:regreso:llamada" }]);
  assert.equal(e.llamada, "sonando");
  assert.equal(R.debeIrARecepcion(R.contestarLlamada(e, true)), false);
  const sin = R.contestarLlamada(e, false);
  assert.equal(R.debeIrARecepcion(sin), true);
  assert.equal(R.debeIrARecepcion(R.marcarRecepcion(sin, "REC-1")), false);
  // Si la deja sonar y avanza el día, cuenta como sin respuesta.
  assert.equal(R.avanzarDia(e).llamada, "sin_respuesta");
});

test("apartar o asistir reinicia la escalera", () => {
  const socio = new Socio({ almacen: memoria(), ahora: LUNES });
  socio.avanzarDia();
  socio.avanzarDia();
  socio.avanzarDia();
  assert.equal(R.diasSinVenir(socio.verRetencion().estado), 3);
  socio.registrarApartado({ folio: "GD-11301930", idClase: "2026-11-30_1930", clase: "Yoga, lunes 30 nov 19:30", lugares_libres: 8 });
  assert.equal(R.diasSinVenir(socio.verRetencion().estado), 0);
  assert.equal(socio.verMisClases()[0].folio, "GD-11301930");
  socio.avanzarDia();
  socio.registrarAsistencia();
  assert.equal(R.diasSinVenir(socio.verRetencion().estado), 0);
  // Un folio con otra forma no se guarda.
  assert.equal(socio.registrarApartado({ folio: "<b>", clase: "x" }).ok, false);
});

test("la propuesta del segundo aviso es la primera clase con lugar", () => {
  assert.equal(R.elegirPropuesta([{ id: "a", lugares_libres: 0 }, { id: "b", lugares_libres: 2 }]).id, "b");
  assert.equal(R.elegirPropuesta([{ id: "a", lugares_libres: 0 }]), null);
});

test("rutina: agregar, cambiar y quitar con las mismas funciones; lo inválido no cambia nada", () => {
  const socio = new Socio({ ahora: LUNES });
  const antes = socio.verRutina().ejercicios.length;
  const r = socio.agregarEjercicio({ nombre: "Sentadilla búlgara", series: "3 × 12" });
  assert.equal(r.ejercicios.length, antes + 1);
  const nuevo = r.ejercicios.at(-1);
  assert.equal(socio.cambiarEjercicio({ idEjercicio: nuevo.id, series: "4 × 10" }).ejercicios.at(-1).series, "4 × 10");
  assert.equal(socio.cambiarEjercicio({ idEjercicio: "nada", nombre: "x" }).ok, false);
  assert.equal(socio.agregarEjercicio({ nombre: "", series: "1" }).ok, false);
  assert.equal(socio.quitarEjercicio({ idEjercicio: nuevo.id }).ejercicios.length, antes);
});

test("quitar pedido por un asistente pide confirmación; si la persona dice no, no cambia nada", async () => {
  App.page.ahora = LUNES;
  const actions = new ActionRegistry();
  await registerActions({ register: actions.register.bind(actions, scope) });
  const llamada = { tool: "website_quitar_comida", arguments: { id: 1 } };
  const ctx = (llm, confirmar) => ({
    network, manifest, llm, actions, baseOrigin: BASE, displayOrigin: "localhost:8101",
    trace: new TraceBus(), isTop: true, frontMan: "concierge", history: [], confirmWebsiteActions: confirmar,
  });
  const antes = App.page.verDieta().comidas.length;
  const negado = new ScriptedModel([llamada, { text: "no" }]);
  await runAgent(ctx(negado, async () => false), "concierge", "quita el desayuno", null, []);
  assert.equal(negado.toolResults(1)[0].status, "cancelled");
  assert.equal(App.page.verDieta().comidas.length, antes);
  const aceptado = new ScriptedModel([llamada, { text: "si" }]);
  await runAgent(ctx(aceptado, async () => true), "concierge", "quita el desayuno", null, []);
  assert.equal(App.page.verDieta().comidas.length, antes - 1);
  // Lo que ve la persona antes de confirmar sale de los datos de la página.
  assert.deepEqual(detallesParaConfirmar("quitar_comida", { id: 999 }), { refusal: "Esa comida ya no existe." });
  assert.equal(detallesParaConfirmar("otra_cosa", {}), null);
});

test("cálculo orientativo: fórmulas públicas, pide lo que falta y al asistente no le da cifras", () => {
  const r = calculoOrientativo({ peso: 80, altura: 180, cintura: 90, cuello: 38, edad: 30, sexo: "hombre", actividad: "media", objetivo: "mantener" });
  assert.equal(r.ok, true);
  assert.ok(r.grasa > 15 && r.grasa < 22, String(r.grasa));
  // Mifflin-St Jeor: 10·80 + 6.25·180 − 5·30 + 5 = 1780; × 1.55 = 2759.
  assert.equal(r.kcal, 2759);
  assert.equal(r.proteina_g, 144);
  assert.deepEqual(calculoOrientativo({ peso: 80 }).faltan, ["altura", "edad", "sexo", "actividad", "objetivo"]);
  const socio = new Socio({ ahora: LUNES });
  const paraAsistente = JSON.stringify(socio.calcularParaAsistente());
  assert.doesNotMatch(paraAsistente, /\d{2,}/);
  assert.equal(socio.ultimoCalculo.ok, true);
});

test("el resultado del apartado que hizo el asistente del gym se reconoce y se valida", () => {
  const vista = JSON.stringify({ status: "succeeded", result: { ok: true, folio: "GD-11301930", idClase: "2026-11-30_1930", clase: "Yoga, lunes 30 nov 19:30", lugares_libres: 8 } });
  assert.deepEqual(apartadoDeResultado(vista), { folio: "GD-11301930", clase: "Yoga, lunes 30 nov 19:30", idClase: "2026-11-30_1930", lugares_libres: 8 });
  assert.equal(apartadoDeResultado(JSON.stringify({ result: { ok: false, reason: "lleno" } })), null);
});

test("el asistente puede cambiar una comida por su momento si no tiene el id", () => {
  const socio = new Socio({ ahora: LUNES });
  const r = socio.cambiarComida({ momento: "cena", texto: "Pescado con verduras" });
  assert.equal(r.comidas.find((c) => c.momento === "Cena").texto, "Pescado con verduras");
  assert.equal(socio.cambiarComida({ momento: "Merienda", texto: "x" }).ok, false);
  assert.equal(socio.cambiarComida({ id: 1, texto: "Huevo" }).comidas[0].texto, "Huevo");
});

test("el asistente cambia comidas y ejercicios aunque mande un código equivocado", () => {
  const socio = new Socio({ ahora: () => new Date(2026, 10, 29, 5, 0) });
  const cena = (r) => r.comidas.find((c) => c.momento === "Cena").texto;
  assert.equal(cena(socio.cambiarComida({ id: "null", momento: "Cena", texto: "Pescado con verduras" })), "Pescado con verduras");
  assert.match(socio.verDieta().resumen, /Cena: Pescado con verduras/);
  const mal = socio.cambiarComida({ momento: "Merienda", texto: "x" });
  assert.equal(mal.ok, false);
  assert.match(mal.reason, /Cena/);
  const r = socio.cambiarEjercicio({ ejercicio: "caminata", series: "40 min" });
  assert.equal(r.ejercicios.find((e) => /Caminata/.test(e.nombre)).series, "40 min");
  assert.equal(socio.cambiarEjercicio({ ejercicio: "natación", series: "1" }).ok, false);
});

test("una cancelación del gimnasio quita la clase de «Mis clases» solo con su folio", () => {
  const socio = new Socio({ almacen: memoria(), ahora: LUNES });
  socio.registrarApartado({ folio: "GD-12011930", idClase: "2026-12-01_1930", clase: "Yoga, martes 1 dic 19:30", lugares_libres: 8 });
  assert.equal(cancelacionDeResultado('{"ok":true,"folio":"GD-12011930"}'), null, "un apartado no es una cancelación");
  assert.equal(cancelacionDeResultado('{"ok":false,"cancelado":true,"folio":"GD-12011930"}'), null);
  const r = cancelacionDeResultado('{"status":"succeeded","result":{"ok":true,"cancelado":true,"folio":"GD-12011930","clase":"Yoga"}}');
  assert.deepEqual(r, { folio: "GD-12011930" });
  assert.equal(socio.quitarApartado({ folio: "<script>" }).ok, false);
  assert.equal(socio.quitarApartado(r).quitada, true);
  assert.deepEqual(socio.verMisClases(), []);
});
