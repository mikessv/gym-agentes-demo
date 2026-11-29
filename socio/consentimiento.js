// Tarjeta de permiso antes de contactar otro sitio. El runtime espera esta respuesta
// y no pide nada al otro sitio hasta que sea "allow".
import { GIMNASIO } from "./datos.js";
import { revisarSalida } from "./privacidad.js";
import { T } from "./textos.js";

function nodo(etiqueta, clase, texto) {
  const el = document.createElement(etiqueta);
  if (clase) el.className = clase;
  if (texto !== undefined) el.textContent = texto;
  return el;
}

function enlaceAlGimnasio() {
  const enlace = nodo("a", "", T.verGimnasio);
  enlace.href = GIMNASIO.pagina;
  enlace.target = "_blank";
  enlace.rel = "noopener";
  return enlace;
}

// No hay opción de "permitir siempre": así cada pregunta pasa por el filtro y por la persona.
export function crearPermiso({ privados, anotar, segundosRestantes, alPermitir }) {
  return function pedirPermiso(info) {
    const mensajes = document.querySelector("#ns-msgs");
    const sitio = info.peerLabel || info.peerOrigin;
    const tarjeta = nodo("div", "ns-msg bot ns-consent permiso");
    tarjeta.setAttribute("role", "group");
    const revision = revisarSalida(info.requestText, privados());
    const titulo = nodo("strong", "permiso-titulo", revision.ok ? T.permisoTitulo(sitio) : T.bloqueadoTitulo);
    titulo.tabIndex = -1;
    tarjeta.setAttribute("aria-label", titulo.textContent);
    tarjeta.append(titulo);

    if (!revision.ok) {
      tarjeta.classList.add("detenido");
      tarjeta.append(nodo("p", "", T.bloqueado(sitio)), enlaceAlGimnasio());
      mensajes.append(tarjeta);
      mensajes.scrollTop = mensajes.scrollHeight;
      anotar(T.pasoBloqueado, "alto");
      return Promise.resolve("decline");
    }

    const acciones = nodo("div", "ns-consent-actions");
    tarjeta.append(
      nodo("p", "permiso-destino", T.permisoDestino(info.peerOrigin)),
      nodo("p", "", T.permisoEnvio),
      nodo("blockquote", "permiso-texto", info.requestText),
      nodo("p", "permiso-privado", T.permisoPrivado),
    );
    const segundos = segundosRestantes();
    tarjeta.append(nodo("p", "permiso-plazo", segundos > 0 ? T.permisoPlazo(segundos) : T.permisoVencido), acciones);
    return new Promise((resolver) => {
      const responder = (decision) => {
        const permitido = decision === "allow";
        const final = nodo("div", "ns-consent-done", permitido ? T.permitido : T.negado(sitio));
        if (!permitido) final.append(document.createElement("br"), enlaceAlGimnasio());
        acciones.replaceWith(final);
        anotar(permitido ? T.pasoPermitido : T.pasoNegado, permitido ? "" : "alto");
        document.querySelector("#ns-input")?.focus({ preventScroll: true });
        if (permitido) alPermitir?.();
        resolver(decision);
      };
      const si = nodo("button", "si", T.permitir);
      si.type = "button";
      si.addEventListener("click", () => responder("allow"), { once: true });
      const no = nodo("button", "ghost no", T.negar);
      no.type = "button";
      no.addEventListener("click", () => responder("decline"), { once: true });
      acciones.append(si, no);
      mensajes.append(tarjeta);
      mensajes.scrollTop = mensajes.scrollHeight;
      titulo.focus({ preventScroll: true });
    });
  };
}
