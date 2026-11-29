// Bandeja de recepción: casos de socios que no respondieron al seguimiento.
// Solo guarda lo que el gimnasio ya sabe (días sin venir y qué pasó con la llamada).
// Nunca peso, grasa ni comida.
import { T } from "./textos.js";

export const CLAVE_BANDEJA = "gimnasio-demo.recepcion";
const MOTIVOS = ["sin_respuesta", "pidio_llamada"];

export class Recepcion {
  constructor({ almacen = null, ahora = () => new Date() } = {}) {
    this.almacen = almacen;
    this.ahora = ahora;
    this.casos = this.#leer();
  }

  recargar() {
    this.casos = this.#leer();
  }

  // Revisión sin cambios: la usan la ventana del gimnasio y agregarCaso().
  revisarCaso({ diasSinVenir, motivo } = {}) {
    const dias = Number(diasSinVenir);
    if (!Number.isInteger(dias) || dias < 1 || dias > 365) return { ok: false, reason: T.errorDias, field: "diasSinVenir" };
    if (!MOTIVOS.includes(motivo)) return { ok: false, reason: T.errorMotivo, field: "motivo" };
    if (this.casos.some((c) => c.estado === "pendiente")) return { ok: false, reason: T.errorCasoAbierto };
    return { ok: true, caso: { diasSinVenir: dias, motivo } };
  }

  agregarCaso(args = {}) {
    const revision = this.revisarCaso(args);
    if (!revision.ok) return revision;
    const numero = Math.max(0, ...this.casos.map((c) => c.numero)) + 1;
    const caso = { numero, ...revision.caso, socio: T.socioDemo, estado: "pendiente", fecha: this.ahora().toISOString() };
    this.casos = [...this.casos, caso].slice(-50);
    this.#guardar();
    return { ok: true, referencia: `REC-${numero}`, resumen: T.casoResumen(caso) };
  }

  // Lo hace una persona de recepción desde la página: ningún asistente puede cerrarlo.
  marcarAtendido({ numero } = {}) {
    const caso = this.casos.find((c) => c.numero === numero);
    if (!caso) return { ok: false, reason: T.errorNoCaso };
    caso.estado = "atendido";
    this.#guardar();
    return { ok: true };
  }

  verBandeja() {
    return {
      ok: true,
      casos: this.casos.map((c) => ({ referencia: `REC-${c.numero}`, socio: c.socio, dias_sin_venir: c.diasSinVenir, motivo: T.motivos[c.motivo], estado: c.estado })),
    };
  }

  #leer() {
    try {
      const guardado = JSON.parse(this.almacen?.getItem(CLAVE_BANDEJA) || "[]");
      return Array.isArray(guardado) ? guardado.filter((c) => c && Number.isInteger(c.numero)) : [];
    } catch {
      return [];
    }
  }

  #guardar() {
    try {
      this.almacen?.setItem(CLAVE_BANDEJA, JSON.stringify(this.casos));
    } catch {
      // Sin almacenamiento, el caso dura mientras la ventana siga abierta.
    }
  }
}
