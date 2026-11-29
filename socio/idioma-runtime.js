// La interfaz del runtime viene en inglés y no se edita: aquí se traduce lo que se ve en el chat.
// Para la versión en inglés se quita la llamada a traducirRuntime.
const FIJOS = {
  "Send": "Enviar",
  "Update": "Añadir",
  "New chat": "Borrar chat",
  "Planning your request…": "Pensando…",
  "Update received; adjusting the plan…": "Recibido, ajustando…",
  "Applying your latest guidance…": "Aplicando tu indicación…",
  "Cancel": "Cancelar",
  "✕ Cancelled": "✕ Cancelado",
  "Your browser blocked the window. Allow pop-ups for this page, then click again.": "El navegador bloqueó la ventana. Permite ventanas emergentes para esta página y vuelve a pulsar.",
};

const PATRONES = [
  [/^(.+) is working…$/, "$1 está trabajando…"],
  [/^(.+) finished; bringing the answer together…$/, "$1 terminó. Armando la respuesta…"],
  [/^(.+) finished; reviewing the result…$/, "$1 terminó. Revisando el resultado…"],
  [/^(.+) could not complete; continuing with available results…$/, "$1 no pudo terminar. Sigo con lo que hay…"],
  [/^Contacting (.+)…$/, "Contactando a $1…"],
  [/^Asking (.+)…$/, "Preguntando a $1…"],
  [/^Running (.+)…$/, "Consultando $1…"],
  [/^● real LLM \((.+)\)$/, "Respondió el modelo $1"],
  [/^LLM configured — awaiting verification$/, "Modelo local configurado"],
  [/^LLM ERROR — not verified$/, "El modelo no respondió"],
  [/^LLM active.*$/, "Modelo activo"],
  [/^(.+) will open its own window, so you can check and finish this there\.$/, "$1 abrirá su propia ventana: ahí revisas y confirmas."],
  [/^Opens on (.+)$/, "Se abre en $1"],
  [/^Open (.+)$/, "Abrir $1"],
  [/^✓ Opened (.+)$/, "✓ Se abrió $1"],
  [/^Waiting for you to open (.+)…$/, "Esperando a que abras $1…"],
  [/^Waiting for (.+)…$/, "Esperando a $1…"],
];

export function traducir(texto) {
  const limpio = texto.trim();
  if (Object.hasOwn(FIJOS, limpio)) return FIJOS[limpio];
  for (const [patron, cambio] of PATRONES) {
    if (patron.test(limpio)) return limpio.replace(patron, cambio);
  }
  return null;
}

const ZONAS = ".ns-llmbadge, #ns-send, #ns-newchat, .ns-turn-status-text, .ns-action-window .ns-consent-title, .ns-action-window .ns-consent-sub, .ns-action-window button, .ns-action-window .ns-consent-done";
const GUIAS = {
  "Type a request…": "Escribe tu pregunta…",
  "Add guidance while the agents work…": "Puedes añadir una indicación…",
};

export function traducirRuntime(raiz, saludo) {
  const bienvenida = raiz.querySelector("#ns-msgs .ns-msg.bot");
  if (bienvenida) bienvenida.textContent = saludo;
  const poner = (el, atributo, valor) => {
    if (el && el.getAttribute(atributo) !== valor) el.setAttribute(atributo, valor);
  };
  const aplicar = () => {
    for (const el of raiz.querySelectorAll(ZONAS)) {
      const nuevo = traducir(el.textContent);
      if (nuevo !== null && nuevo !== el.textContent) el.textContent = nuevo;
    }
    const entrada = raiz.querySelector("#ns-input");
    const guia = entrada?.getAttribute("placeholder");
    if (guia && Object.hasOwn(GUIAS, guia)) entrada.setAttribute("placeholder", GUIAS[guia]);
    poner(entrada, "aria-label", "Mensaje para el asistente");
    poner(raiz.querySelector("#ns-newchat"), "title", "Borrar la conversación");
    poner(raiz.querySelector("#ns-send"), "title", "Enviar mensaje");
    poner(raiz.querySelector(".ns-llmbadge"), "title", "Estado del modelo de IA");
  };
  aplicar();
  new MutationObserver(aplicar).observe(raiz, {
    childList: true, subtree: true, characterData: true, attributes: true, attributeFilter: ["placeholder", "title"],
  });
}
