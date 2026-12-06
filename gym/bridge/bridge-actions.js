// Lo que este sitio comparte con otros sitios de agentes.
// - ver_clases: lectura abierta a cualquier sitio ("*", decisión del dueño). Devuelve solo
//   lo que muestra la página pública: día, hora, clase, minutos, capacidad y lugares libres.
// - apartar_clase, cancelar_clase y avisar_recepcion: escrituras solo para la app del socio. Se confirman
//   en una ventana de este sitio, que usa el mismo almacenamiento que la página del gym.
import { Gym } from "../gym.js";
import { Recepcion } from "../recepcion.js";
import { ListaRiesgo } from "../lista-riesgo.js";
import { detallesDeClase } from "../detalles.js";
import { T } from "../textos.js";
import { accionVerClases } from "../site-actions.js";
import { Autonomia, esDePersona } from "../autonomia.js";
import { almacenPropio, avisarEspejos, avisoEnVentana, pedirEnVentana } from "./ventana.js";

export const SITIO_SOCIO = "http://localhost:8101";
// Lecturas públicas: cualquier sitio. Escrituras y lecturas privadas: solo la app del socio.
export const LECTURA_PUBLICA = ["*"];
export const SITIOS_PERMITIDOS = [SITIO_SOCIO];

// Lo que la ventana del gimnasio hace con un pedido, según la regla del dueño (gym/autonomia.js).
// Lo lee del almacenamiento del gimnasio en cada pedido. Un botón de la app del socio es una persona:
// en rojo puede seguir, y siempre confirma. El asistente: en rojo se niega; en verde, si no es
// irreversible, se hace sin el clic de confirmar (la ventana ya la abrió la persona con «Abrir»).
export const VENTANA = { pedir: pedirEnVentana, aviso: avisoEnVentana };
const autonomiaPropia = () => new Autonomia({ almacen: almacenPropio() });

export function escrituraGobernada({ accion, contexto, autonomia = autonomiaPropia(), ventana = VENTANA, pedido }) {
  const decision = autonomia.decidir(accion);
  const persona = esDePersona(contexto);
  const caller = contexto?.callerOrigin;
  if (!decision.permitido && !persona) {
    ventana.aviso({ titulo: T.ventanaNegada, texto: decision.reason, caller });
    return { ok: false, reason: decision.reason };
  }
  if (!persona && !decision.confirmar) {
    const resultado = pedido.hacer();
    ventana.aviso({ titulo: resultado.ok ? T.ventanaListo : resultado.reason, texto: resultado.ok ? T.ventanaVerde : "", caller });
    return resultado.ok ? { ...resultado, sin_confirmar: true } : { ok: false, reason: resultado.reason };
  }
  return ventana.pedir({ ...pedido, caller });
}

export function accionApartarCompartida(crearGym = () => new Gym({ almacen: almacenPropio() }), opciones = {}) {
  return {
    name: "apartar_clase",
    description: "Reserve one spot in a gym class for the member. Pass clase and dia as the member said them (and hora if said), or the id from website_ver_clases. A window of the gym opens, where the member checks it and confirms; never ask for names or contact details. Returns a folio and the free spots left, or ok false with the gym's reason, such as the member cancelling.",
    effect: "irreversible",
    availability: "bridge",
    callerOrigins: SITIOS_PERMITIDOS,
    confirmsInWindow: true,
    inputSchema: {
      type: "object",
      additionalProperties: false,
      // La clase se resuelve con las reglas del sitio: si no hay una sola coincidencia, no se aparta nada.
      properties: {
        idClase: { type: "string", maxLength: 40, description: "Class id from website_ver_clases, if you have it." },
        clase: { type: "string", maxLength: 40, description: "Class name as the member said it, such as Yoga." },
        dia: { type: "string", maxLength: 20, description: "hoy, mañana, or a weekday in Spanish." },
        hora: { type: "string", maxLength: 12, description: "Only if the member said an hour, such as 19:30." },
      },
    },
    execute: (args, contexto) => {
      const gym = crearGym();
      avisarEspejos(gym.listaApartados());
      const revision = gym.revisarApartado(args);
      if (!revision.ok) return { ok: false, reason: revision.reason };
      return escrituraGobernada({ accion: "apartar_clase", contexto, ...opciones, pedido: {
        titulo: T.dialogoTitulo,
        explicacion: T.dialogoTexto,
        detalles: detallesDeClase(revision.clase),
        si: T.dialogoSi,
        hacer: () => {
          const recibo = gym.apartar({ idClase: revision.clase.id }); // exactamente la que se mostró
          avisarEspejos(gym.listaApartados());
          return recibo;
        },
      } });
    },
  };
}

export function accionCancelarCompartida(crearGym = () => new Gym({ almacen: almacenPropio() }), opciones = {}) {
  return {
    name: "cancelar_clase",
    description: "Cancel one class the member already reserved at the gym. Pass clase and dia as the member said them (and hora if said), or the folio. The gym looks only among the member's reserved classes: if not exactly one matches, nothing changes and the reason says why. A window of the gym opens, where the member confirms. Returns the freed class and the free spots, or ok false with the reason.",
    effect: "irreversible",
    availability: "bridge",
    callerOrigins: SITIOS_PERMITIDOS,
    confirmsInWindow: true,
    inputSchema: {
      type: "object",
      additionalProperties: false,
      properties: {
        idClase: { type: "string", maxLength: 40, description: "Folio such as GD-12011930, or class id, if you have it." },
        clase: { type: "string", maxLength: 40, description: "Class name as the member said it, such as Yoga." },
        dia: { type: "string", maxLength: 20, description: "hoy, mañana, or a weekday in Spanish." },
        hora: { type: "string", maxLength: 12, description: "Only if the member said an hour, such as 19:30." },
      },
    },
    execute: (args, contexto) => {
      const gym = crearGym();
      avisarEspejos(gym.listaApartados());
      const revision = gym.revisarCancelacion(args);
      if (!revision.ok) return { ok: false, reason: revision.reason };
      return escrituraGobernada({ accion: "cancelar_clase", contexto, ...opciones, pedido: {
        titulo: T.cancelarTitulo,
        explicacion: T.cancelarTexto,
        detalles: detallesDeClase(revision.clase),
        si: T.cancelarSi,
        hacer: () => {
          const recibo = gym.cancelar({ idClase: revision.clase.id }); // exactamente la que se mostró
          avisarEspejos(gym.listaApartados());
          return recibo;
        },
      } });
    },
  };
}

export function accionAvisarRecepcion(crear = () => new Recepcion({ almacen: almacenPropio() }), opciones = {}) {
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
      return escrituraGobernada({ accion: "avisar_recepcion", contexto, ...opciones, pedido: {
        titulo: T.recepcionVentanaTitulo,
        explicacion: T.recepcionVentanaTexto,
        detalles: { [T.rotuloDias]: args.diasSinVenir, [T.rotuloMotivo]: T.motivos[args.motivo] },
        si: T.recepcionVentanaSi,
        hacer: () => recepcion.agregarCaso(args),
      } });
    },
  };
}

// Lectura para la app del socio: los avisos que recepción aprobó para él. Solo id y texto.
export function accionAvisosParaSocio(crear = () => new ListaRiesgo({ almacen: almacenPropio() })) {
  return {
    name: "avisos_para_socio",
    description: "Read the notices the gym's reception approved for this member (id and text only). Changes nothing.",
    effect: "read",
    availability: "bridge",
    callerOrigins: SITIOS_PERMITIDOS,
    inputSchema: { type: "object", additionalProperties: false, properties: {} },
    execute: () => crear().avisosParaSocio(),
  };
}

export function registerActions(actions) {
  // En el marco del puente el almacenamiento es el del espejo: lo que la ventana del gym copió.
  actions.register(accionVerClases(() => ({ verClases: (a) => new Gym({ almacen: almacenPropio() }).verClasesPublicas(a) }), {
    availability: "bridge",
    callerOrigins: LECTURA_PUBLICA,
  }));
  actions.register(accionApartarCompartida());
  actions.register(accionCancelarCompartida());
  actions.register(accionAvisarRecepcion());
  actions.register(accionAvisosParaSocio());
}
