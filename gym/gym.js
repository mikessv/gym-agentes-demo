// Reglas del gimnasio. Las usan la página, su asistente y la lectura que se comparte con otros sitios.
import { HORARIO } from "./datos.js";
import { T } from "./textos.js";

export const CLAVE = "gimnasio-demo.apartados";
const ID_CLASE = /^\d{4}-\d{2}-\d{2}_\d{4}$/;

export function sinAcentos(texto) {
  return String(texto).normalize("NFD").replace(/[̀-ͯ]/g, "").toLowerCase().trim();
}

const dos = (n) => String(n).padStart(2, "0");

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
          cupo: clase.cupo,
          lugares_libres: Math.max(0, clase.cupo - clase.ocupados - (apartada ? 1 : 0)),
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
      const nombres = T.dias.map(sinAcentos);
      let filtro = null;
      if (pedido === sinAcentos(T.hoy) || pedido === "today") filtro = (c) => c.salto === 0;
      else if (pedido === sinAcentos(T.manana) || pedido === "tomorrow") filtro = (c) => c.salto === 1;
      else {
        const numero = nombres.findIndex((n) => pedido.startsWith(n));
        if (numero >= 0) filtro = (c) => c.diaSemana === numero;
      }
      if (!filtro) return { ok: false, reason: T.errorDia, field: "dia" };
      clases = clases.filter(filtro);
    }
    return {
      ok: true,
      hoy: this.fechaCorta(this.ahora()),
      clases: clases.map(({ salto, diaSemana, apartada, ...resto }) => (apartada ? { ...resto, apartada } : resto)),
    };
  }

  // Comprobación sin cambios: la usan el diálogo de confirmación y apartar().
  revisarApartado({ idClase } = {}) {
    const clase = this.#proximas().find((c) => c.id === idClase);
    if (!clase) return { ok: false, reason: T.errorClase, field: "idClase" };
    if (clase.apartada) return { ok: false, reason: T.errorRepetida, field: "idClase" };
    if (clase.lugares_libres < 1) return { ok: false, reason: T.errorLleno, field: "idClase" };
    return { ok: true, clase };
  }

  apartar({ idClase } = {}) {
    const revision = this.revisarApartado({ idClase });
    if (!revision.ok) return revision;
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
