// Ventana del propio gimnasio para lo que otro sitio pide cambiar (apartar, avisar a recepción).
// Corre en una ventana de este sitio, así que usa el mismo almacenamiento que la página del gym.
// Muestra qué va a pasar, con «Confirmar» y «Cancelar». El otro sitio solo recibe el resultado.
import { T } from "../textos.js";

export function almacenPropio() {
  try {
    return globalThis.localStorage || null;
  } catch {
    return null;
  }
}

function nodo(etiqueta, clase, texto) {
  const el = document.createElement(etiqueta);
  if (clase) el.className = clase;
  if (texto !== undefined) el.textContent = texto;
  return el;
}

export function hostDe(origen) {
  try {
    return new URL(origen).host;
  } catch {
    return T.otroSitio;
  }
}

// Copia los apartados de este navegador a los espejos del gimnasio que tenga abiertos
// la página que abrió esta ventana. Así la lectura compartida ve lo mismo que la página.
export function avisarEspejos(apartados, avisos = undefined) {
  const opener = globalThis.opener;
  if (!opener) return 0;
  let enviados = 0;
  try {
    for (let i = 0; i < opener.frames.length; i += 1) {
      // Solo un marco de este mismo origen recibe el mensaje; el navegador descarta los demás.
      opener.frames[i].postMessage({ protocolo: "gimnasio-demo-espejo", apartados, ...(avisos ? { avisos } : {}) }, location.origin);
      enviados += 1;
    }
  } catch {
    // Si la página que abrió la ventana ya cerró, no hay espejo que actualizar.
  }
  return enviados;
}

function prepararPagina() {
  if (document.querySelector("link[data-gym]")) return;
  const hoja = document.createElement("link");
  hoja.rel = "stylesheet";
  hoja.href = new URL("../styles.css", import.meta.url).href;
  hoja.dataset.gym = "1";
  document.head.append(hoja);
  document.documentElement.lang = T.idioma;
  document.title = `${T.marca} · ${T.ventanaTitulo}`;
}

// Muestra la confirmación y espera. hacer() aplica el cambio con las reglas del sitio.
export function pedirEnVentana({ titulo, explicacion, detalles, si, caller, hacer }) {
  prepararPagina();
  return new Promise((resolver) => {
    let hecho = false;
    const caja = nodo("main", "bloque ventana");
    const lista = nodo("dl");
    for (const [rotulo, valor] of Object.entries(detalles)) lista.append(nodo("dt", "", rotulo), nodo("dd", "", String(valor)));
    const aceptar = nodo("button", "boton", si);
    aceptar.type = "button";
    const cancelar = nodo("button", "boton secundario", T.ventanaCancelar);
    cancelar.type = "button";
    const botones = nodo("div", "botones");
    botones.append(aceptar, cancelar);
    caja.append(
      nodo("p", "marca", T.marca),
      nodo("h1", "", titulo),
      nodo("p", "", T.ventanaQuien(hostDe(caller))),
      nodo("p", "", explicacion),
      lista,
      botones,
    );
    document.body.replaceChildren(caja);
    aceptar.focus();
    const terminar = (texto, resultado) => {
      if (hecho) return;
      hecho = true;
      caja.replaceChildren(nodo("p", "marca", T.marca), nodo("h1", "", texto), nodo("p", "", T.ventanaSeCierra(hostDe(caller))));
      resolver(resultado);
    };
    aceptar.addEventListener("click", () => {
      const resultado = hacer();
      if (resultado.ok) terminar(T.ventanaListo, resultado);
      else terminar(resultado.reason, { ok: false, reason: resultado.reason });
    });
    cancelar.addEventListener("click", () => terminar(T.ventanaCancelado, { ok: false, reason: T.razonCancelado }));
  });
}

// Sin botones: lo que pasó cuando el asistente lo hizo solo (verde) o la regla lo impidió (rojo).
export function avisoEnVentana({ titulo, texto, caller }) {
  prepararPagina();
  const caja = nodo("main", "bloque ventana");
  caja.append(nodo("p", "marca", T.marca), nodo("h1", "", titulo), nodo("p", "", texto), nodo("p", "", T.ventanaSeCierra(hostDe(caller))));
  document.body.replaceChildren(caja);
}
