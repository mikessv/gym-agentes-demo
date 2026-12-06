// Página del socio. Cada botón llama a las mismas funciones que usan los asistentes (socio.js).
import { App } from "./app.js";
import { crearBitacora } from "./bitacora.js";
import { pedirConfirmacion } from "./dialogo.js";
import { PuenteGym } from "./puente-gym.js";
import { diasSinVenir, elegirPropuesta } from "./retencion.js";
import { T } from "./textos.js";

const $ = (selector) => document.querySelector(selector);
const bitacora = crearBitacora($("#bitacora"));
const puente = new PuenteGym({ anotar: bitacora.anotar });
App.puente = puente;

function nodo(etiqueta, clase, texto) {
  const el = document.createElement(etiqueta);
  if (clase) el.className = clase;
  if (texto !== undefined) el.textContent = texto;
  return el;
}

function boton(texto, clase, alPulsar) {
  const b = nodo("button", clase, texto);
  b.type = "button";
  b.addEventListener("click", alPulsar);
  return b;
}

function avisar(selector, resultado, textoOk = T.guardado) {
  const aviso = $(selector);
  aviso.textContent = resultado.ok ? textoOk : resultado.reason;
  aviso.classList.toggle("error", !resultado.ok);
}

function confirmarQuitar(detalles) {
  return pedirConfirmacion({ titulo: T.confirmarQuitarTitulo, texto: T.confirmarQuitarTexto, si: T.confirmarQuitarSi, no: T.confirmarNo, detalles });
}

function opciones(select, mapa, valor) {
  select.replaceChildren();
  for (const [clave, texto] of Object.entries(mapa)) {
    const o = nodo("option", "", texto);
    o.value = clave;
    select.append(o);
  }
  select.value = valor ?? "";
}

const horas = () => Object.fromEntries(Array.from({ length: 24 }, (_, h) => [String(h), `${String(h).padStart(2, "0")}:00`]));

// ---- Rutina ----------------------------------------------------------------------
function campo(rotulo, valor, maximo, clase) {
  const etiqueta = nodo("label", clase);
  const entrada = nodo("input");
  entrada.value = valor;
  entrada.maxLength = maximo;
  etiqueta.append(nodo("span", "rotulo", rotulo), entrada);
  return { etiqueta, entrada };
}

function pintarRutina() {
  const rutina = App.page.verRutina();
  $("#rutina-dia").textContent = `${rutina.hoy} · ${rutina.rutina}`;
  const lista = $("#rutina");
  lista.replaceChildren();
  if (!rutina.ejercicios.length) lista.append(nodo("li", "", T.rutinaVacia));
  for (const ejercicio of rutina.ejercicios) {
    const formulario = nodo("form", "ejercicio");
    const casilla = nodo("input");
    casilla.type = "checkbox";
    casilla.checked = ejercicio.hecho;
    casilla.setAttribute("aria-label", ejercicio.nombre);
    casilla.addEventListener("change", () => App.page.marcarEjercicio({ idEjercicio: ejercicio.id, hecho: casilla.checked }));
    const nombre = campo(T.rotuloEjercicio, ejercicio.nombre, 60, "largo");
    const series = campo(T.rotuloSeries, ejercicio.series, 30, "corto");
    const guardar = nodo("button", "boton secundario", T.guardar);
    const quitar = boton(T.quitar, "boton plano", async () => {
      if (!(await confirmarQuitar({ [T.rotuloEjercicio]: ejercicio.nombre, [T.rotuloSeries]: ejercicio.series }))) return;
      avisar("#aviso-rutina", App.page.quitarEjercicio({ idEjercicio: ejercicio.id }));
    });
    formulario.addEventListener("submit", (evento) => {
      evento.preventDefault();
      avisar("#aviso-rutina", App.page.cambiarEjercicio({ idEjercicio: ejercicio.id, nombre: nombre.entrada.value, series: series.entrada.value }));
    });
    const botones = nodo("div", "botones");
    botones.append(guardar, quitar);
    formulario.append(casilla, nombre.etiqueta, series.etiqueta, botones);
    const fila = nodo("li");
    fila.append(formulario);
    lista.append(fila);
  }
}

// ---- Comida ----------------------------------------------------------------------
function pintarComidas() {
  const contenedor = $("#comidas");
  contenedor.replaceChildren();
  for (const comida of App.page.verDieta().comidas) {
    const formulario = nodo("form", "comida");
    const momento = campo(T.momento, comida.momento, 30, "corto");
    const texto = campo(T.comida, comida.texto, 120, "largo");
    const guardar = nodo("button", "boton secundario", T.guardar);
    const quitar = boton(T.quitar, "boton plano", async () => {
      if (!(await confirmarQuitar({ [T.rotuloMomento]: comida.momento, [T.rotuloComida]: comida.texto }))) return;
      avisar("#aviso-comida", App.page.quitarComida({ id: comida.id }));
    });
    formulario.addEventListener("submit", (evento) => {
      evento.preventDefault();
      avisar("#aviso-comida", App.page.guardarComida({ id: comida.id, momento: momento.entrada.value, texto: texto.entrada.value }));
    });
    const botones = nodo("div", "botones");
    botones.append(guardar, quitar);
    formulario.append(momento.etiqueta, texto.etiqueta, botones);
    contenedor.append(formulario);
  }
}

// ---- Medidas y cálculo -------------------------------------------------------------
function prepararMedidas() {
  const formulario = $("#medidas");
  const m = App.page.verMedidas();
  opciones(formulario.elements.sexo, T.opcionesSexo, m.sexo);
  opciones(formulario.elements.actividad, T.opcionesActividad, m.actividad);
  opciones(formulario.elements.objetivo, T.opcionesObjetivo, m.objetivo);
  for (const nombre of ["peso", "grasa", "altura", "cintura", "cuello", "cadera", "edad"]) formulario.elements[nombre].value = m[nombre] ?? "";
  formulario.addEventListener("submit", (evento) => {
    evento.preventDefault();
    const datos = Object.fromEntries(new FormData(formulario));
    avisar("#aviso-medidas", App.page.guardarMedidas(datos));
  });
  $("#calcular").addEventListener("click", () => App.page.calcular());
}

function pintarCalculo() {
  const caja = $("#calculo");
  const r = App.page.ultimoCalculo;
  caja.replaceChildren();
  if (!r) return;
  caja.append(nodo("h3", "", T.calculoTitulo));
  if (!r.ok) {
    caja.append(nodo("p", "aviso error", T.calculoFaltan(r.faltan.map((f) => T.campos[f] || f).join(", "))));
    return;
  }
  caja.append(
    nodo("p", "", T.calculoGrasa(r.grasa)),
    nodo("p", "", T.calculoKcal(r.kcal)),
    nodo("p", "", T.calculoMacros(r.proteina_g, r.grasas_g, r.carbohidratos_g)),
    nodo("p", "nota", T.calculoAviso),
  );
}

// ---- Clases del gimnasio -----------------------------------------------------------
const horaActual = () => new Date().toLocaleTimeString(T.idioma, { hour: "2-digit", minute: "2-digit" });

async function consultarClases(dia) {
  const aviso = $("#aviso-clases");
  aviso.classList.remove("error");
  aviso.textContent = T.consultando;
  bitacora.anotar(T.pasoGymLectura(dia), "ajeno");
  try {
    const r = await puente.leer("ver_clases", dia === "semana" ? {} : { dia });
    if (!r?.ok) throw new Error(r?.reason || T.puenteSinRespuesta);
    bitacora.anotar(T.pasoGymRespuesta(r.clases.length), "ajeno");
    aviso.textContent = T.datoDelGym(horaActual());
    return r.clases;
  } catch (error) {
    aviso.textContent = T.noSePudoGym(error.message);
    aviso.classList.add("error");
    bitacora.anotar(T.noSePudoGym(error.message), "alto");
    return null;
  }
}

function pintarClasesGym(clases) {
  const lista = $("#clases-gym");
  lista.replaceChildren();
  if (!clases) return;
  if (!clases.length) lista.append(nodo("li", "", T.sinClasesGym));
  const mias = new Set(App.page.verMisClases().map((c) => c.idClase));
  for (const clase of clases) {
    const fila = nodo("li", "fila");
    fila.append(
      nodo("time", "hora", clase.hora),
      nodo("span", "datos", `${clase.nombre} · ${clase.dia} · ${clase.lugares_libres ? T.libres(clase.lugares_libres, clase.capacidad_total) : T.lleno}`),
    );
    const apartada = mias.has(clase.id);
    const b = boton(apartada ? T.apartadaAqui : T.apartar, "boton secundario", () => apartar(clase, "#aviso-clases"));
    b.disabled = apartada || clase.lugares_libres < 1;
    fila.append(b);
    lista.append(fila);
  }
}

// Debe correr dentro del clic: abre la ventana del gimnasio.
function apartar(clase, selectorAviso) {
  bitacora.anotar(T.pasoVentana(`${T.apartar.toLowerCase()} ${clase.nombre}`), "ajeno");
  return puente.escribir("apartar_clase", { idClase: clase.id }).then(async (r) => {
    const aviso = $(selectorAviso);
    if (r?.ok) {
      App.page.registrarApartado(r);
      aviso.textContent = T.apartadoListo(r.clase, r.folio, r.lugares_libres);
      aviso.classList.remove("error");
      bitacora.anotar(T.pasoVentanaFin(aviso.textContent), "ajeno respuesta");
      // Se vuelve a leer: la lectura del gimnasio ya ve el apartado.
      const dia = $("#clases-dia").value;
      pintarClasesGym(await consultarClases(dia));
      aviso.textContent = T.apartadoListo(r.clase, r.folio, r.lugares_libres);
    } else {
      aviso.textContent = T.apartadoNo(r?.reason || T.puenteSinRespuesta);
      aviso.classList.add("error");
      bitacora.anotar(T.pasoVentanaFin(aviso.textContent), "alto");
    }
  });
}

// Debe correr dentro del clic: abre la ventana del gimnasio, donde se confirma.
function cancelar(clase) {
  bitacora.anotar(T.pasoVentana(`${T.cancelarAccion} ${clase.clase}`), "ajeno");
  return puente.escribir("cancelar_clase", { idClase: clase.folio }).then(async (r) => {
    const aviso = $("#aviso-clases");
    if (r?.ok) {
      App.page.quitarApartado({ folio: r.folio });
      aviso.textContent = T.canceladoListo(r.clase, r.lugares_libres);
      aviso.classList.remove("error");
      bitacora.anotar(T.pasoVentanaFin(aviso.textContent), "ajeno respuesta");
      // Se vuelve a leer para ver el lugar libre.
      const texto = aviso.textContent;
      pintarClasesGym(await consultarClases($("#clases-dia").value));
      aviso.textContent = texto;
    } else {
      aviso.textContent = T.canceladoNo(r?.reason || T.puenteSinRespuesta);
      aviso.classList.add("error");
      bitacora.anotar(T.pasoVentanaFin(aviso.textContent), "alto");
    }
  });
}

function pintarMisClases() {
  const lista = $("#mis-clases");
  lista.replaceChildren();
  const mias = App.page.verMisClases();
  if (!mias.length) lista.append(nodo("li", "vacio", T.misClasesVacia));
  for (const c of mias) {
    const fila = nodo("li", "fila mia");
    fila.append(nodo("span", "datos", T.miClase(c)), boton(T.cancelarBoton, "boton plano", () => cancelar(c)));
    lista.append(fila);
  }
}

// ---- Reloj, avisos y llamada --------------------------------------------------------
function entregarARecepcion() {
  const { estado } = App.page.verRetencion();
  const aviso = $("#aviso-demo");
  bitacora.anotar(T.pasoVentana(T.entregarRecepcion.toLowerCase()), "ajeno");
  return puente.escribir("avisar_recepcion", { diasSinVenir: diasSinVenir(estado), motivo: "sin_respuesta" }).then((r) => {
    if (r?.ok) {
      App.page.marcarRecepcion(r.referencia);
      aviso.textContent = T.recepcionLista(r.referencia);
      aviso.classList.remove("error");
    } else {
      aviso.textContent = T.recepcionNo(r?.reason || T.puenteSinRespuesta);
      aviso.classList.add("error");
    }
    bitacora.anotar(T.pasoVentanaFin(aviso.textContent), r?.ok ? "ajeno respuesta" : "alto");
  });
}

async function mostrarPropuesta() {
  const caja = $("#propuesta");
  caja.replaceChildren(nodo("p", "nota", T.consultando));
  const clases = await consultarClases("mañana");
  caja.replaceChildren();
  if (!clases) {
    caja.append(nodo("p", "aviso error", $("#aviso-clases").textContent));
    return;
  }
  const clase = elegirPropuesta(clases);
  if (!clase) {
    caja.append(nodo("p", "", T.sinPropuesta));
    return;
  }
  const linea = nodo("p", "", T.propuesta(clase));
  caja.append(linea, boton(T.apartar, "boton", () => apartar(clase, "#aviso-demo")));
}

// Trae los avisos que recepción aprobó para este socio: ventana corta del gimnasio y lectura por el puente.
async function revisarAvisosDelGimnasio() {
  const aviso = $("#aviso-demo");
  aviso.classList.remove("error");
  aviso.textContent = T.consultando;
  bitacora.anotar(T.pasoVentana(T.revisarAvisosGym.toLowerCase()), "ajeno");
  try {
    await puente.sincronizar();
    const r = await puente.leer("avisos_para_socio");
    const entrada = App.page.recibirAvisosGimnasio(r?.avisos || []);
    aviso.textContent = entrada.retenidos ? T.avisosGymRetenidos[entrada.retenidos] : T.avisosGymNuevos(entrada.nuevos);
  } catch (error) {
    aviso.textContent = error.message || T.puenteSinRespuesta;
    aviso.classList.add("error");
  }
}

function pintarLlamada() {
  const caja = $("#llamada");
  const { estado } = App.page.verRetencion();
  caja.hidden = estado.llamada !== "sonando";
  if (caja.hidden) return;
  const guion = nodo("p", "guion", T.llamadaGuion);
  guion.hidden = true;
  const opcionesContestada = nodo("div", "botones");
  opcionesContestada.hidden = true;
  opcionesContestada.append(
    boton(T.llamadaQuiereClase, "boton", () => { App.page.contestarLlamada(true); mostrarPropuesta(); }),
    boton(T.llamadaSinAvisos, "boton secundario", () => {
      App.page.contestarLlamada(true);
      App.page.guardarPreferencias({ avisosRegreso: false });
      $("#aviso-demo").textContent = T.avisosApagados;
    }),
    boton(T.llamadaColgar, "boton plano", () => { App.page.contestarLlamada(true); $("#aviso-demo").textContent = T.llamadaContestada; }),
  );
  const timbre = nodo("div", "botones");
  timbre.append(
    boton(T.llamadaContestar, "boton", () => {
      guion.hidden = false;
      opcionesContestada.hidden = false;
      timbre.hidden = true;
    }),
    boton(T.llamadaNoContestar, "boton secundario", () => {
      App.page.contestarLlamada(false);
      $("#aviso-demo").textContent = T.sinRespuesta;
      if (App.page.debeIrARecepcion()) entregarARecepcion();
    }),
  );
  caja.replaceChildren(nodo("h3", "", T.llamadaTitulo), nodo("p", "estado", T.llamadaDe), timbre, guion, opcionesContestada);
}

function pintarDemo() {
  const { estado, prefs, avisos } = App.page.verRetencion();
  $("#demo-dia").textContent = T.demoDia(estado.dia, diasSinVenir(estado));
  $("#demo-hora").value = String(estado.hora);
  const lista = $("#avisos");
  lista.replaceChildren();
  for (const r of App.page.ultimosRetenidos) lista.append(nodo("li", "alto", `${T.avisoTexto[r.tipo]} — ${T.retenido[r.motivo]}`));
  if (!avisos.length && !App.page.ultimosRetenidos.length) lista.append(nodo("li", "vacio", T.avisosVacia));
  for (const a of avisos) {
    const fila = nodo("li", "", `${T.avisoDia(a.dia)} · ${T.avisoTexto[a.tipo]}${a.tipo === "gimnasio" ? ` «${a.texto}»` : ""}`);
    if (a.tipo === "aviso2" && a.dia === estado.dia) fila.append(" ", boton(T.verPropuesta, "boton secundario", mostrarPropuesta));
    lista.append(fila);
  }
  if (App.page.debeIrARecepcion()) {
    const fila = nodo("li", "alto", T.recepcionPendiente);
    fila.append(" ", boton(T.entregarRecepcion, "boton secundario", entregarARecepcion));
    lista.prepend(fila);
  }
  const f = $("#prefs").elements;
  f.avisosRegreso.checked = prefs.avisosRegreso;
  f.recordarComida.checked = prefs.recordarComida;
  f.resumenDia.checked = prefs.resumenDia;
  f.canalPreferido.value = prefs.canalPreferido;
  f.silencioDesde.value = String(prefs.silencioDesde);
  f.silencioHasta.value = String(prefs.silencioHasta);
  pintarLlamada();
}

function prepararDemo() {
  opciones($("#demo-hora"), horas(), "10");
  const f = $("#prefs").elements;
  for (const canal of ["aviso", "llamada"]) f.canalPreferido.append(new Option(T.canales[canal], canal));
  opciones(f.silencioDesde, horas(), "22");
  opciones(f.silencioHasta, horas(), "7");
  opciones($("#clases-dia"), T.opcionesDia, "mañana");
  $("#prefs").addEventListener("change", () => {
    App.page.guardarPreferencias({
      avisosRegreso: f.avisosRegreso.checked,
      recordarComida: f.recordarComida.checked,
      resumenDia: f.resumenDia.checked,
      silencioDesde: f.silencioDesde.value,
      silencioHasta: f.silencioHasta.value,
      canalPreferido: f.canalPreferido.value,
    });
  });
  $("#revisar-avisos-gym").addEventListener("click", revisarAvisosDelGimnasio);
  $("#demo-hora").addEventListener("change", (e) => App.page.cambiarHora(e.target.value));
  $("#avanzar-dia").addEventListener("click", () => {
    $("#aviso-demo").textContent = "";
    $("#propuesta").replaceChildren();
    App.page.avanzarDia();
    // Si la llamada de ayer siguió sonando, este clic abre la ventana de recepción.
    if (App.page.debeIrARecepcion()) {
      $("#aviso-demo").textContent = T.sinRespuesta;
      entregarARecepcion();
    }
  });
  $("#fui-gym").addEventListener("click", () => {
    App.page.registrarAsistencia();
    $("#aviso-demo").textContent = T.guardado;
  });
  $("#reiniciar-demo").addEventListener("click", () => {
    App.page.reiniciarDemo();
    location.reload();
  });
  $("#consultar-clases").addEventListener("click", async () => {
    await puente.sincronizar(); // trae lo apartado en la página del gimnasio
    pintarClasesGym(await consultarClases($("#clases-dia").value));
  });
}

document.documentElement.lang = T.idioma;
document.title = T.tituloPagina;
for (const el of document.querySelectorAll("[data-t]")) el.textContent = T[el.dataset.t];
$("#agregar-comida").addEventListener("click", () => avisar("#aviso-comida", App.page.agregarComida({ momento: T.nuevaComida, texto: "—" })));
$("#agregar-ejercicio").addEventListener("click", () => avisar("#aviso-rutina", App.page.agregarEjercicio({ nombre: T.nuevoEjercicio, series: T.nuevasSeries })));
App.page.suscribir(() => {
  pintarRutina();
  pintarComidas();
  pintarCalculo();
  pintarMisClases();
  pintarDemo();
});
prepararDemo();
prepararMedidas();
pintarRutina();
pintarComidas();
pintarMisClases();
pintarDemo();
