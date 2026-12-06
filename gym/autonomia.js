// Límites de autonomía que fija el dueño, por acción del asistente:
//   verde    = el asistente lo hace solo (lo irreversible lo sigue confirmando la persona)
//   amarillo = el asistente lo propone y la persona confirma
//   rojo     = solo una persona; el asistente se niega y explica por qué
// Se guarda en el almacenamiento del gimnasio, así que lo leen igual la página, su asistente
// y la ventana del gimnasio que abre la app del socio. Se vuelve a leer en cada decisión.
// La lectura pública de clases no está aquí: es lo mismo que muestra la página a cualquiera.
import { T } from "./textos.js";

export const CLAVE_AUTONOMIA = "gimnasio-demo.autonomia";
export const NIVELES = ["verde", "amarillo", "rojo"];
export const ACCIONES = {
  apartar_clase: { irreversible: false, base: "amarillo" },
  cancelar_clase: { irreversible: true, base: "amarillo" },
  avisar_recepcion: { irreversible: false, base: "amarillo" },
  ver_bandeja: { irreversible: false, base: "verde" },
  // Preparar avisos de riesgo es lo que hace el asistente; ENVIAR lo hace siempre una persona (es irreversible).
  enviar_aviso_riesgo: { irreversible: true, base: "amarillo" },
};

// Los botones de la app del socio mandan pedidos con este prefijo (socio/puente-gym.js).
// El modelo solo elige los argumentos, nunca el id del pedido: el runtime pone uno al azar.
export const PREFIJO_PERSONA = "socio-";
export const esDePersona = (contexto) => String(contexto?.requestId || "").startsWith(PREFIJO_PERSONA);

export class Autonomia {
  constructor({ almacen = null } = {}) {
    this.almacen = almacen;
    this.memoria = {};
  }

  #leer() {
    try {
      const guardado = JSON.parse(this.almacen?.getItem(CLAVE_AUTONOMIA) || "null");
      if (guardado && typeof guardado === "object") return guardado;
    } catch {
      // Datos dañados: se usan los valores base.
    }
    return this.memoria;
  }

  nivel(accion) {
    const regla = ACCIONES[accion];
    if (!regla) return "rojo"; // una acción que el panel no conoce no se hace sola
    const guardado = this.#leer()[accion];
    return NIVELES.includes(guardado) ? guardado : regla.base;
  }

  todas() {
    return Object.fromEntries(Object.keys(ACCIONES).map((a) => [a, this.nivel(a)]));
  }

  cambiar(accion, nivel) {
    if (!ACCIONES[accion] || !NIVELES.includes(nivel)) return { ok: false, reason: T.autonomiaInvalida };
    const niveles = { ...this.todas(), [accion]: nivel };
    this.memoria = niveles;
    try {
      this.almacen?.setItem(CLAVE_AUTONOMIA, JSON.stringify(niveles));
    } catch {
      // Sin almacenamiento, el cambio dura mientras la pestaña siga abierta.
    }
    return { ok: true, niveles };
  }

  // Qué hacer con un pedido del asistente: negarse, hacerlo solo o pedir confirmación.
  decidir(accion) {
    const nivel = this.nivel(accion);
    if (nivel === "rojo") return { permitido: false, confirmar: false, nivel, reason: T.autonomiaRoja(T.accionesPanel[accion] || accion) };
    const confirmar = nivel === "amarillo" || ACCIONES[accion].irreversible;
    return { permitido: true, confirmar, nivel };
  }
}
