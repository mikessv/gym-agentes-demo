// Reglas de la app del socio. Los botones y el asistente llaman a estas mismas funciones.
import { COMIDAS, GIMNASIO, MEDIDAS, RUTINA } from "./datos.js";
import { T } from "./textos.js";

const CLAVE = "gimnasio-demo.socio";
const copia = (dato) => JSON.parse(JSON.stringify(dato));

export class Socio {
  constructor({ almacen = null, ahora = () => new Date() } = {}) {
    this.almacen = almacen;
    this.ahora = ahora;
    this.estado = this.#leer();
    this.avisos = [];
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

  verRutina() {
    const { clave, corta, dia } = this.#fecha();
    const hechos = this.estado.hechos[clave] || [];
    return {
      ok: true,
      hoy: corta,
      rutina: RUTINA[dia].nombre,
      ejercicios: RUTINA[dia].ejercicios.map((e) => ({ id: e.id, nombre: e.nombre, series: e.series, hecho: hechos.includes(e.id) })),
      gimnasio: { ...GIMNASIO },
    };
  }

  marcarEjercicio({ idEjercicio, hecho } = {}) {
    const { clave, dia } = this.#fecha();
    if (!RUTINA[dia].ejercicios.some((e) => e.id === idEjercicio)) return { ok: false, reason: T.errorEjercicio, field: "idEjercicio" };
    const hechos = new Set(this.estado.hechos[clave] || []);
    if (hecho) hechos.add(idEjercicio);
    else hechos.delete(idEjercicio);
    this.estado.hechos = { [clave]: [...hechos] };
    this.#guardar();
    return this.verRutina();
  }

  verDieta() {
    return { ok: true, hoy: this.#fecha().corta, comidas: copia(this.estado.comidas) };
  }

  #limpiarComida(momento, texto) {
    const m = String(momento ?? "").trim();
    const t = String(texto ?? "").trim();
    if (!m || !t || m.length > 30 || t.length > 120) return null;
    return { momento: m, texto: t };
  }

  guardarComida({ id, momento, texto } = {}) {
    const comida = this.estado.comidas.find((c) => c.id === id);
    if (!comida) return { ok: false, reason: T.errorNoComida, field: "id" };
    const limpia = this.#limpiarComida(momento, texto);
    if (!limpia) return { ok: false, reason: T.errorComida, field: "texto" };
    Object.assign(comida, limpia);
    this.#guardar();
    return this.verDieta();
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

  quitarComida({ id } = {}) {
    if (!this.estado.comidas.some((c) => c.id === id)) return { ok: false, reason: T.errorNoComida, field: "id" };
    this.estado.comidas = this.estado.comidas.filter((c) => c.id !== id);
    this.#guardar();
    return this.verDieta();
  }

  verMedidas() {
    return { ...this.estado.medidas };
  }

  guardarMedidas({ peso, grasa } = {}) {
    const p = Number(peso);
    const g = Number(grasa);
    if (!(p >= 30 && p <= 300)) return { ok: false, reason: T.errorPeso, field: "peso" };
    if (!(g >= 3 && g <= 70)) return { ok: false, reason: T.errorGrasa, field: "grasa" };
    this.estado.medidas = { peso: p, grasa: g };
    this.#guardar();
    return { ok: true, ...this.verMedidas() };
  }

  // Lo que nunca debe viajar a otro sitio. Lo usa el filtro de privacidad antes de cada consulta.
  datosPrivados() {
    return {
      numeros: [this.estado.medidas.peso, this.estado.medidas.grasa],
      textos: this.estado.comidas.map((c) => `${c.momento} ${c.texto}`),
    };
  }

  #leer() {
    const base = { hechos: {}, comidas: copia(COMIDAS), medidas: { ...MEDIDAS } };
    try {
      const guardado = JSON.parse(this.almacen?.getItem(CLAVE) || "null");
      if (guardado && Array.isArray(guardado.comidas) && guardado.medidas && guardado.hechos) return guardado;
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
