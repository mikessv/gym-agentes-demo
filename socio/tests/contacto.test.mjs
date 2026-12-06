// Lo que la app del socio le dice al gimnasio (solo tres campos de contacto) y los avisos que recibe de él.
import assert from "node:assert/strict";
import test from "node:test";
import { CLAVE_ESPEJO, preferenciasDeContacto, soloContacto } from "../contacto.js";
import { accionPreferenciasContacto } from "../bridge/bridge-actions.js";
import { recibirEspejo } from "../bridge/espejo.js";
import { Socio } from "../socio.js";

const memoria = () => {
  const datos = new Map();
  return { getItem: (k) => datos.get(k) ?? null, setItem: (k, v) => datos.set(k, v) };
};
const CAMPOS = ["avisos_activos", "canal_preferido", "horario_silencio"];
const GYM = "http://127.0.0.1:8102";

function socioConDatosPrivados() {
  const socio = new Socio({ almacen: memoria() });
  socio.guardarMedidas({ peso: 91.7, grasa: 31.3 });
  socio.agregarComida({ momento: "Cena", texto: "Pizza de quinoa especial" });
  return socio;
}

test("preferencias_contacto devuelve exactamente tres campos y nada de peso, medidas ni comida", () => {
  const socio = socioConDatosPrivados();
  const { estado, prefs } = socio.verRetencion();
  const r = preferenciasDeContacto({ prefs, retencion: estado });
  assert.deepEqual(Object.keys(r).sort(), CAMPOS);
  const texto = JSON.stringify(r);
  assert.doesNotMatch(texto, /91\.7|31\.3|68\.5|22\.4|peso|grasa|cintura|quinoa|pizza|comida|cena|sentadilla|rutina/i);
  assert.deepEqual(r, { avisos_activos: true, canal_preferido: "aviso", horario_silencio: false });
});

test("la acción compartida: solo lectura, solo para el gimnasio, y aunque el espejo traiga de más solo salen tres campos", () => {
  const almacen = memoria();
  const accion = accionPreferenciasContacto({ almacen, ahora: () => 1_000_000 });
  assert.equal(accion.effect, "read");
  assert.deepEqual(accion.callerOrigins, [GYM]);
  assert.deepEqual(accion.inputSchema.properties, {}, "sin argumentos: el gimnasio no manda datos del socio en la pregunta");
  assert.equal(accion.execute({}).ok, false, "sin permiso de la persona aún no hay nada");
  almacen.setItem(CLAVE_ESPEJO, JSON.stringify({ ts: 1_000_000 - 5_000, prefs: { avisos_activos: true, canal_preferido: "llamada", horario_silencio: true, peso: 91.7, comida: "avena", medidas: { cintura: 82 } } }));
  const r = accion.execute({});
  assert.equal(r.ok, true);
  assert.deepEqual(Object.keys(r.preferencias).sort(), CAMPOS);
  assert.deepEqual(r.preferencias, { avisos_activos: true, canal_preferido: "llamada", horario_silencio: true });
  assert.doesNotMatch(JSON.stringify(r), /91|avena|cintura|peso|comida/);
});

test("lo copiado hace más de 2 minutos o dañado ya no se entrega", () => {
  const almacen = memoria();
  const accion = accionPreferenciasContacto({ almacen, ahora: () => 10_000_000 });
  almacen.setItem(CLAVE_ESPEJO, JSON.stringify({ ts: 10_000_000 - 130_000, prefs: { avisos_activos: true, canal_preferido: "aviso", horario_silencio: false } }));
  assert.equal(accion.execute({}).ok, false);
  almacen.setItem(CLAVE_ESPEJO, "{roto");
  assert.equal(accion.execute({}).ok, false);
  almacen.setItem(CLAVE_ESPEJO, JSON.stringify({ ts: 10_000_000, prefs: { avisos_activos: "si", canal_preferido: "aviso", horario_silencio: false } }));
  assert.equal(accion.execute({}).ok, false, "tipos inválidos");
});

test("el espejo solo acepta mensajes de su propio origen y guarda solo los tres campos", () => {
  globalThis.location = { origin: "http://localhost:8101" };
  const almacen = memoria();
  const sucio = { protocolo: "socio-demo-espejo", prefs: { avisos_activos: false, canal_preferido: "llamada", horario_silencio: false, peso: 91.7, comida: "avena" } };
  assert.equal(recibirEspejo({ origin: "http://evil.example", data: sucio }, almacen), false);
  assert.equal(almacen.getItem(CLAVE_ESPEJO), null);
  assert.equal(recibirEspejo({ origin: "http://localhost:8101", data: { ...sucio, protocolo: "otro" } }, almacen), false);
  assert.equal(recibirEspejo({ origin: "http://localhost:8101", data: sucio }, almacen, () => 5), true);
  const guardado = JSON.parse(almacen.getItem(CLAVE_ESPEJO));
  assert.deepEqual(Object.keys(guardado.prefs).sort(), CAMPOS);
  assert.doesNotMatch(almacen.getItem(CLAVE_ESPEJO), /91|avena|peso/);
  assert.equal(soloContacto({ avisos_activos: true, canal_preferido: "fax", horario_silencio: false }), null);
});

test("si el socio apaga los avisos o cambia su canal, preferencias_contacto lo refleja; en horario de silencio también", () => {
  const socio = new Socio({ almacen: memoria() });
  socio.guardarPreferencias({ avisosRegreso: false, canalPreferido: "llamada" });
  let { estado, prefs } = socio.verRetencion();
  assert.deepEqual(preferenciasDeContacto({ prefs, retencion: estado }), { avisos_activos: false, canal_preferido: "llamada", horario_silencio: false });
  socio.guardarPreferencias({ canalPreferido: "correo" });
  assert.equal(socio.verRetencion().prefs.canalPreferido, "llamada", "un canal inventado se ignora");
  socio.cambiarHora(23);
  ({ estado, prefs } = socio.verRetencion());
  assert.equal(preferenciasDeContacto({ prefs, retencion: estado }).horario_silencio, true);
});

test("avisos del gimnasio: entran una sola vez, y con avisos apagados o en silencio no se muestran", () => {
  const socio = new Socio({ almacen: memoria() });
  const aviso = { id: "RIE-1-S-01", texto: "Hola, tu lugar sigue aquí cuando quieras volver." };
  assert.deepEqual(socio.recibirAvisosGimnasio([aviso]), { ok: true, nuevos: 1, retenidos: null });
  assert.equal(socio.recibirAvisosGimnasio([aviso]).nuevos, 0, "no se repite");
  assert.equal(socio.verRetencion().avisos[0].tipo, "gimnasio");
  socio.guardarPreferencias({ avisosRegreso: false });
  assert.deepEqual(socio.recibirAvisosGimnasio([{ id: "RIE-2", texto: "otro" }]), { ok: true, nuevos: 0, retenidos: "apagado" });
  socio.guardarPreferencias({ avisosRegreso: true });
  socio.cambiarHora(23);
  assert.equal(socio.recibirAvisosGimnasio([{ id: "RIE-2", texto: "otro" }]).retenidos, "silencio");
  socio.cambiarHora(10);
  assert.equal(socio.recibirAvisosGimnasio([{ id: "RIE-2", texto: "otro" }, { id: 7, texto: 5 }, null]).nuevos, 1, "lo mal formado se ignora");
});
