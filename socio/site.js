// Monta Concierge y Coach dentro de la página. Si no carga, la página sigue funcionando.
import { App } from "./app.js";
import { crearBitacora } from "./bitacora.js";
import { crearPermiso } from "./consentimiento.js";
import { pedirConfirmacion } from "./dialogo.js";
import { traducirRuntime } from "./idioma-runtime.js";
import { T } from "./textos.js";

// El runtime solo consulta a otro sitio durante los primeros 90 s de cada pregunta.
const PLAZO_MS = 90_000;

// Qué se muestra antes de quitar algo que pidió un asistente.
export function detallesParaConfirmar(accion, args, socio = App.page) {
  if (accion === "quitar_ejercicio") {
    const e = socio.ejercicioDeHoy(args?.idEjercicio);
    return e ? { [T.rotuloEjercicio]: e.nombre, [T.rotuloSeries]: e.series } : { refusal: T.errorEjercicio };
  }
  if (accion === "quitar_comida") {
    const c = socio.comida(args?.id);
    return c ? { [T.rotuloMomento]: c.momento, [T.rotuloComida]: c.texto } : { refusal: T.errorNoComida };
  }
  return null;
}

async function revisar(items) {
  // Cada cambio irreversible se confirma por separado.
  if (items.length !== 1) throw new Error("Nothing ran. Ask for one change at a time: each removal needs its own confirmation.");
  const detalles = detallesParaConfirmar(items[0].action, items[0].arguments);
  if (!detalles) throw new Error("Nothing ran. This action has no confirmation on this page.");
  if (detalles.refusal) throw new Error(detalles.refusal);
  return pedirConfirmacion({ titulo: T.confirmarQuitarTitulo, texto: T.confirmarQuitarTexto, si: T.confirmarQuitarSi, no: T.confirmarNo, detalles });
}

// Un apartado que hizo el asistente del gimnasio en su ventana queda en «Mis clases».
export function apartadoDeResultado(vista) {
  const texto = String(vista || "");
  if (!/"ok"\s*:\s*true/.test(texto)) return null;
  const folio = texto.match(/"folio"\s*:\s*"(GD-\d{6,10})"/)?.[1];
  const clase = texto.match(/"clase"\s*:\s*"([^"]{1,80})"/)?.[1];
  const idClase = texto.match(/"idClase"\s*:\s*"([0-9_-]{1,20})"/)?.[1];
  const libres = texto.match(/"lugares_libres"\s*:\s*(\d+)/)?.[1];
  return folio && clase ? { folio, clase, idClase, lugares_libres: libres === undefined ? null : Number(libres) } : null;
}

// Una cancelación que hizo el gimnasio en su ventana se quita de «Mis clases».
export function cancelacionDeResultado(vista) {
  const texto = String(vista || "");
  if (!/"ok"\s*:\s*true/.test(texto) || !/"cancelado"\s*:\s*true/.test(texto)) return null;
  const folio = texto.match(/"folio"\s*:\s*"(GD-\d{6,10})"/)?.[1];
  return folio ? { folio } : null;
}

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
      if (detail.kind === "tool" && detail.phase === "end" && detail.tool === "website_apartar_clase") {
        const apartado = apartadoDeResultado(detail.resultPreview);
        if (apartado) App.page.registrarApartado(apartado);
      }
      if (detail.kind === "tool" && detail.phase === "end" && detail.tool === "website_cancelar_clase") {
        const cancelada = cancelacionDeResultado(detail.resultPreview);
        if (cancelada) App.page.quitarApartado(cancelada);
      }
    });
    engine.onActionConfirm = revisar;
    engine.onConsent = crearPermiso({
      privados: () => App.page.datosPrivados(),
      anotar: bitacora.anotar,
      segundosRestantes: () => Math.max(0, Math.floor((inicio + PLAZO_MS - Date.now()) / 1000)),
      // Con permiso, el gimnasio puede actualizar su espejo cuando se abra su ventana.
      alPermitir: () => App.puente?.asegurarEspejo(),
    });
    traducirRuntime(document.querySelector("#agent-app"), T.saludo);
    cuidarTarjetas(document.querySelector("#agent-app"));
    estado.textContent = T.estadoListo;
  } catch (error) {
    estado.textContent = T.estadoError;
    console.error("Assistant startup failed", error);
  }
}

// Con una tarjeta pendiente, lo que se escriba se suma a la consulta detenida y parece que el asistente no contesta.
function cuidarTarjetas(raiz) {
  let apagada = null;
  const revisar = () => {
    const pendiente = [...raiz.querySelectorAll("button")].some(
      (b) => !b.disabled && b.offsetParent !== null && (b.matches(".permiso button.si") || /^Abrir /.test(b.textContent.trim())),
    );
    const entrada = raiz.querySelector("input.ns-input");
    if (!entrada) return;
    if (pendiente && !apagada && !entrada.disabled) {
      apagada = entrada.placeholder;
      entrada.disabled = true;
      entrada.placeholder = T.respondeTarjeta;
    } else if (!pendiente && apagada !== null) {
      entrada.disabled = false;
      entrada.placeholder = apagada;
      apagada = null;
    }
  };
  new MutationObserver(revisar).observe(raiz, { childList: true, subtree: true, attributes: true, attributeFilter: ["class", "hidden", "disabled", "style"] });
}

if (typeof window !== "undefined") await arrancar();
