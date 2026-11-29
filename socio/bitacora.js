// Muestra en pantalla lo que pasa entre los dos asistentes, tomado de los eventos del runtime.
// Todo se escribe con textContent: la respuesta de otro sitio nunca se interpreta como HTML.
import { GIMNASIO } from "./datos.js";
import { T } from "./textos.js";

export function crearBitacora(lista) {
  const hostSocio = location.host;

  const anotar = (texto, tipo = "", cuerpo = "") => {
    lista.querySelector(".vacio")?.remove();
    const paso = document.createElement("li");
    if (tipo) paso.className = tipo;
    paso.append(texto);
    if (cuerpo) {
      const bloque = document.createElement("pre");
      bloque.textContent = cuerpo;
      paso.append(bloque);
    }
    lista.append(paso);
  };

  const escuchar = (trace) => {
    trace.addEventListener("event", ({ detail: ev }) => {
      const ajeno = ev.origin && ev.origin !== hostSocio;
      if (ev.kind === "run" && ev.phase === "start") {
        lista.replaceChildren();
        anotar(T.pasoPregunta(ev.input));
      } else if (ev.kind === "tool" && ev.phase === "start") {
        if (ev.toolKind === "remote network") {
          anotar(T.pasoQuiere(GIMNASIO.nombre, ev.args?.request || JSON.stringify(ev.args)));
        } else if (String(ev.tool).startsWith("website_")) {
          const nombre = T.herramientas[ev.tool] || ev.tool;
          anotar(ajeno ? T.pasoRemoto(GIMNASIO.nombre, nombre) : T.pasoLocal(nombre), ajeno ? "ajeno" : "");
        }
      } else if (ev.kind === "tool" && ev.phase === "end") {
        const vista = String(ev.resultPreview || ev.error || "");
        if (ev.status === "error") anotar(T.pasoError(vista), "alto");
        else if (ev.toolKind === "remote network" && /^(Skipped |\{"text":"Skipped )/.test(vista)) anotar(T.pasoOmitido, "alto");
      } else if (ev.kind === "remote_fetch" && ev.phase === "end" && ev.status === "ok") {
        anotar(T.pasoRed(ev.peerOrigin), "ajeno");
      } else if (ev.kind === "agent_result" && ajeno) {
        anotar(T.pasoRespuesta(GIMNASIO.nombre), "ajeno respuesta", ev.text);
      }
    });
  };

  return { anotar, escuchar };
}
