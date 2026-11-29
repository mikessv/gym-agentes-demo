// Cliente del puente del gimnasio para los botones de esta página (sin modelo de IA).
// Habla el mismo protocolo que el runtime: una lectura va en un marco oculto;
// una escritura abre la ventana del propio gimnasio, donde la persona confirma o cancela.
import { GIMNASIO } from "./datos.js";
import { T } from "./textos.js";

const PROTOCOLO = "nsdeploy-actions-v1";

// El prefijo «socio-» le dice al gimnasio que el pedido salió de un botón (una persona), no del
// asistente: el runtime usa ids al azar y el modelo no los elige (gym/autonomia.js).
function idPedido() {
  const bytes = new Uint8Array(12);
  crypto.getRandomValues(bytes);
  return `socio-${[...bytes].map((b) => b.toString(16).padStart(2, "0")).join("")}`;
}

export class PuenteGym {
  constructor({ puente = GIMNASIO.puente, espejo = GIMNASIO.espejo, anotar = () => {} } = {}) {
    this.puente = puente;
    this.espejo = espejo;
    this.origen = new URL(puente).origin;
    this.anotar = anotar;
  }

  // Marco del gimnasio que recibe de su ventana la lista de apartados. Solo se carga
  // después de que la persona decidió hablar con el gimnasio.
  asegurarEspejo() {
    if (document.querySelector("iframe[data-espejo]")) return;
    const marco = document.createElement("iframe");
    marco.hidden = true;
    marco.title = T.espejoTitulo;
    marco.dataset.espejo = "1";
    marco.sandbox = "allow-scripts allow-same-origin";
    marco.src = this.espejo;
    document.body.append(marco);
  }

  // Abre un momento una ventana del gimnasio para que copie sus lugares al espejo. Debe llamarse desde un clic.
  sincronizar() {
    this.asegurarEspejo();
    const ventana = window.open(new URL("sync.html", this.puente).href, "gym-sync", "popup,width=360,height=160");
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
        rechazar(new Error(T.puenteSinRespuesta));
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

  #pedir(puerto, nombre, args, plazo, cerrada = null) {
    return new Promise((resolver, rechazar) => {
      const vigilancia = cerrada ? setInterval(() => {
        if (cerrada()) {
          clearInterval(vigilancia);
          resolver({ ok: false, reason: T.ventanaCerrada });
        }
      }, 500) : null;
      const temporizador = setTimeout(() => {
        clearInterval(vigilancia);
        rechazar(new Error(T.puenteSinRespuesta));
      }, plazo);
      puerto.onmessage = ({ data }) => {
        if (data?.id !== 1) return;
        clearTimeout(temporizador);
        clearInterval(vigilancia);
        if (data.ok) resolver(data.value);
        else rechazar(new Error(data.error));
      };
      puerto.postMessage({ id: 1, type: "execute", name: nombre, args, requestId: idPedido() });
    });
  }

  async leer(nombre, args = {}) {
    const marco = document.createElement("iframe");
    marco.hidden = true;
    marco.title = T.puenteTitulo;
    marco.sandbox = "allow-scripts allow-same-origin";
    marco.src = this.puente;
    document.body.append(marco);
    try {
      // El puente anuncia «listo» cada 250 ms; solo se acepta si viene de este marco.
      const puerto = await this.#conectar(marco.contentWindow, 10_000);
      return await this.#pedir(puerto, nombre, args, 15_000);
    } finally {
      marco.remove();
    }
  }

  // Debe llamarse dentro del clic: el navegador solo deja abrir ventanas así.
  escribir(nombre, args) {
    this.asegurarEspejo();
    const ventana = window.open(this.puente, "_blank", "popup,width=560,height=640");
    if (!ventana) return Promise.resolve({ ok: false, reason: T.ventanaBloqueada });
    return this.#conectar(ventana, 120_000)
      .then((puerto) => this.#pedir(puerto, nombre, args, 180_000, () => ventana.closed))
      .catch((error) => ({ ok: false, reason: error.message || T.puenteSinRespuesta }))
      .finally(() => setTimeout(() => ventana.close(), 1500));
  }
}
