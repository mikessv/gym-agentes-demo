// Pruebas del servidor local. No llaman a Ollama.
import assert from "node:assert/strict";
import http from "node:http";
import { once } from "node:events";
import test, { after } from "node:test";
import { fileURLToPath } from "node:url";
import { cabecerasPara, crearServidor, prepararPeticion, recortarHistorial } from "../servidor.mjs";

const PUERTO = 8177;
const ALIADO = "http://127.0.0.1:8178";
const servidor = await crearServidor({
  carpeta: fileURLToPath(new URL("../../socio", import.meta.url)), port: PUERTO, aliados: [ALIADO],
});
servidor.listen(PUERTO, "127.0.0.1");
await once(servidor, "listening");
after(() => servidor.close());

function pedir(ruta, { metodo = "GET", cabeceras = {}, cuerpo } = {}) {
  return new Promise((resolver, fallar) => {
    const req = http.request({
      host: "127.0.0.1", port: PUERTO, path: ruta, method: metodo,
      headers: { host: `localhost:${PUERTO}`, ...cabeceras },
    }, (res) => {
      let texto = "";
      res.on("data", (parte) => { texto += parte; });
      res.on("end", () => resolver({ estado: res.statusCode, cabeceras: res.headers, texto }));
    });
    req.on("error", fallar);
    req.end(cuerpo);
  });
}

test("solo los archivos públicos llevan CORS", async () => {
  for (const ruta of ["/agent-manifest.json", "/socio_concierge.network.json", "/links.json", "/.well-known/nsdeploy.json"]) {
    assert.equal((await pedir(ruta)).cabeceras["access-control-allow-origin"], "*", ruta);
  }
  for (const ruta of ["/", "/datos.js", "/bridge/action-bridge.html"]) {
    const r = await pedir(ruta);
    assert.equal(r.estado, 200, ruta);
    assert.equal(r.cabeceras["access-control-allow-origin"], undefined, ruta);
  }
});

test("la página limita conexiones y marcos; el puente se puede enmarcar", async () => {
  const politica = (await pedir("/")).cabeceras["content-security-policy"];
  assert.match(politica, new RegExp(`connect-src 'self' ${ALIADO}`));
  assert.match(politica, /frame-ancestors 'none'/);
  assert.equal((await pedir("/bridge/action-bridge.html")).cabeceras["content-security-policy"], undefined);
});

test("no entrega pruebas, ocultos ni archivos fuera del sitio", async () => {
  for (const ruta of ["/tests/socio.test.mjs", "/..%2Fpackage.json", "/%2e%2e/package.json", "/.git/config", "/no-existe"]) {
    assert.equal((await pedir(ruta)).estado, 404, ruta);
  }
  assert.equal((await pedir("/", { cabeceras: { host: "otro.example" } })).estado, 421);
});

test("el modelo solo atiende a las páginas del propio sitio", async () => {
  const cuerpo = JSON.stringify({ model: "llama3.2:3b", messages: [] });
  const json = { "content-type": "application/json" };
  const ajeno = await pedir("/ia/v1/chat/completions", { metodo: "POST", cabeceras: { ...json, origin: "http://otro.example" }, cuerpo });
  assert.equal(ajeno.estado, 403);
  const sinOrigen = await pedir("/ia/v1/chat/completions", { metodo: "POST", cabeceras: json, cuerpo });
  assert.equal(sinOrigen.estado, 403);
  const otroModelo = await pedir("/ia/v1/chat/completions", {
    metodo: "POST", cabeceras: { ...json, origin: `http://localhost:${PUERTO}` },
    cuerpo: JSON.stringify({ model: "gemma3:4b", messages: [] }),
  });
  assert.equal(otroModelo.estado, 400);
});

test("la petición al modelo conserva mensajes y herramientas, y fija los límites", () => {
  const mensajes = [{ role: "user", content: "hola" }];
  const herramientas = [{ type: "function", function: { name: "x" } }];
  const p = prepararPeticion({ model: "llama3.2:3b", messages: mensajes, tools: herramientas, stream: true, max_tokens: 99999, otra: 1 });
  assert.deepEqual(p.messages, mensajes);
  assert.deepEqual(p.tools, herramientas);
  assert.equal(p.reasoning_effort, undefined);
  assert.equal(p.max_tokens, 2048);
  assert.equal(p.temperature, 0.1, "fija la temperatura baja");
  assert.equal(p.otra, undefined);
  assert.equal(prepararPeticion({ model: "llama3.2:3b" }), null);
});

test("la página puede hablar con el proveedor de la llave propia, pero no enmarcarlo", () => {
  const csp = cabecerasPara("/index.html", { red: "x", aliados: [] })["Content-Security-Policy"];
  const parte = (nombre) => csp.split("; ").find((p) => p.startsWith(nombre));
  assert.match(parte("connect-src"), /https:\/\/openrouter\.ai/);
  assert.doesNotMatch(parte("frame-src"), /openrouter/);
  assert.match(parte("script-src"), /^script-src 'self'$/);
});

test("al modelo local le llega la pregunta actual, sin el historial que lo hace inventar", () => {
  const s = { role: "system", content: "reglas" };
  const u = (content) => ({ role: "user", content });
  const a = (content) => ({ role: "assistant", content });
  const t = { role: "tool", content: "{}" };
  const largo = [s, u("clases"), a("Hay tres clases."), u("mi cena"), a("", ), t];
  assert.deepEqual(recortarHistorial(largo), [s, u("mi cena"), a(""), t], "conserva lo hecho para la pregunta actual");
  assert.deepEqual(recortarHistorial([s, u("clases"), a("Hay tres."), u("¿y mi rutina?")]), [s, u("¿y mi rutina?")]);
  const conPregunta = [s, u("aparta yoga"), a("Hay dos. ¿Cuál quieres?"), u("la de las 7")];
  assert.deepEqual(recortarHistorial(conPregunta), conPregunta, "si preguntó algo, la respuesta va con su contexto");
  const nueva = [s, u("cambia mi cena"), a("No pude. ¿Quieres otra cosa?"), u("¿Qué voy a cenar hoy?")];
  assert.deepEqual(recortarHistorial(nueva), [s, u("¿Qué voy a cenar hoy?")], "una pregunta nueva no arrastra la anterior");
  assert.deepEqual(recortarHistorial([s]), [s]);
});
