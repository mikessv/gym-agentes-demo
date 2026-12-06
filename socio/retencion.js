// Reglas de retención y de avisos. Funciones puras: no usan el modelo ni la página.
// Escalera si el socio no va: día 2 aviso, día 3 segundo aviso con propuesta de clase,
// día 5 llamada simulada de la IA y, si no contesta, recepción del gimnasio.
// Si aparta o asiste, la escalera vuelve a cero.

export const PREFS_BASE = Object.freeze({
  avisosRegreso: true,
  canalPreferido: "aviso", // cómo prefiere que lo busque el gimnasio: aviso o llamada
  silencioDesde: 22,
  silencioHasta: 7,
  recordarComida: false,
  resumenDia: false,
});

export const ESTADO_BASE = Object.freeze({
  dia: 0,
  hora: 10,
  ultimaActividad: 0,
  entregados: [],
  llamada: null,
  recepcion: null,
});

const HORA_COMIDA = 14;
const HORA_RESUMEN = 7;

export function enSilencio(hora, { silencioDesde, silencioHasta }) {
  if (silencioDesde === silencioHasta) return false;
  if (silencioDesde > silencioHasta) return hora >= silencioDesde || hora < silencioHasta;
  return hora >= silencioDesde && hora < silencioHasta;
}

export function pasoEscalera(diasSinVenir) {
  if (diasSinVenir === 2) return "aviso1";
  if (diasSinVenir === 3) return "aviso2";
  if (diasSinVenir === 5) return "llamada";
  return null;
}

// Qué avisos tocan ahora y cuáles se retienen, con su motivo.
export function evaluarAvisos(estado, prefs = PREFS_BASE) {
  const { dia, hora, ultimaActividad, entregados } = estado;
  const hechos = new Set(entregados);
  const entregar = [];
  const retenidos = [];
  const silencio = enSilencio(hora, prefs);
  const paso = pasoEscalera(dia - ultimaActividad);
  if (paso) {
    const yaHoy = entregados.some((clave) => clave.startsWith(`${dia}:regreso:`));
    if (!prefs.avisosRegreso) retenidos.push({ tipo: paso, motivo: "apagado" });
    else if (yaHoy) {
      if (!hechos.has(`${dia}:regreso:${paso}`)) retenidos.push({ tipo: paso, motivo: "maximo" });
    } else if (silencio) retenidos.push({ tipo: paso, motivo: "silencio" });
    else entregar.push({ tipo: paso, clave: `${dia}:regreso:${paso}` });
  }
  const opcionales = [
    ["comida", prefs.recordarComida, hora >= HORA_COMIDA],
    ["resumen", prefs.resumenDia, hora >= HORA_RESUMEN],
  ];
  for (const [tipo, encendido, esHora] of opcionales) {
    const clave = `${dia}:${tipo}`;
    if (!encendido || !esHora || hechos.has(clave)) continue;
    if (silencio) retenidos.push({ tipo, motivo: "silencio" });
    else entregar.push({ tipo, clave });
  }
  return { entregar, retenidos };
}

// Marca como entregados los avisos. La llamada deja el teléfono sonando.
export function registrarEntrega(estado, avisos) {
  const llamada = avisos.some((a) => a.tipo === "llamada") ? "sonando" : estado.llamada;
  return { ...estado, entregados: [...estado.entregados, ...avisos.map((a) => a.clave)].slice(-60), llamada };
}

// Avanzar el reloj simulado. Una llamada que siguió sonando cuenta como sin respuesta.
export function avanzarDia(estado) {
  return { ...estado, dia: estado.dia + 1, llamada: estado.llamada === "sonando" ? "sin_respuesta" : estado.llamada };
}

export function cambiarHora(estado, hora) {
  const h = Number(hora);
  if (!Number.isInteger(h) || h < 0 || h > 23) return estado;
  return { ...estado, hora: h };
}

export function contestarLlamada(estado, contesto) {
  if (estado.llamada !== "sonando") return estado;
  return { ...estado, llamada: contesto ? "contestada" : "sin_respuesta" };
}

// Pasa a recepción solo si no contestó, aún no se pasó y el socio no apagó los avisos.
export function debeIrARecepcion(estado, prefs = PREFS_BASE) {
  return estado.llamada === "sin_respuesta" && !estado.recepcion && prefs.avisosRegreso;
}

export function marcarRecepcion(estado, referencia) {
  return { ...estado, recepcion: referencia };
}

// Apartar o asistir reinicia la escalera.
export function reiniciarEscalera(estado) {
  return { ...estado, ultimaActividad: estado.dia, llamada: null, recepcion: null };
}

export function diasSinVenir(estado) {
  return estado.dia - estado.ultimaActividad;
}

// La clase que propone el segundo aviso: la primera con lugar.
export function elegirPropuesta(clases = []) {
  return clases.find((c) => Number(c.lugares_libres) > 0) || null;
}
