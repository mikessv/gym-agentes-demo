// Monta Concierge dentro de la página. Si no carga, la página sigue funcionando.
import { App } from "./app.js";
import { crearBitacora } from "./bitacora.js";
import { crearPermiso } from "./consentimiento.js";
import { traducirRuntime } from "./idioma-runtime.js";
import { T } from "./textos.js";

// El runtime solo consulta a otro sitio durante los primeros 90 s de cada pregunta.
const PLAZO_MS = 90_000;

async function arrancar() {
  const estado = document.querySelector("#assistant-status");
  const base = new URL("./", import.meta.url).href;
  try {
    // El runtime se carga aquí para que un fallo también se avise en la página.
    const { boot } = await import("./runtime/index.js");
    const { engine, trace } = await boot("#agent-app", {
      originUrl: base,
      sandboxWorkerUrl: new URL("runtime/sandbox-worker.js", base).href,
    });
    const bitacora = crearBitacora(document.querySelector("#bitacora"));
    bitacora.escuchar(trace);
    let inicio = Date.now();
    trace.addEventListener("event", ({ detail }) => {
      if (detail.kind === "run" && detail.phase === "start") inicio = Date.now();
    });
    engine.onConsent = crearPermiso({
      privados: () => App.page.datosPrivados(),
      anotar: bitacora.anotar,
      segundosRestantes: () => Math.max(0, Math.floor((inicio + PLAZO_MS - Date.now()) / 1000)),
    });
    traducirRuntime(document.querySelector("#agent-app"), T.saludo);
    estado.textContent = T.estadoListo;
  } catch (error) {
    estado.textContent = T.estadoError;
    console.error("Assistant startup failed", error);
  }
}

await arrancar();
