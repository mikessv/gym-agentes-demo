// Monta el asistente dentro de la página. Si no carga, la página sigue funcionando.
import { App } from "./app.js";
import { Dialogo } from "./site-actions.js";
import { traducirRuntime } from "./idioma-runtime.js";
import { detallesDeClase } from "./detalles.js";
import { T } from "./textos.js";

export class AssistantMount {
  static DIALOGS = {
    apartar_clase: { title: T.dialogoTitulo, sentence: T.dialogoTexto, confirm: T.dialogoSi, decline: T.dialogoNo },
    cancelar_clase: { title: T.cancelarTitulo, sentence: T.cancelarTexto, confirm: T.cancelarSi, decline: T.cancelarNo },
  };

  static reviewDetails(action, args) {
    if (!Object.hasOwn(AssistantMount.DIALOGS, action)) return {};
    const revision = action === "cancelar_clase" ? App.page.revisarCancelacion(args) : App.page.revisarApartado(args);
    return revision.ok ? detallesDeClase(revision.clase) : { refusal: revision.reason };
  }

  static async review(items) {
    const origen = new URL(document.URL).origin;
    const propia = (item) => item.origin === origen && Object.hasOwn(AssistantMount.DIALOGS, item.action);
    if (items.length > 1 && items.some(propia)) {
      throw new Error("Nothing ran. Each reservation needs its own confirmation: ask for one at a time.");
    }
    if (items.length !== 1 || !propia(items[0])) return AssistantMount.defaultReview(items);
    // Regla del dueño. En rojo no se muestra diálogo: la acción misma se niega y dice por qué.
    // En verde, lo reversible pasa sin diálogo; lo irreversible siempre lo confirma la persona.
    const decision = App.autonomia.decidir(items[0].action);
    if (!decision.permitido || !decision.confirmar) return true;
    const detalles = AssistantMount.reviewDetails(items[0].action, items[0].arguments);
    if (detalles.refusal) throw new Error(detalles.refusal);
    const palabras = AssistantMount.DIALOGS[items[0].action];
    return Dialogo.preguntar({
      titulo: palabras.title, texto: palabras.sentence, si: palabras.confirm, no: palabras.decline, detalles,
    });
  }

  static async start() {
    const estado = document.querySelector("#assistant-status");
    const base = new URL("./", import.meta.url).href;
    try {
      // El runtime se carga aquí para que un fallo también se avise en la página.
      const { boot } = await import("./runtime/index.js");
      const { engine } = await boot("#agent-app", {
        originUrl: base,
        sandboxWorkerUrl: new URL("runtime/sandbox-worker.js", base).href,
      });
      AssistantMount.defaultReview = engine.onActionConfirm;
      engine.onActionConfirm = AssistantMount.review;
      traducirRuntime(document.querySelector("#agent-app"), T.saludo);
      estado.textContent = T.estadoListo;
      return engine;
    } catch (error) {
      estado.textContent = T.estadoError;
      console.error("Assistant startup failed", error);
      return null;
    }
  }
}

if (typeof window !== "undefined") {
  await AssistantMount.start();
}
