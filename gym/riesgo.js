// Lista semanal de riesgo de abandono. Todo lo de este archivo es DETERMINISTA: no usa el modelo.
// Los tres agentes (Vigía, Decisor y Redactor) llaman a estas funciones como herramientas;
// la IA solo reparte el trabajo y escribe el borrador del mensaje, que pasa por filtrarMensaje().
// Datos inventados. Nada de peso, medidas ni comida: el gimnasio no los tiene.

export const TOPE = 15;
export const UMBRALES = { alto: 80, medio: 45, bajo: 20 };
export const SEMANAS_RECIENTES = 2; // el patrón reciente son las últimas 2 semanas (14 días)
export const SEMANAS_PATRON = 6; // y se compara con SU PROPIO patrón de las semanas 3 a 8 (días 15 a 56)
export const ANTIGUEDAD_MINIMA = 42; // con menos días en el gimnasio no hay patrón propio que comparar
export const TOPE_SOCIO_NUEVO = 40; // un socio nuevo solo puede llegar a «bajo»
export const DIAS_ENTRE_CONTACTOS = 7; // máximo 1 contacto por semana por socio
export const SILENCIO_GYM = { desde: 21, hasta: 9 }; // el gimnasio no llama fuera de este horario

export const nivelDe = (riesgo) => (riesgo >= UMBRALES.alto ? "alto" : riesgo >= UMBRALES.medio ? "medio" : riesgo >= UMBRALES.bajo ? "bajo" : "ninguno");

export const RAZONES = {
  caida: (b, r) => `Últimas 2 semanas: ${r} visitas por semana; su ritmo normal: ${b}`,
  sin_venir: (d) => `Lleva ${d} días sin venir`,
  vence_pronto: (d) => (d <= 0 ? "Su membresía ya venció" : `Su membresía vence en ${d} días`),
  pago_tarde: (d) => `Su último pago llegó ${d} días tarde`,
  cobro_fallido: () => "Su último cobro falló",
  silenciosa: () => "Sigue pagando pero casi no viene (puede cancelar sin avisar)",
  nuevo: () => "Socio nuevo: aún no hay patrón propio con qué comparar",
  pausa: () => "Membresía en pausa: no se contacta",
};

const redondear = (n, d = 1) => Math.round(n * 10 ** d) / 10 ** d;

// Cuántas visitas hay entre dos días atrás (incluidos). dias_atras: 0 = hoy.
const entre = (visitas, desde, hasta) => visitas.filter((d) => d >= desde && d <= hasta).length;

// Riesgo 0-100 de UN socio. Compara sus últimas 2 semanas con su propio patrón de las semanas 3 a 8.
export function calcularRiesgo(socio) {
  const vacio = { id: socio.id, nombre: socio.nombre, riesgo: 0, nivel: "ninguno", razones: [], codigos: [], dias_sin_venir: null, cancelacion_silenciosa: false };
  const visitas = (socio.visitas || []).filter((d) => Number.isInteger(d) && d >= 0);
  const ultima = visitas.length ? Math.min(...visitas) : null;
  const diasSinVenir = ultima === null ? socio.antiguedad_dias : ultima;
  const base = { ...vacio, dias_sin_venir: diasSinVenir };
  if (socio.pausa) return { ...base, razones: [RAZONES.pausa()], codigos: ["pausa"] };

  const razones = [];
  const codigos = [];
  let puntos = 0;
  const nuevo = socio.antiguedad_dias < ANTIGUEDAD_MINIMA;

  // Asistencia: lo reciente contra SU patrón (visitas por semana).
  const reciente = entre(visitas, 0, SEMANAS_RECIENTES * 7 - 1) / SEMANAS_RECIENTES;
  const patron = entre(visitas, SEMANAS_RECIENTES * 7, (SEMANAS_RECIENTES + SEMANAS_PATRON) * 7 - 1) / SEMANAS_PATRON;
  let caida = 0;
  if (nuevo) {
    codigos.push("nuevo");
    razones.push(RAZONES.nuevo());
  } else if (patron >= 1) { // si casi nunca venía, no hay caída que medir: así es él
    caida = Math.max(0, Math.min(1, (patron - reciente) / patron));
    if (caida >= 0.25) {
      puntos += Math.round(caida * 60);
      codigos.push("caida");
      razones.push(RAZONES.caida(redondear(patron), redondear(reciente)));
    }
    if (diasSinVenir >= 14) {
      puntos += 10;
      codigos.push("sin_venir");
      razones.push(RAZONES.sin_venir(diasSinVenir));
    }
  }

  // Señales de pago.
  const pago = socio.pago || {};
  if (Number.isInteger(pago.vence_en_dias) && pago.vence_en_dias <= 7) {
    puntos += 10;
    codigos.push("vence_pronto");
    razones.push(RAZONES.vence_pronto(pago.vence_en_dias));
  }
  if (Number.isInteger(pago.tarde_dias) && pago.tarde_dias > 3) {
    puntos += 10;
    codigos.push("pago_tarde");
    razones.push(RAZONES.pago_tarde(pago.tarde_dias));
  }
  if (pago.cobro_fallido === true) {
    puntos += 20;
    codigos.push("cobro_fallido");
    razones.push(RAZONES.cobro_fallido());
  }

  // Cancelación silenciosa: sigue pagando bien y casi no viene.
  const pagaBien = pago.cobro_fallido !== true && !(pago.tarde_dias > 3);
  const silenciosa = !nuevo && patron >= 1 && caida >= 0.7 && pagaBien;
  if (silenciosa) {
    puntos += 15;
    codigos.push("silenciosa");
    razones.push(RAZONES.silenciosa());
  }

  if (nuevo) puntos = Math.min(puntos, TOPE_SOCIO_NUEVO);
  const riesgo = Math.max(0, Math.min(100, puntos));
  return { ...base, riesgo, nivel: nivelDe(riesgo), razones, codigos, cancelacion_silenciosa: silenciosa };
}

// Orden: más riesgo primero; si empatan, más días sin venir; si siguen empatados, por id. Siempre igual.
export function ordenar(evaluados) {
  return [...evaluados].sort((a, b) => b.riesgo - a.riesgo || (b.dias_sin_venir ?? 0) - (a.dias_sin_venir ?? 0) || a.id.localeCompare(b.id));
}

// VIGÍA. Devuelve el mensaje estructurado que recibe el Decisor. Solo entran a la lista los de nivel «bajo» o más.
export function vigia(socios, hoy) {
  const evaluados = socios.map((s) => ({ socio: s, r: calcularRiesgo(s) }));
  const enLista = ordenar(evaluados.map((e) => e.r).filter((r) => r.nivel !== "ninguno"));
  const items = enLista.slice(0, TOPE).map((r) => {
    const socio = socios.find((s) => s.id === r.id);
    return {
      id: r.id, nombre: r.nombre, riesgo: r.riesgo, nivel: r.nivel, razones: r.razones,
      dias_sin_venir: r.dias_sin_venir, cancelacion_silenciosa: r.cancelacion_silenciosa,
      app_vinculada: Boolean(socio.app_vinculada),
    };
  });
  return {
    version: 1,
    generado: fechaCorta(hoy),
    tope: TOPE,
    evaluados: socios.length,
    sin_riesgo: socios.length - enLista.length,
    omitidos_por_tope: Math.max(0, enLista.length - TOPE),
    items,
  };
}

// ---- Mensaje entre agentes: se valida, no se confía ---------------------------------------
const CAMPOS_ITEM = ["id", "nombre", "riesgo", "nivel", "razones", "dias_sin_venir", "cancelacion_silenciosa", "app_vinculada"];

export function validarListaVigia(entrada) {
  let lista = entrada;
  if (typeof entrada === "string") {
    try {
      lista = JSON.parse(entrada);
    } catch {
      return { ok: false, reason: "La lista del Vigía no es un JSON válido." };
    }
  }
  if (!lista || lista.version !== 1 || !Array.isArray(lista.items)) return { ok: false, reason: "La lista del Vigía no tiene el formato esperado (version 1 con items)." };
  if (lista.items.length > TOPE) return { ok: false, reason: `La lista trae más de ${TOPE} socios.` };
  const items = [];
  for (const item of lista.items) {
    if (!item || typeof item !== "object") return { ok: false, reason: "Un socio de la lista no es un objeto." };
    const extra = Object.keys(item).filter((k) => !CAMPOS_ITEM.includes(k));
    if (extra.length) return { ok: false, reason: `Campos no permitidos en la lista: ${extra.join(", ")}.` };
    const ok = typeof item.id === "string" && /^S-\d{2,3}$/.test(item.id) && typeof item.nombre === "string" && item.nombre.length <= 40
      && Number.isInteger(item.riesgo) && item.riesgo >= 0 && item.riesgo <= 100 && ["alto", "medio", "bajo"].includes(item.nivel)
      && Array.isArray(item.razones) && item.razones.every((r) => typeof r === "string" && r.length <= 160);
    if (!ok) return { ok: false, reason: `Datos inválidos para ${String(item.id).slice(0, 10)}.` };
    items.push({
      id: item.id, nombre: item.nombre, riesgo: item.riesgo, nivel: item.nivel, razones: item.razones.slice(0, 6),
      dias_sin_venir: Number.isInteger(item.dias_sin_venir) ? item.dias_sin_venir : null,
      cancelacion_silenciosa: item.cancelacion_silenciosa === true, app_vinculada: item.app_vinculada === true,
    });
  }
  return { ok: true, lista: { ...lista, items } };
}

// ---- Preferencias del socio: SOLO tres campos viajan entre sitios --------------------------
export const CAMPOS_PREFERENCIAS = ["avisos_activos", "canal_preferido", "horario_silencio"];

export function soloPermitidas(crudo) {
  if (!crudo || typeof crudo !== "object") return null;
  const { avisos_activos: a, canal_preferido: c, horario_silencio: h } = crudo;
  if (typeof a !== "boolean" || typeof h !== "boolean" || !["aviso", "llamada"].includes(c)) return null;
  return { avisos_activos: a, canal_preferido: c, horario_silencio: h };
}

export const enSilencioGym = (hora) => hora >= SILENCIO_GYM.desde || hora < SILENCIO_GYM.hasta;

// DECISOR. Reglas fijas: llamar, escribir o esperar, con la razón en una línea.
//   prefs: lo que contestó el sitio del socio (null = no se consultó o no hubo permiso)
//   diasDesdeContacto: null si nunca se le ha contactado
export function decidirContacto(item, { prefs = null, diasDesdeContacto = null, hora = 12 } = {}) {
  const espera = (razon) => ({ id: item.id, decision: "esperar", canal: null, razon, prefs });
  if (diasDesdeContacto !== null && diasDesdeContacto < DIAS_ENTRE_CONTACTOS) {
    return espera(`Ya se le contactó hace ${diasDesdeContacto} días: máximo 1 contacto por semana.`);
  }
  if (item.nivel === "bajo") return espera("Riesgo bajo: por ahora se vigila, no se contacta.");
  if (item.app_vinculada) {
    if (!prefs) return espera("No se pudo consultar sus preferencias al sitio del socio (sin permiso o sin respuesta): no se le contacta a ciegas.");
    if (!prefs.avisos_activos) return espera("Apagó sus avisos en su app: se respeta y no se le escribe ni se le llama.");
    if (prefs.horario_silencio) return espera("Ahora está en su horario de silencio: se reintenta fuera de él.");
  }
  const canal = item.app_vinculada ? prefs.canal_preferido : "llamada";
  if (canal === "llamada" && enSilencioGym(hora)) return espera("Fuera del horario de llamadas del gimnasio (9:00 a 21:00): se reintenta mañana.");
  if (canal === "llamada") return { id: item.id, decision: "llamar", canal, razon: `${item.nivel === "alto" ? "Riesgo alto" : "Riesgo medio"} y prefiere llamada: una persona de recepción lo llama.`, prefs };
  return { id: item.id, decision: "escribir", canal, razon: `${item.nivel === "alto" ? "Riesgo alto" : "Riesgo medio"} y acepta avisos en su app: se le escribe un mensaje amable.`, prefs };
}

// ---- REDACTOR: filtro determinista del mensaje ---------------------------------------------
export const MAX_MENSAJE = 280;
// Los patrones se prueban sobre el texto sin acentos y en minúsculas.
const ENLACE = /(https?:|www\.|\w\.(com|mx|org|net|io)\b|@\w|\/\/)/;
const sinAcentos = (t) => String(t).normalize("NFD").replace(/[̀-ͯ]/g, "").toLowerCase();
const MEDICO = /\b(medic\w*|doctor\w*|lesion\w*|dolor\w*|dieta\w*|medicina\w*|medicament\w*|suplement\w*|diagnostic\w*|receta\w*|enfermedad\w*|sintoma\w*|bajar de peso|perder peso|adelgaz\w*|calorias|kcal|proteina\w*|salud)\b/;
const PRESION = /\b(descuento\w*|promocion\w*|oferta\w*|gratis|regalo\w*|ultima oportunidad|ultimo dia|solo hoy|urgente\w*|ahora o nunca|no te lo pierdas|se acaba|pierdes? tu lugar|perderas|cancelaremos|sin falta)\b/;

export function filtrarMensaje(texto, hechos = {}) {
  const t = String(texto ?? "").trim();
  if (!t) return { ok: false, motivo: "vacio" };
  if (t.length > MAX_MENSAJE) return { ok: false, motivo: "largo" };
  const plano = sinAcentos(t);
  if (ENLACE.test(plano)) return { ok: false, motivo: "enlace" };
  if (MEDICO.test(plano)) return { ok: false, motivo: "medico" };
  if (PRESION.test(plano)) return { ok: false, motivo: "presion" };
  const permitidos = new Set(Object.values(hechos).filter((v) => Number.isInteger(v)).map(String));
  for (const numero of t.match(/\d+/g) || []) {
    if (!permitidos.has(numero)) return { ok: false, motivo: "cifra" };
  }
  if (/(.)\1{4,}|[!¡]{2,}/.test(t)) return { ok: false, motivo: "tono" };
  return { ok: true };
}

export const MOTIVOS_FILTRO = {
  vacio: "el mensaje está vacío",
  largo: `pasa de ${MAX_MENSAJE} caracteres`,
  enlace: "trae un enlace o una dirección",
  medico: "toca temas de salud o consejos médicos",
  presion: "mete presión, descuentos o urgencia",
  cifra: "trae una cifra que no está en los hechos",
  tono: "usa un tono exagerado",
};

export function plantilla({ nombre, dias_sin_venir: dias }) {
  const primero = String(nombre).split(" ")[0];
  const cuando = Number.isInteger(dias) && dias > 0 ? `Hace ${dias} días que no te vemos por el gimnasio` : "Hace tiempo que no te vemos por el gimnasio";
  return `Hola ${primero}, ${cuando.toLowerCase()} y quisimos saludarte. Tu lugar sigue aquí cuando tú quieras volver. Si prefieres otro horario o que no te escribamos, solo dínoslo.`;
}

// Devuelve el mensaje final y de dónde salió. Si el borrador del agente no pasa el filtro, se usa la plantilla.
export function redactarMensaje(item, borrador) {
  const hechos = { dias_sin_venir: item.dias_sin_venir };
  if (borrador !== undefined && borrador !== null && String(borrador).trim() !== "") {
    const r = filtrarMensaje(borrador, hechos);
    if (r.ok) return { texto: String(borrador).trim(), origen: "agente", filtro: r };
    return { texto: plantilla(item), origen: "plantilla", filtro: r };
  }
  return { texto: plantilla(item), origen: "plantilla", filtro: { ok: true } };
}

// ---- Datos de ejemplo: 12 socios inventados, fechas relativas a hoy, siempre iguales --------
// semanas: visitas por semana, de la más reciente (índice 0) a la más antigua.
const MESES = ["ene", "feb", "mar", "abr", "may", "jun", "jul", "ago", "sep", "oct", "nov", "dic"];
export const fechaCorta = (f) => `${f.getDate()} ${MESES[f.getMonth()]} ${f.getFullYear()}`;

function visitasDe(semanas) {
  const dias = [];
  semanas.forEach((n, semana) => {
    for (let i = 0; i < n; i += 1) dias.push(semana * 7 + 1 + Math.floor((i * 7) / n));
  });
  return dias;
}

const DEFINICION = [
  // id, nombre, antigüedad, visitas/semana (8 semanas), pago, app, pausa, contacto
  ["S-01", "Socio de la demo", 400, [0, 0, 3, 3, 4, 3, 3, 4], {}, true],
  ["S-02", "Luis Pérez", 300, [0, 1, 3, 3, 3, 4, 3, 3], { tarde_dias: 6, vence_en_dias: 5 }, false],
  ["S-03", "Carla Mendoza", 500, [1, 1, 3, 4, 3, 3, 4, 3], { tarde_dias: 5 }, false],
  ["S-04", "Diego Salas", 220, [1, 1, 3, 3, 4, 3, 3, 3], { vence_en_dias: 6 }, false],
  ["S-05", "Sofía Ibarra", 150, [2, 1, 4, 3, 3, 3, 4, 3], { vence_en_dias: 4 }, false],
  ["S-06", "Hugo Ramos", 365, [2, 2, 3, 3, 3, 3, 3, 3], { cobro_fallido: true }, false],
  ["S-07", "Valeria Cruz", 280, [2, 2, 3, 3, 3, 3, 4, 3], {}, false],
  ["S-08", "Andrés Lara", 90, [3, 2, 3, 3, 3, 3, 3, 3], {}, false],
  ["S-09", "Paola Núñez", 20, [0, 1, 0, 0, 0, 0, 0, 0], { cobro_fallido: true, tarde_dias: 4 }, true],
  ["S-10", "Iván Soto", 700, [0, 0, 0, 0, 0, 0, 0, 0], {}, false, true],
  ["S-11", "Renata Vega", 330, [3, 3, 3, 3, 3, 3, 3, 3], {}, false],
  ["S-12", "Tomás Ortega", 410, [0, 0, 3, 3, 3, 3, 3, 3], { tarde_dias: 7 }, false, false, 3],
];

export function sociosDeEjemplo() {
  return DEFINICION.map(([id, nombre, antiguedad, semanas, pago, app, pausa = false, contacto = null]) => ({
    id, nombre, antiguedad_dias: antiguedad, visitas: visitasDe(semanas), pago, app_vinculada: app, pausa,
    ultimo_contacto_dias_atras: contacto,
  }));
}
