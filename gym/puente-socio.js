// Cliente del puente de la app del socio (la otra dirección: gimnasio → socio).
// Solo hace UNA pregunta de solo lectura, «preferencias_contacto», y solo lee tres campos.
// Habla el mismo protocolo que el runtime (nsdeploy-actions-v1), igual que socio/puente-gym.js.
// Como el marco oculto de otro sitio tiene su propio almacenamiento, antes de preguntar se abre una
// ventana corta de la app del socio que le pasa SOLO esos tres campos (solo después de que la persona lo permitió).
import { CAMPOS_PREFERENCIAS, soloPermitidas } from "./riesgo.js";
import { T } from "./textos.js";

const PROTOCOLO = "nsdeploy-actions-v1";
export const SOCIO = {
  puente: "http://localhost:8101/bridge/action-bridge.html",
  espejo: "http://localhost:8101/bridge/espejo.html",
  sync: "http://localhost:8101/bridge/sync.html",
};

function idPedido() {
  const bytes = new Uint8Array(12);
  crypto.getRandomValues(bytes);
  return [...bytes].map((b) => b.toString(16).padStart(2, "0")).join("");
}

export class PuenteSocio {
  constructor({ puente = SOCIO.puente, espejo = SOCIO.espejo, sync = SOCIO.sync } = {}) {
    this.puente = puente;
    this.espejo = espejo;
    this.sync = sync;
    this.origen = new URL(puente).origin;
  }

  #marco(src, titulo) {
    const marco = document.createElement("iframe");
    marco.hidden = true;
    marco.title = titulo;
    marco.sandbox = "allow-scripts allow-same-origin";
    marco.src = src;
    document.body.append(marco);
    return marco;
  }

  // Abre un momento la ventana de la app del socio. Debe llamarse desde un clic (o justo después).
  sincronizar() {
    if (!document.querySelector("iframe[data-espejo-socio]")) this.#marco(this.espejo, T.espejoSocioTitulo).dataset.espejoSocio = "1";
    const ventana = window.open(this.sync, "socio-sync", "popup,width=360,height=160");
    if (!ventana) return Promise.resolve(false);
    return new Promise((resolver) => {
      const desde = Date.now();
      const vigilancia = setInterval(() => {
        if (ventana.closed || Date.now() - desde > 5000) {
          clearInterval(vigilancia);
          resolver(true);
        }
      }, 200);
    });
  }

  #conectar(peer, plazo) {
    return new Promise((resolver, rechazar) => {
      const temporizador = setTimeout(() => {
        window.removeEventListener("message", recibir);
        rechazar(new Error(T.sinRespuestaSocio));
      }, plazo);
      const recibir = (evento) => {
        if (evento.source !== peer || evento.origin !== this.origen || evento.data?.protocol !== PROTOCOLO || evento.data?.type !== "ready") return;
        window.removeEventListener("message", recibir);
        clearTimeout(temporizador);
        const canal = new MessageChannel();
        peer.postMessage({ protocol: PROTOCOLO, type: "connect" }, this.origen, [canal.port2]);
        resolver(canal.port1);
      };
      window.addEventListener("message", recibir);
    });
  }

  #pedir(puerto, nombre, args, plazo) {
    return new Promise((resolver, rechazar) => {
      const temporizador = setTimeout(() => rechazar(new Error(T.sinRespuestaSocio)), plazo);
      puerto.onmessage = ({ data }) => {
        if (data?.id !== 1) return;
        clearTimeout(temporizador);
        if (data.ok) resolver(data.value);
        else rechazar(new Error(data.error));
      };
      puerto.postMessage({ id: 1, type: "execute", name: nombre, args, requestId: idPedido() });
    });
  }

  async leer(nombre, args = {}) {
    const marco = this.#marco(this.puente, T.puenteSocioTitulo);
    try {
      const puerto = await this.#conectar(marco.contentWindow, 10_000);
      return await this.#pedir(puerto, nombre, args, 15_000);
    } finally {
      marco.remove();
    }
  }

  // Lo que usa el Decisor. Aunque el otro sitio mandara más campos, aquí solo pasan los tres permitidos.
  async consultarPreferencias() {
    try {
      if (!(await this.sincronizar())) return { ok: false, reason: T.ventanaBloqueadaSocio };
      const r = await this.leer("preferencias_contacto");
      const prefs = soloPermitidas(r?.preferencias ?? r);
      if (!r?.ok || !prefs) return { ok: false, reason: r?.reason || T.sinRespuestaSocio };
      return { ok: true, prefs };
    } catch (error) {
      return { ok: false, reason: error.message || T.sinRespuestaSocio };
    }
  }
}

export { CAMPOS_PREFERENCIAS };
