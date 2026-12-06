// Lista de riesgo de la semana: lo que guarda el gimnasio y lo que pasa entre Vigía, Decisor y Redactor.
// Cada traspaso queda en la «Bitácora de conversación entre agentes» (quién → quién, qué campos, por qué).
// Los botones de la página y las acciones del asistente llaman a estas mismas funciones.
import {
  CAMPOS_PREFERENCIAS, DIAS_ENTRE_CONTACTOS, MOTIVOS_FILTRO, decidirContacto, filtrarMensaje, redactarMensaje,
  sociosDeEjemplo, soloPermitidas, validarListaVigia, vigia,
} from "./riesgo.js";
import { T } from "./textos.js";

export const CLAVE_RIESGO = "gimnasio-demo.riesgo";
const DIA = 86_400_000;
const ESTADOS = ["propuesto", "aprobado", "descartado", "enviado"];

export class ListaRiesgo {
  // consultarSocio: async () => ({ok, prefs} | {ok:false, reason}). La pone la página; las pruebas la cambian.
  constructor({ almacen = null, ahora = () => new Date(), socios = null, consultarSocio = null } = {}) {
    this.almacen = almacen;
    this.ahora = ahora;
    this.socios = socios;
    this.consultarSocio = consultarSocio;
    this.estado = this.#leer();
    this.suscriptores = [];
  }

  suscribir(f) {
    this.suscriptores.push(f);
  }

  recargar() {
    this.estado = this.#leer();
  }

  get items() {
    return this.estado.items;
  }

  get bitacora() {
    return this.estado.bitacora;
  }

  get outbox() {
    return this.estado.outbox;
  }

  #socios() {
    const hoy = this.ahora();
    const mediaNoche = new Date(hoy.getFullYear(), hoy.getMonth(), hoy.getDate()).getTime();
    const lista = this.socios || sociosDeEjemplo();
    return lista.map((s) => {
      const registrado = this.estado.contactos[s.id];
      const dias = registrado ? Math.floor((mediaNoche - new Date(registrado).getTime()) / DIA) : s.ultimo_contacto_dias_atras;
      return { ...s, ultimo_contacto_dias_atras: dias ?? null };
    });
  }

  #anotar(de, a, campos, porque) {
    this.estado.bitacora.push({ n: this.estado.bitacora.length + 1, de, a, campos, porque, hora: this.ahora().toISOString() });
    this.estado.bitacora = this.estado.bitacora.slice(-200);
  }

  // ---- VIGÍA ----------------------------------------------------------------------------------
  // Empieza una lista nueva: lo anterior (y su bitácora) se reemplaza, los contactos ya hechos se conservan.
  ejecutarVigia() {
    const lista = vigia(this.#socios(), this.ahora());
    this.estado.items = lista.items.map((i) => ({ ...i, decision: null, razon_decision: "", mensaje: "", mensaje_origen: "", estado: "propuesto" }));
    this.estado.generada = this.ahora().toISOString();
    this.estado.bitacora = [];
    this.#anotar(T.agentes.vigia, T.agentes.decisor, ["id", "nombre", "riesgo", "nivel", "razones", "dias_sin_venir"],
      T.bitVigiaADecisor(lista.items.length, lista.evaluados, lista.sin_riesgo));
    this.#guardar();
    return lista;
  }

  // ---- DECISOR --------------------------------------------------------------------------------
  // Recibe el mensaje JSON del Vigía (se valida), consulta al sitio del socio y decide por cada uno.
  async ejecutarDecisor(listaJson, { permiso = null } = {}) {
    const revision = validarListaVigia(listaJson);
    if (!revision.ok) return { ok: false, reason: revision.reason };
    const { lista } = revision;
    let prefs = null;
    let motivoSinPrefs = "";
    const necesitan = lista.items.some((i) => i.app_vinculada && i.nivel !== "bajo");
    if (necesitan) {
      if (permiso && !(await permiso())) {
        motivoSinPrefs = T.sinPermisoSocio;
      } else if (!this.consultarSocio) {
        motivoSinPrefs = T.sinCanalSocio;
      } else {
        this.#anotar(T.agentes.decisor, T.agentes.sitioSocio, [], T.bitDecisorASocio);
        const respuesta = await this.consultarSocio();
        prefs = respuesta?.ok ? soloPermitidas(respuesta.prefs) : null;
        if (prefs) this.#anotar(T.agentes.sitioSocio, T.agentes.decisor, [...CAMPOS_PREFERENCIAS], T.bitSocioADecisor(prefs));
        else {
          motivoSinPrefs = respuesta?.reason || T.sinRespuestaSocio;
          this.#anotar(T.agentes.sitioSocio, T.agentes.decisor, [], T.bitSocioSinDatos(motivoSinPrefs));
        }
      }
    }
    const ahora = this.ahora();
    const socios = this.#socios();
    const decisiones = [];
    for (const item of lista.items) {
      const socio = socios.find((s) => s.id === item.id);
      const d = decidirContacto(item, { prefs, diasDesdeContacto: socio?.ultimo_contacto_dias_atras ?? null, hora: ahora.getHours() });
      decisiones.push({ ...d, nombre: item.nombre });
      const existente = this.estado.items.find((i) => i.id === item.id);
      if (existente) Object.assign(existente, { decision: d.decision, razon_decision: d.razon, canal: d.canal });
    }
    this.#anotar(T.agentes.decisor, T.agentes.redactor, ["id", "decision", "canal", "razon"],
      T.bitDecisorARedactor(decisiones.filter((d) => d.decision === "escribir").length, decisiones.length));
    this.#guardar();
    return { ok: true, decisiones: decisiones.map(({ prefs: _p, ...resto }) => resto), sin_preferencias: motivoSinPrefs || undefined };
  }

  // ---- REDACTOR -------------------------------------------------------------------------------
  // borrador: lo que escribió el agente (puede ser undefined). El filtro decide si se usa o va la plantilla.
  ejecutarRedactor({ id, borrador } = {}) {
    const item = this.estado.items.find((i) => i.id === id);
    if (!item) return { ok: false, reason: T.errorSocioLista };
    if (item.decision !== "escribir") return { ok: false, reason: T.soloSeEscribeSiEscribir };
    const r = redactarMensaje(item, borrador);
    item.mensaje = r.texto;
    item.mensaje_origen = r.origen;
    const porque = r.origen === "agente" ? T.bitRedactorAgente : borrador ? T.bitRedactorPlantilla(MOTIVOS_FILTRO[r.filtro.motivo]) : T.bitRedactorSinBorrador;
    this.#anotar(T.agentes.redactor, T.agentes.recepcion, ["id", "mensaje"], porque + ` (${item.nombre})`);
    this.#guardar();
    return { ok: true, id, mensaje: r.texto, origen: r.origen, motivo_plantilla: r.origen === "plantilla" && borrador ? r.filtro.motivo : undefined };
  }

  // Recorrido completo sin modelo (botón de la página): Vigía → Decisor ↔ socio → Redactor con la plantilla.
  async generar({ permiso = null } = {}) {
    const lista = this.ejecutarVigia();
    const decididas = await this.ejecutarDecisor(lista, { permiso });
    if (!decididas.ok) return decididas;
    for (const d of decididas.decisiones) if (d.decision === "escribir") this.ejecutarRedactor({ id: d.id });
    return { ok: true, total: lista.items.length, sin_preferencias: decididas.sin_preferencias };
  }

  // ---- Recepción: la persona decide ------------------------------------------------------------
  #item(id) {
    return this.estado.items.find((i) => i.id === id);
  }

  editarMensaje(id, texto) {
    const item = this.#item(id);
    if (!item || item.estado !== "propuesto") return { ok: false, reason: T.errorSocioLista };
    const r = filtrarMensaje(texto, { dias_sin_venir: item.dias_sin_venir });
    if (!r.ok) return { ok: false, reason: T.mensajeNoPasa(MOTIVOS_FILTRO[r.motivo]) };
    item.mensaje = String(texto).trim();
    item.mensaje_origen = "persona";
    this.#guardar();
    return { ok: true };
  }

  descartar(id) {
    const item = this.#item(id);
    if (!item || item.estado !== "propuesto") return { ok: false, reason: T.errorSocioLista };
    item.estado = "descartado";
    this.#guardar();
    return { ok: true };
  }

  deshacer(id) {
    const item = this.#item(id);
    if (!item || item.estado !== "descartado") return { ok: false, reason: T.nadaQueDeshacer };
    item.estado = "propuesto";
    this.#guardar();
    return { ok: true };
  }

  // Lo que se le dice a la persona antes de enviar.
  revisarEnvio(id) {
    const item = this.#item(id);
    if (!item || item.estado !== "propuesto") return { ok: false, reason: T.errorSocioLista };
    if (item.decision === "escribir") {
      const r = filtrarMensaje(item.mensaje, { dias_sin_venir: item.dias_sin_venir });
      if (!r.ok) return { ok: false, reason: T.mensajeNoPasa(MOTIVOS_FILTRO[r.motivo]) };
    } else if (item.decision !== "llamar") {
      return { ok: false, reason: T.soloSeApruebaSiContacto };
    }
    return { ok: true, item: { ...item } };
  }

  // «Aprobar y enviar». Escribir: queda el aviso en la bandeja de salida (la app del socio lo lee por el puente).
  // Llamar: queda marcado para que una persona llame. Solo una persona llega aquí (nunca una acción del asistente).
  aprobar(id) {
    const r = this.revisarEnvio(id);
    if (!r.ok) return r;
    const item = this.#item(id);
    item.estado = item.decision === "escribir" ? "enviado" : "aprobado";
    this.estado.contactos[id] = this.ahora().toISOString();
    if (item.decision === "escribir") {
      this.estado.outbox.push({ id: `RIE-${this.ahora().getTime().toString(36)}-${id}`, socio_id: id, texto: item.mensaje, fecha: this.ahora().toISOString() });
      this.estado.outbox = this.estado.outbox.slice(-30);
    }
    this.#anotar(T.agentes.recepcion, item.decision === "escribir" ? T.agentes.sitioSocio : T.agentes.recepcion, item.decision === "escribir" ? ["id", "texto"] : ["id"],
      item.decision === "escribir" ? T.bitAprobadoEscribir(item.nombre) : T.bitAprobadoLlamar(item.nombre));
    this.#guardar();
    return { ok: true, estado: item.estado };
  }

  // Lo que ve el sitio del socio por el puente: solo id y texto, de los socios con app vinculada.
  avisosParaSocio() {
    const vinculados = new Set(this.#socios().filter((s) => s.app_vinculada).map((s) => s.id));
    return { ok: true, avisos: this.estado.outbox.filter((a) => vinculados.has(a.socio_id)).map(({ id, texto }) => ({ id, texto })) };
  }

  // Solo el espejo lo usa: copia de la bandeja de salida, validada. Un mensaje inválido se ignora.
  reemplazarSalida(avisos) {
    const limpios = (Array.isArray(avisos) ? avisos : [])
      .filter((a) => a && typeof a.id === "string" && /^S-\d{2,3}$/.test(a.socio_id) && typeof a.texto === "string" && a.texto.length <= 400)
      .map((a) => ({ id: a.id.slice(0, 40), socio_id: a.socio_id, texto: a.texto, fecha: String(a.fecha || "").slice(0, 30) }))
      .slice(-30);
    this.estado.outbox = limpios;
    this.#guardar();
    return { ok: true, total: limpios.length };
  }

  diasDesdeContacto(id) {
    return this.#socios().find((s) => s.id === id)?.ultimo_contacto_dias_atras ?? null;
  }

  #leer() {
    const base = { generada: null, items: [], bitacora: [], contactos: {}, outbox: [] };
    try {
      const g = JSON.parse(this.almacen?.getItem(CLAVE_RIESGO) || "null");
      if (g && Array.isArray(g.items) && Array.isArray(g.bitacora)) {
        return {
          ...base, ...g,
          items: g.items.filter((i) => i && typeof i.id === "string" && ESTADOS.includes(i.estado)),
          contactos: g.contactos && typeof g.contactos === "object" ? g.contactos : {},
          outbox: Array.isArray(g.outbox) ? g.outbox : [],
        };
      }
    } catch {
      // Datos dañados: se empieza con la lista vacía.
    }
    return base;
  }

  #guardar() {
    try {
      this.almacen?.setItem(CLAVE_RIESGO, JSON.stringify(this.estado));
    } catch {
      // Sin almacenamiento, la lista dura mientras la pestaña siga abierta.
    }
    for (const f of this.suscriptores) f();
  }
}

export { DIAS_ENTRE_CONTACTOS };
