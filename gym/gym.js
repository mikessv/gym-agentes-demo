// Reglas del gimnasio. Las usan la página, su asistente y la lectura que se comparte con otros sitios.
import { HORARIO } from "./datos.js";
import { T } from "./textos.js";

export const CLAVE = "gimnasio-demo.apartados";
const ID_CLASE = /^\d{4}-\d{2}-\d{2}_\d{4}$/;

export function sinAcentos(texto) {
  return String(texto).normalize("NFD").replace(/[̀-ͯ]/g, "").toLowerCase().trim();
}

const dos = (n) => String(n).padStart(2, "0");

/** «7», «07:00», «7:30 pm» → «07:00», «19:30». Si no se entiende, cadena vacía. */
export function normalizarHora(texto) {
  const m = sinAcentos(texto || "").match(/(\d{1,2})(?::(\d{2}))?\s*(p\.?\s?m)?/);
  if (!m) return "";
  let h = Number(m[1]);
  if (m[3] && h < 12) h += 12;
  return h < 24 ? `${dos(h)}:${m[2] || "00"}` : "";
}

const disponibilidad = (n) => (n ? T.disponibles(n) : T.lleno);

export class Gym {
  constructor({ almacen = null, ahora = () => new Date() } = {}) {
    this.almacen = almacen;
    this.ahora = ahora;
    this.apartados = this.#leer();
    this.avisos = [];
  }

  suscribir(aviso) {
    this.avisos.push(aviso);
  }

  fechaCorta(fecha) {
    return `${T.dias[fecha.getDay()]} ${fecha.getDate()} ${T.meses[fecha.getMonth()]}`;
  }

  // Clases que todavía no empiezan, de hoy a seis días más.
  #proximas() {
    const ahora = this.ahora();
    const lista = [];
    for (let salto = 0; salto < 7; salto += 1) {
      const fecha = new Date(ahora.getFullYear(), ahora.getMonth(), ahora.getDate() + salto);
      const iso = `${fecha.getFullYear()}-${dos(fecha.getMonth() + 1)}-${dos(fecha.getDate())}`;
      for (const clase of HORARIO[fecha.getDay()]) {
        const [h, m] = clase.hora.split(":").map(Number);
        const inicio = new Date(fecha.getFullYear(), fecha.getMonth(), fecha.getDate(), h, m);
        if (inicio <= ahora) continue;
        const id = `${iso}_${clase.hora.replace(":", "")}`;
        const apartada = this.apartados.includes(id);
        lista.push({
          id,
          salto,
          diaSemana: fecha.getDay(),
          dia: this.fechaCorta(fecha),
          hora: clase.hora,
          nombre: clase.nombre,
          minutos: clase.minutos,
          capacidad_total: clase.cupo,
          lugares_libres: Math.max(0, clase.cupo - clase.ocupados - (apartada ? 1 : 0)),
          // en palabras: un modelo pequeño confundía la capacidad con los lugares libres
          disponibilidad: disponibilidad(Math.max(0, clase.cupo - clase.ocupados - (apartada ? 1 : 0))),
          apartada,
        });
      }
    }
    return lista;
  }

  // Vuelve a leer el almacén: otra pestaña o la ventana del gimnasio pudo cambiarlo.
  recargar() {
    this.apartados = this.#leer();
  }

  // Lista de apartados de este navegador, para copiarla al espejo del puente.
  listaApartados() {
    return [...this.apartados];
  }

  // La usa el espejo del puente: solo acepta ids con forma de clase.
  reemplazarApartados(lista) {
    if (!Array.isArray(lista) || lista.length > 200) return { ok: false };
    this.apartados = lista.filter((id) => typeof id === "string" && ID_CLASE.test(id));
    this.#guardar();
    return { ok: true, total: this.apartados.length };
  }

  // Lo mismo que muestra la página pública: sin marcas de quién apartó.
  verClasesPublicas(args = {}) {
    const respuesta = this.verClases(args);
    if (!respuesta.ok) return respuesta;
    return { ...respuesta, clases: respuesta.clases.map(({ apartada, ...publica }) => publica) };
  }

  idsDisponibles() {
    return this.#proximas().map((c) => c.id);
  }

  verClases({ dia } = {}) {
    let clases = this.#proximas();
    const pedido = sinAcentos(dia || "");
    if (pedido && !["semana", "todos", "todas", "week", "all"].includes(pedido)) {
      const filtro = this.#filtroDia(pedido);
      if (!filtro) return { ok: false, reason: T.errorDia, field: "dia" };
      clases = clases.filter(filtro);
    }
    return {
      ok: true,
      hoy: this.fechaCorta(this.ahora()),
      clases: clases.map(({ salto, diaSemana, apartada, ...resto }) => (apartada ? { ...resto, apartada } : resto)),
    };
  }

  #filtroDia(dia) {
    const pedido = sinAcentos(dia || "");
    if (pedido === sinAcentos(T.hoy) || pedido === "today") return (c) => c.salto === 0;
    if (pedido === sinAcentos(T.manana) || pedido === "tomorrow") return (c) => c.salto === 1;
    const numero = T.dias.map(sinAcentos).findIndex((n) => pedido.startsWith(n));
    return numero >= 0 ? (c) => c.diaSemana === numero : null;
  }

  // Por código, o por nombre + día y hora. Nunca adivina: si no hay una sola coincidencia, lo dice.
  resolverClase({ idClase, clase, dia, hora } = {}) {
    const proximas = this.#proximas();
    const exacta = proximas.find((c) => c.id === idClase);
    if (exacta) return { ok: true, clase: exacta };
    const texto = sinAcentos(clase || (ID_CLASE.test(idClase || "") ? "" : idClase || ""));
    if (!texto) return { ok: false, reason: T.errorClase, field: "idClase" };
    let lista = proximas.filter((c) => {
      const nombre = sinAcentos(c.nombre);
      return nombre.includes(texto) || texto.includes(nombre);
    });
    const dicho = dia || texto.split(/[^a-z]+/).find((p) => this.#filtroDia(p));
    if (dicho) {
      const filtro = this.#filtroDia(dicho);
      if (!filtro) return { ok: false, reason: T.errorDia, field: "dia" };
      lista = lista.filter(filtro);
    }
    const pedida = normalizarHora(hora);
    if (pedida) lista = lista.filter((c) => c.hora === pedida);
    if (lista.length === 1) return { ok: true, clase: lista[0] };
    if (!lista.length) return { ok: false, reason: T.errorSinCoincidencia, field: "clase" };
    return { ok: false, reason: T.errorVarias(lista.slice(0, 4).map((c) => `${c.nombre}, ${c.dia} ${c.hora}`).join("; ")), field: "dia" };
  }

  // Comprobación sin cambios: la usan el diálogo de confirmación y apartar().
  revisarApartado(args = {}) {
    const hallada = this.resolverClase(args);
    if (!hallada.ok) return hallada;
    const { clase } = hallada;
    if (clase.apartada) return { ok: false, reason: T.errorRepetida, field: "idClase" };
    if (clase.lugares_libres < 1) return { ok: false, reason: T.errorLleno, field: "idClase" };
    return { ok: true, clase };
  }

  apartar(args = {}) {
    const revision = this.revisarApartado(args);
    if (!revision.ok) return revision;
    const idClase = revision.clase.id;
    this.apartados = [...this.apartados, idClase];
    this.#guardar();
    const { dia, hora, nombre } = revision.clase;
    const ahora = this.#proximas().find((c) => c.id === idClase);
    const recibo = {
      ok: true,
      folio: `GD-${idClase.slice(5).replace(/\D/g, "")}`,
      idClase,
      clase: `${nombre}, ${dia} ${hora}`,
      lugares_libres: ahora ? ahora.lugares_libres : null,
    };
    for (const aviso of this.avisos) aviso(recibo);
    return recibo;
  }

  #leer() {
    try {
      const guardado = JSON.parse(this.almacen?.getItem(CLAVE) || "[]");
      return Array.isArray(guardado) ? guardado.filter((id) => typeof id === "string") : [];
    } catch {
      return [];
    }
  }

  #guardar() {
    try {
      this.almacen?.setItem(CLAVE, JSON.stringify(this.apartados));
    } catch {
      // Sin almacenamiento, el apartado dura mientras la pestaña siga abierta.
    }
  }
}
