// Lo que este sitio comparte con otros sitios de agentes.
// - ver_clases: lectura abierta a cualquier sitio ("*", decisión del dueño). Devuelve solo
//   lo que muestra la página pública: día, hora, clase, minutos, cupo y lugares libres.
// - apartar_clase y avisar_recepcion: escrituras solo para la app del socio. Se confirman
//   en una ventana de este sitio, que usa el mismo almacenamiento que la página del gym.
import { Gym } from "../gym.js";
import { Recepcion } from "../recepcion.js";
import { detallesDeClase } from "../detalles.js";
import { T } from "../textos.js";
import { accionVerClases } from "../site-actions.js";
import { almacenPropio, avisarEspejos, pedirEnVentana } from "./ventana.js";

export const SITIO_SOCIO = "http://localhost:8101";
// Lecturas públicas: cualquier sitio. Escrituras y lecturas privadas: solo la app del socio.
export const LECTURA_PUBLICA = ["*"];
export const SITIOS_PERMITIDOS = [SITIO_SOCIO];

export function accionApartarCompartida(crearGym = () => new Gym({ almacen: almacenPropio() })) {
  return {
    name: "apartar_clase",
    description: "Reserve one spot in a gym class for the member. Call website_ver_clases first and use its id. A window of the gym opens, where the member checks it and confirms; never ask for names or contact details. Returns a folio and the free spots left, or ok false with the gym's reason, such as the member cancelling.",
    effect: "irreversible",
    availability: "bridge",
    callerOrigins: SITIOS_PERMITIDOS,
    confirmsInWindow: true,
    inputSchema: {
      type: "object",
      additionalProperties: false,
      required: ["idClase"],
      properties: {
        // Solo ids reales: el modelo no puede inventar una clase.
        idClase: { type: "string", enum: crearGym().idsDisponibles(), description: "Class id from website_ver_clases." },
      },
    },
    execute: (args, contexto) => {
      const gym = crearGym();
      avisarEspejos(gym.listaApartados());
      const revision = gym.revisarApartado(args);
      if (!revision.ok) return { ok: false, reason: revision.reason };
      return pedirEnVentana({
        titulo: T.dialogoTitulo,
        explicacion: T.dialogoTexto,
        detalles: detallesDeClase(revision.clase),
        si: T.dialogoSi,
        caller: contexto?.callerOrigin,
        hacer: () => {
          const recibo = gym.apartar(args);
          avisarEspejos(gym.listaApartados());
          return recibo;
        },
      });
    },
  };
}

export function accionAvisarRecepcion(crear = () => new Recepcion({ almacen: almacenPropio() })) {
  return {
    name: "avisar_recepcion",
    description: "Leave a follow-up case in the gym's reception inbox so a person contacts the member. Only the number of days without coming and the reason. A window of the gym opens to confirm.",
    effect: "write",
    availability: "bridge",
    callerOrigins: SITIOS_PERMITIDOS,
    confirmsInWindow: true,
    inputSchema: {
      type: "object",
      additionalProperties: false,
      required: ["diasSinVenir", "motivo"],
      properties: {
        diasSinVenir: { type: "integer", minimum: 1, maximum: 365 },
        motivo: { type: "string", enum: ["sin_respuesta", "pidio_llamada"] },
      },
    },
    execute: (args, contexto) => {
      const recepcion = crear();
      const revision = recepcion.revisarCaso(args);
      if (!revision.ok) return { ok: false, reason: revision.reason };
      return pedirEnVentana({
        titulo: T.recepcionVentanaTitulo,
        explicacion: T.recepcionVentanaTexto,
        detalles: { [T.rotuloDias]: args.diasSinVenir, [T.rotuloMotivo]: T.motivos[args.motivo] },
        si: T.recepcionVentanaSi,
        caller: contexto?.callerOrigin,
        hacer: () => recepcion.agregarCaso(args),
      });
    },
  };
}

export function registerActions(actions) {
  // En el marco del puente el almacenamiento es el del espejo: lo que la ventana del gym copió.
  actions.register(accionVerClases(() => ({ verClases: (a) => new Gym({ almacen: almacenPropio() }).verClasesPublicas(a) }), {
    availability: "bridge",
    callerOrigins: LECTURA_PUBLICA,
  }));
  actions.register(accionApartarCompartida());
  actions.register(accionAvisarRecepcion());
}
