// Servidor local de un sitio de la demo. Solo escucha en 127.0.0.1. Sin dependencias.
//
//   node servidor.mjs <carpeta> --port 8101 [--abrir-como localhost] [--aliado <origen>] [--calentar] [--log <archivo>]
//
// Entrega los archivos del sitio con las cabeceras que pide la guía agentify-website
// (CORS solo en los archivos públicos) y pasa las llamadas del asistente a Ollama.
// El paso intermedio fija el modelo y un máximo de tokens. Recorta el historial para el modelo local; no toca las respuestas.
// No se envía "reasoning_effort: none": con modelos que razonan (qwen3) no lo apaga y
// aparece mezclado en la respuesta. Sin él, Ollama lo separa y el runtime no lo muestra.
import { appendFileSync } from "node:fs";
import { readFile, realpath, stat } from "node:fs/promises";
import http from "node:http";
import path from "node:path";
import { Readable } from "node:stream";
import { pathToFileURL } from "node:url";

export const MODELO = "llama3.2:3b";
const OLLAMA = "http://127.0.0.1:11434/v1/chat/completions";
const LIMITE_CUERPO = 200_000;
const MAXIMO_TOKENS = 2048;
const TEMPERATURA = 0.1;
export const PROVEEDORES = "https://openrouter.ai https://api.otari.ai";
const TIPOS = {
  ".html": "text/html; charset=utf-8",
  ".js": "text/javascript; charset=utf-8",
  ".mjs": "text/javascript; charset=utf-8",
  ".json": "application/json; charset=utf-8",
  ".css": "text/css; charset=utf-8",
  ".txt": "text/plain; charset=utf-8",
  ".hocon": "text/plain; charset=utf-8",
};

export function esPublico(ruta, red) {
  return ["/agent-manifest.json", "/links.json", "/agent-mcp.json", `/${red}.network.json`,
    "/.well-known/nsdeploy.json", "/.well-known/nsdeploy-agent.json"].includes(ruta);
}

export function cabecerasPara(ruta, { red, aliados }) {
  const cabeceras = {
    "Cache-Control": "no-store",
    "X-Content-Type-Options": "nosniff",
    "Referrer-Policy": "no-referrer",
  };
  if (esPublico(ruta, red)) cabeceras["Access-Control-Allow-Origin"] = "*";
  if (ruta === "/runtime/sandbox-worker.js") {
    cabeceras["Content-Security-Policy"] = "default-src 'none'; script-src blob:; connect-src 'none'; worker-src 'none'";
  }
  if (ruta === "/index.html") {
    const otros = aliados.join(" ");
    // El puente (bridge/) queda sin esta política porque otros sitios lo cargan en un marco.
    cabeceras["Content-Security-Policy"] = [
      "default-src 'self'", "script-src 'self'", "style-src 'self' 'unsafe-inline'", "img-src 'self' data:",
      // Proveedores con llave propia del visitante (panel «AI model settings»).
      `connect-src 'self' ${otros} ${PROVEEDORES}`.trim(), `frame-src 'self' ${otros}`.trim(), "worker-src 'self' blob:",
      "object-src 'none'", "base-uri 'self'", "form-action 'self'", "frame-ancestors 'none'",
    ].join("; ");
  }
  return cabeceras;
}

// Un modelo de 3B, al ver respuestas anteriores escritas en texto, deja de usar las herramientas e inventa (le pasó con
// la cena y la rutina). Se le manda la instrucción y la pregunta actual con lo que ya hizo para contestarla; el
// intercambio anterior solo se conserva si el asistente había preguntado algo y esta es la respuesta.
export function recortarHistorial(mensajes) {
  let ultima = -1;
  mensajes.forEach((m, i) => {
    if (m?.role === "user") ultima = i;
  });
  if (ultima < 0) return mensajes;
  const previa = mensajes[ultima - 1];
  const actual = String(mensajes[ultima].content ?? "").trim();
  // solo una respuesta corta («la de las 7», «sí») necesita lo anterior; una pregunta nueva no
  const contesta = !/[¿?]/.test(actual) && actual.split(/\s+/).length <= 8;
  const preguntaba = contesta && previa?.role === "assistant" && /[¿?]/.test(String(previa.content ?? "")) && mensajes[ultima - 2]?.role === "user";
  const desde = preguntaba ? ultima - 2 : ultima;
  return [...mensajes.slice(0, desde).filter((m) => m?.role === "system"), ...mensajes.slice(desde)];
}

// Solo se aceptan los campos que usa el runtime; el modelo y los límites los fija el sitio.
export function prepararPeticion(cuerpo) {
  if (!cuerpo || !Array.isArray(cuerpo.messages) || cuerpo.model !== MODELO) return null;
  return {
    model: MODELO,
    messages: recortarHistorial(cuerpo.messages),
    ...(Array.isArray(cuerpo.tools) ? { tools: cuerpo.tools, tool_choice: "auto" } : {}),
    stream: cuerpo.stream === true,
    max_tokens: MAXIMO_TOKENS,
    // Con la temperatura por defecto el modelo pequeño escribía las órdenes como texto en vez de ejecutarlas.
    temperature: TEMPERATURA,
  };
}

function responder(res, estado, texto, cabeceras = {}) {
  res.writeHead(estado, { "Content-Type": "text/plain; charset=utf-8", "Cache-Control": "no-store", ...cabeceras });
  res.end(texto);
}

async function leerCuerpo(req) {
  const partes = [];
  let total = 0;
  for await (const parte of req) {
    total += parte.length;
    if (total > LIMITE_CUERPO) throw new Error("grande");
    partes.push(parte);
  }
  return JSON.parse(Buffer.concat(partes).toString("utf8"));
}

export async function crearServidor({ carpeta, port, aliados = [], log = null }) {
  const raiz = await realpath(carpeta);
  const manifiesto = JSON.parse(await readFile(path.join(raiz, "agent-manifest.json"), "utf8"));
  const red = manifiesto.networks[0].name;
  const hosts = [`localhost:${port}`, `127.0.0.1:${port}`];

  async function pasarAlModelo(req, res) {
    // Solo las páginas de este mismo sitio pueden usar el modelo.
    if (!hosts.some((h) => req.headers.origin === `http://${h}`)) return responder(res, 403, "Origen no permitido.");
    if (!String(req.headers["content-type"] || "").startsWith("application/json")) return responder(res, 415, "Se esperaba JSON.");
    let peticion;
    try {
      peticion = prepararPeticion(await leerCuerpo(req));
    } catch {
      peticion = null;
    }
    if (!peticion) return responder(res, 400, "Petición no válida.");
    const corte = new AbortController();
    res.on("close", () => corte.abort());
    try {
      const respuesta = await fetch(OLLAMA, {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify(peticion),
        signal: corte.signal,
      });
      res.writeHead(respuesta.status, {
        "Content-Type": respuesta.headers.get("content-type") || "application/json",
        "Cache-Control": "no-store",
      });
      if (!respuesta.body) return res.end();
      Readable.fromWeb(respuesta.body).on("error", () => res.end()).pipe(res);
    } catch {
      if (!res.headersSent) responder(res, 502, "El modelo local no respondió. Revisa que Ollama esté abierto.");
      else res.end();
    }
  }

  async function entregar(req, res) {
    let ruta;
    try {
      ruta = decodeURIComponent(new URL(req.url, "http://x").pathname);
    } catch {
      return responder(res, 400, "Dirección no válida.");
    }
    if (ruta.endsWith("/")) ruta += "index.html";
    const partes = ruta.split("/").filter(Boolean);
    const oculta = partes.some((p) => p.startsWith(".") && p !== ".well-known");
    if (oculta || partes[0] === "tests" || ruta.includes("\\")) return responder(res, 404, "No existe.");
    try {
      const archivo = await realpath(path.join(raiz, ...partes));
      if (!archivo.startsWith(raiz + path.sep) || !(await stat(archivo)).isFile()) throw new Error("fuera");
      const contenido = await readFile(archivo);
      res.writeHead(200, {
        "Content-Type": TIPOS[path.extname(archivo)] || "application/octet-stream",
        ...cabecerasPara(ruta, { red, aliados }),
      });
      res.end(req.method === "HEAD" ? undefined : contenido);
    } catch {
      responder(res, 404, "No existe.");
    }
  }

  return http.createServer((req, res) => {
    if (log) {
      res.on("finish", () => appendFileSync(log, JSON.stringify({
        method: req.method, path: req.url, status: res.statusCode, origin: req.headers.origin || null,
        authorization: Boolean(req.headers.authorization), cookies: Boolean(req.headers.cookie),
      }) + "\n"));
    }
    // Un nombre de host ajeno indica otra web apuntando a esta computadora.
    if (!hosts.includes(req.headers.host)) return responder(res, 421, "Host no permitido.");
    if (req.method === "POST" && req.url === "/ia/v1/chat/completions") return void pasarAlModelo(req, res);
    if (req.method !== "GET" && req.method !== "HEAD") return responder(res, 405, "Método no permitido.");
    return void entregar(req, res);
  });
}

// Carga el modelo en memoria antes de la primera pregunta.
async function calentar() {
  console.log(`Cargando ${MODELO} en Ollama. La primera vez puede tardar unos minutos...`);
  try {
    const r = await fetch(OLLAMA, {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ model: MODELO, messages: [{ role: "user", content: "hola" }], max_tokens: 1 }),
    });
    console.log(r.ok ? "Modelo listo." : `Ollama respondió ${r.status}. ¿Está descargado ${MODELO}?`);
  } catch {
    console.log("No se pudo hablar con Ollama. Ábrelo y vuelve a intentar; las páginas funcionan sin él.");
  }
}

async function principal(argumentos) {
  const opcion = (nombre, porDefecto = null) => {
    const i = argumentos.indexOf(nombre);
    return i >= 0 ? argumentos[i + 1] : porDefecto;
  };
  const carpeta = argumentos[0];
  const port = Number(opcion("--port", "8101"));
  const abrirComo = opcion("--abrir-como", "localhost");
  const aliado = opcion("--aliado");
  const servidor = await crearServidor({ carpeta, port, aliados: aliado ? [aliado] : [], log: opcion("--log") });
  servidor.on("error", (error) => {
    console.error(error.code === "EADDRINUSE" ? `El puerto ${port} ya está ocupado.` : error.message);
    process.exit(1);
  });
  servidor.listen(port, "127.0.0.1", () => {
    console.log(`Sitio "${carpeta}" en http://${abrirComo}:${port}/  (Ctrl+C para cerrar)`);
    if (argumentos.includes("--calentar")) calentar();
  });
}

if (process.argv[1] && import.meta.url === pathToFileURL(process.argv[1]).href) {
  await principal(process.argv.slice(2));
}
