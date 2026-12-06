// Reglas de la app del socio. Los botones y los asistentes llaman a estas mismas funciones.
import { calculoOrientativo } from "./calculo.js";
import { COMIDAS, GIMNASIO, MEDIDAS, RUTINA } from "./datos.js";
import * as R from "./retencion.js";
import { T } from "./textos.js";

const CLAVE = "gimnasio-demo.socio";
const copia = (dato) => JSON.parse(JSON.stringify(dato));
const FOLIO = /^GD-\d{6,10}$/;
const sinAcentos = (t) => String(t ?? "").normalize("NFD").replace(/[\u0300-\u036f]/g, "").toLowerCase().trim();

export class Socio {
  constructor({ almacen = null, ahora = () => new Date() } = {}) {
    this.almacen = almacen;
    this.ahora = ahora;
    this.estado = this.#leer();
    this.avisos = [];
    this.ultimoCalculo = null;
    this.ultimosRetenidos = [];
  }

  suscribir(aviso) {
    this.avisos.push(aviso);
  }

  #fecha() {
    const f = this.ahora();
    return {
      clave: `${f.getFullYear()}-${f.getMonth() + 1}-${f.getDate()}`,
      corta: `${T.dias[f.getDay()]} ${f.getDate()} ${T.meses[f.getMonth()]}`,
      dia: f.getDay(),
    };
  }

  #texto(valor, maximo) {
    const t = String(valor ?? "").trim();
    return t && t.length <= maximo ? t : null;
  }

  // ---- Rutina de hoy -------------------------------------------------------------
  verRutina() {
    const { clave, corta, dia } = this.#fecha();
    const hechos = this.estado.hechos[clave] || [];
    const rutina = this.estado.rutina[dia];
    return {
      ok: true,
      hoy: corta,
      rutina: rutina.nombre,
      ejercicios: rutina.ejercicios.map((e) => ({ id: e.id, nombre: e.nombre, series: e.series, hecho: hechos.includes(e.id) })),
      gimnasio: { nombre: GIMNASIO.nombre, pagina: GIMNASIO.pagina },
    };
  }

  ejercicioDeHoy(idEjercicio) {
    return this.estado.rutina[this.#fecha().dia].ejercicios.find((e) => e.id === idEjercicio) || null;
  }

  marcarEjercicio({ idEjercicio, hecho } = {}) {
    const { clave } = this.#fecha();
    if (!this.ejercicioDeHoy(idEjercicio)) return { ok: false, reason: T.errorEjercicio, field: "idEjercicio" };
    const hechos = new Set(this.estado.hechos[clave] || []);
    if (hecho) hechos.add(idEjercicio);
    else hechos.delete(idEjercicio);
    this.estado.hechos = { [clave]: [...hechos] };
    this.#guardar();
    return this.verRutina();
  }

  agregarEjercicio({ nombre, series } = {}) {
    const lista = this.estado.rutina[this.#fecha().dia].ejercicios;
    if (lista.length >= 10) return { ok: false, reason: T.errorMaximoEjercicios };
    const n = this.#texto(nombre, 60);
    const se = this.#texto(series, 30);
    if (!n || !se) return { ok: false, reason: T.errorEjercicioTexto, field: "nombre" };
    let numero = lista.length + 1;
    while (lista.some((e) => e.id === `e${numero}`)) numero += 1;
    lista.push({ id: `e${numero}`, nombre: n, series: se });
    this.#guardar();
    return this.verRutina();
  }

  cambiarEjercicio({ idEjercicio, ejercicio: actual, nombre, series } = {}) {
    // por id o, si el asistente no lo tiene, por el nombre que tiene hoy
    const porNombre = actual ? this.verRutina().ejercicios.filter((e) => sinAcentos(e.nombre).includes(sinAcentos(actual))) : [];
    const ejercicio = this.ejercicioDeHoy(idEjercicio) || (porNombre.length === 1 ? this.ejercicioDeHoy(porNombre[0].id) : null);
    if (!ejercicio) return { ok: false, reason: T.errorEjercicio, field: "idEjercicio" };
    const n = nombre === undefined ? ejercicio.nombre : this.#texto(nombre, 60);
    const se = series === undefined ? ejercicio.series : this.#texto(series, 30);
    if (!n || !se) return { ok: false, reason: T.errorEjercicioTexto, field: "nombre" };
    Object.assign(ejercicio, { nombre: n, series: se });
    this.#guardar();
    return this.verRutina();
  }

  // Irreversible: la página y el asistente piden confirmación antes de llamarla.
  quitarEjercicio({ idEjercicio } = {}) {
    const rutina = this.estado.rutina[this.#fecha().dia];
    if (!rutina.ejercicios.some((e) => e.id === idEjercicio)) return { ok: false, reason: T.errorEjercicio, field: "idEjercicio" };
    rutina.ejercicios = rutina.ejercicios.filter((e) => e.id !== idEjercicio);
    this.#guardar();
    return this.verRutina();
  }

  // ---- Comida -------------------------------------------------------------------
  comida(id) {
    return this.estado.comidas.find((c) => c.id === id) || null;
  }

  verDieta() {
    const comidas = copia(this.estado.comidas);
    // renglones «momento: qué» para que el asistente no confunda una comida con otra
    return { ok: true, hoy: this.#fecha().corta, resumen: comidas.map((c) => `${c.momento}: ${c.texto}`).join(". "), comidas };
  }

  #limpiarComida(momento, texto) {
    const m = this.#texto(momento, 30);
    const t = this.#texto(texto, 120);
    return m && t ? { momento: m, texto: t } : null;
  }

  guardarComida({ id, momento, texto } = {}) {
    const comida = this.comida(id);
    if (!comida) return { ok: false, reason: T.errorNoComida, field: "id" };
    const limpia = this.#limpiarComida(momento ?? comida.momento, texto ?? comida.texto);
    if (!limpia) return { ok: false, reason: T.errorComida, field: "texto" };
    Object.assign(comida, limpia);
    this.#guardar();
    return this.verDieta();
  }

  // Para el asistente: identifica la comida por id o, si no lo tiene (o manda uno que no existe), por su momento.
  cambiarComida({ id, momento, texto } = {}) {
    if (this.comida(Number(id))) return this.guardarComida({ id: Number(id), texto });
    const buscado = sinAcentos(momento || "");
    const coincide = this.estado.comidas.filter((c) => sinAcentos(c.momento) === buscado);
    if (coincide.length !== 1) {
      const hay = this.estado.comidas.map((c) => c.momento).join(", ");
      return { ok: false, reason: `${T.errorNoComida} ${T.comidasQueHay(hay)}`, field: "momento" };
    }
    return this.guardarComida({ id: coincide[0].id, texto });
  }

  agregarComida({ momento, texto } = {}) {
    if (this.estado.comidas.length >= 8) return { ok: false, reason: T.errorMaximo };
    const limpia = this.#limpiarComida(momento, texto);
    if (!limpia) return { ok: false, reason: T.errorComida, field: "texto" };
    const id = Math.max(0, ...this.estado.comidas.map((c) => c.id)) + 1;
    this.estado.comidas.push({ id, ...limpia });
    this.#guardar();
    return this.verDieta();
  }

  // Irreversible: con confirmación.
  quitarComida({ id } = {}) {
    if (!this.comida(id)) return { ok: false, reason: T.errorNoComida, field: "id" };
    this.estado.comidas = this.estado.comidas.filter((c) => c.id !== id);
    this.#guardar();
    return this.verDieta();
  }

  // ---- Medidas y cálculo orientativo (privados) ----------------------------------
  verMedidas() {
    return { ...this.estado.medidas };
  }

  guardarMedidas(datos = {}) {
    const p = Number(datos.peso);
    const g = Number(datos.grasa);
    if (!(p >= 30 && p <= 300)) return { ok: false, reason: T.errorPeso, field: "peso" };
    if (!(g >= 3 && g <= 70)) return { ok: false, reason: T.errorGrasa, field: "grasa" };
    const numero = (v) => (v === "" || v === undefined || v === null || !Number.isFinite(Number(v)) ? null : Number(v));
    const elegir = (v, opciones) => (opciones.includes(v) ? v : null);
    this.estado.medidas = {
      peso: p,
      grasa: g,
      altura: numero(datos.altura),
      cintura: numero(datos.cintura),
      cuello: numero(datos.cuello),
      cadera: numero(datos.cadera),
      edad: numero(datos.edad),
      sexo: elegir(datos.sexo, ["hombre", "mujer"]),
      actividad: elegir(datos.actividad, ["baja", "ligera", "media", "alta"]),
      objetivo: elegir(datos.objetivo, ["bajar", "mantener", "subir"]),
    };
    this.#guardar();
    return { ok: true, ...this.verMedidas() };
  }

  // El resultado se queda en esta página.
  calcular() {
    this.ultimoCalculo = calculoOrientativo(this.estado.medidas);
    for (const aviso of this.avisos) aviso();
    return this.ultimoCalculo;
  }

  // Lo que recibe el asistente: si se mostró o qué falta, nunca las cifras.
  calcularParaAsistente() {
    const r = this.calcular();
    return r.ok
      ? { ok: true, mostrado: true, nota: T.calculoParaAsistente }
      : { ok: false, reason: T.calculoFaltan(r.faltan.map((f) => T.campos[f] || f).join(", ")) };
  }

  // Lo que nunca debe viajar a otro sitio. Lo usa el filtro de privacidad antes de cada consulta.
  datosPrivados() {
    const m = this.estado.medidas;
    return {
      numeros: [m.peso, m.grasa, m.altura, m.cintura, m.cuello, m.cadera].filter((n) => n !== null && n !== undefined),
      textos: this.estado.comidas.map((c) => `${c.momento} ${c.texto}`),
    };
  }

  // ---- Clases apartadas en el gimnasio (solo lo que devolvió el gym) -------------
  registrarApartado({ folio, idClase, clase, lugares_libres } = {}) {
    if (typeof folio !== "string" || !FOLIO.test(folio) || typeof clase !== "string") return { ok: false };
    if (!this.estado.misClases.some((c) => c.folio === folio)) {
      const libres = Number.isFinite(lugares_libres) ? lugares_libres : null;
      this.estado.misClases = [...this.estado.misClases, { folio, idClase: String(idClase || ""), clase: clase.slice(0, 80), lugares_libres: libres }].slice(-20);
    }
    this.estado.retencion = R.reiniciarEscalera(this.estado.retencion);
    this.#guardar();
    return { ok: true };
  }

  // El gimnasio confirmó la cancelación: se quita de «Mis clases». Solo con el folio que devolvió el gym.
  quitarApartado({ folio } = {}) {
    if (typeof folio !== "string" || !FOLIO.test(folio)) return { ok: false };
    const antes = this.estado.misClases.length;
    this.estado.misClases = this.estado.misClases.filter((c) => c.folio !== folio);
    this.#guardar();
    return { ok: true, quitada: this.estado.misClases.length < antes };
  }

  verMisClases() {
    return copia(this.estado.misClases);
  }

  // ---- Reloj simulado, avisos y retención ----------------------------------------
  verRetencion() {
    return { estado: copia(this.estado.retencion), prefs: { ...this.estado.prefs }, avisos: copia(this.estado.avisosRecibidos) };
  }

  #entregarAvisos() {
    const { entregar, retenidos } = R.evaluarAvisos(this.estado.retencion, this.estado.prefs);
    if (entregar.length) {
      this.estado.retencion = R.registrarEntrega(this.estado.retencion, entregar);
      for (const a of entregar) this.estado.avisosRecibidos.unshift({ dia: this.estado.retencion.dia, tipo: a.tipo });
      this.estado.avisosRecibidos = this.estado.avisosRecibidos.slice(0, 30);
    }
    this.ultimosRetenidos = retenidos;
    return { entregar, retenidos };
  }

  avanzarDia() {
    this.estado.retencion = R.avanzarDia(this.estado.retencion);
    const r = this.#entregarAvisos();
    this.#guardar();
    return r;
  }

  cambiarHora(hora) {
    this.estado.retencion = R.cambiarHora(this.estado.retencion, hora);
    const r = this.#entregarAvisos();
    this.#guardar();
    return r;
  }

  registrarAsistencia() {
    this.estado.retencion = R.reiniciarEscalera(this.estado.retencion);
    this.#guardar();
    return { ok: true };
  }

  contestarLlamada(contesto) {
    this.estado.retencion = R.contestarLlamada(this.estado.retencion, contesto);
    this.#guardar();
    return { ok: true, llamada: this.estado.retencion.llamada };
  }

  debeIrARecepcion() {
    return R.debeIrARecepcion(this.estado.retencion, this.estado.prefs);
  }

  marcarRecepcion(referencia) {
    this.estado.retencion = R.marcarRecepcion(this.estado.retencion, String(referencia).slice(0, 20));
    this.#guardar();
  }

  guardarPreferencias(prefs = {}) {
    const hora = (v, base) => (v !== undefined && v !== "" && Number.isInteger(Number(v)) && Number(v) >= 0 && Number(v) <= 23 ? Number(v) : base);
    const si = (v, base) => (v === undefined ? base : Boolean(v));
    const actual = this.estado.prefs;
    this.estado.prefs = {
      avisosRegreso: si(prefs.avisosRegreso, actual.avisosRegreso),
      canalPreferido: ["aviso", "llamada"].includes(prefs.canalPreferido) ? prefs.canalPreferido : actual.canalPreferido,
      recordarComida: si(prefs.recordarComida, actual.recordarComida),
      resumenDia: si(prefs.resumenDia, actual.resumenDia),
      silencioDesde: hora(prefs.silencioDesde, actual.silencioDesde),
      silencioHasta: hora(prefs.silencioHasta, actual.silencioHasta),
    };
    // Encender un recordatorio puede entregar el de hoy si ya es la hora.
    this.#entregarAvisos();
    this.#guardar();
    return { ok: true, ...this.estado.prefs };
  }

  // Avisos que el gimnasio aprobó para este socio (le llegan por el puente). Respeta sus preferencias:
  // con los avisos apagados no entra ninguno y en el horario de silencio esperan. Cada id entra una sola vez.
  recibirAvisosGimnasio(avisos = []) {
    const { avisosRegreso } = this.estado.prefs;
    if (!avisosRegreso) return { ok: true, nuevos: 0, retenidos: avisos.length ? "apagado" : null };
    if (R.enSilencio(this.estado.retencion.hora, this.estado.prefs)) return { ok: true, nuevos: 0, retenidos: avisos.length ? "silencio" : null };
    const vistos = new Set(this.estado.avisosRecibidos.map((a) => a.id).filter(Boolean));
    let nuevos = 0;
    for (const a of Array.isArray(avisos) ? avisos : []) {
      if (!a || typeof a.id !== "string" || typeof a.texto !== "string" || vistos.has(a.id)) continue;
      this.estado.avisosRecibidos.unshift({ dia: this.estado.retencion.dia, tipo: "gimnasio", id: a.id.slice(0, 40), texto: a.texto.slice(0, 300) });
      vistos.add(a.id);
      nuevos += 1;
    }
    this.estado.avisosRecibidos = this.estado.avisosRecibidos.slice(0, 30);
    if (nuevos) this.#guardar();
    return { ok: true, nuevos, retenidos: null };
  }

  // Borra todo lo de la demo en este navegador.
  reiniciarDemo() {
    try {
      this.almacen?.removeItem?.(CLAVE);
    } catch {
      // Sin almacenamiento no hay nada que borrar.
    }
    this.estado = this.#leer();
    this.ultimoCalculo = null;
    this.#guardar();
  }

  #leer() {
    const base = {
      hechos: {},
      comidas: copia(COMIDAS),
      medidas: { ...MEDIDAS },
      rutina: copia(RUTINA),
      misClases: [],
      retencion: copia(R.ESTADO_BASE),
      prefs: { ...R.PREFS_BASE },
      avisosRecibidos: [],
    };
    try {
      const guardado = JSON.parse(this.almacen?.getItem(CLAVE) || "null");
      if (guardado && Array.isArray(guardado.comidas) && guardado.medidas && guardado.hechos) {
        const unido = { ...base, ...guardado };
        if (!Array.isArray(unido.rutina) || unido.rutina.length !== 7) unido.rutina = base.rutina;
        unido.retencion = { ...base.retencion, ...unido.retencion };
        unido.prefs = { ...base.prefs, ...unido.prefs };
        if (!Array.isArray(unido.misClases)) unido.misClases = [];
        if (!Array.isArray(unido.avisosRecibidos)) unido.avisosRecibidos = [];
        return unido;
      }
    } catch {
      // Datos dañados o almacenamiento bloqueado: se empieza con los de ejemplo.
    }
    return base;
  }

  #guardar() {
    try {
      this.almacen?.setItem(CLAVE, JSON.stringify(this.estado));
    } catch {
      // Sin almacenamiento, los cambios duran mientras la pestaña siga abierta.
    }
    for (const aviso of this.avisos) aviso();
  }
}
