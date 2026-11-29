import { App } from "./app.js";
import { T } from "./textos.js";

const $ = (selector) => document.querySelector(selector);

function nodo(etiqueta, clase, texto) {
  const el = document.createElement(etiqueta);
  if (clase) el.className = clase;
  if (texto !== undefined) el.textContent = texto;
  return el;
}

function avisar(selector, resultado) {
  const aviso = $(selector);
  aviso.textContent = resultado.ok ? T.guardado : resultado.reason;
  aviso.classList.toggle("error", !resultado.ok);
}

function pintarRutina() {
  const rutina = App.page.verRutina();
  $("#rutina-dia").textContent = `${rutina.hoy} · ${rutina.rutina}`;
  const lista = $("#rutina");
  lista.replaceChildren();
  if (!rutina.ejercicios.length) lista.append(nodo("li", "", T.rutinaVacia));
  for (const ejercicio of rutina.ejercicios) {
    const etiqueta = nodo("label", "ejercicio");
    const casilla = nodo("input");
    casilla.type = "checkbox";
    casilla.checked = ejercicio.hecho;
    casilla.addEventListener("change", () => {
      App.page.marcarEjercicio({ idEjercicio: ejercicio.id, hecho: casilla.checked });
    });
    etiqueta.append(casilla, nodo("span", "nombre", ejercicio.nombre), nodo("span", "detalle", ejercicio.series));
    const fila = nodo("li");
    fila.append(etiqueta);
    lista.append(fila);
  }
}

function campo(rotulo, valor, maximo, clase) {
  const etiqueta = nodo("label", clase);
  const entrada = nodo("input");
  entrada.value = valor;
  entrada.maxLength = maximo;
  etiqueta.append(nodo("span", "rotulo", rotulo), entrada);
  return { etiqueta, entrada };
}

function pintarComidas() {
  const contenedor = $("#comidas");
  contenedor.replaceChildren();
  for (const comida of App.page.verDieta().comidas) {
    const formulario = nodo("form", "comida");
    const momento = campo(T.momento, comida.momento, 30, "corto");
    const texto = campo(T.comida, comida.texto, 120, "largo");
    const guardar = nodo("button", "boton secundario", T.guardar);
    const quitar = nodo("button", "boton plano", T.quitar);
    quitar.type = "button";
    quitar.addEventListener("click", () => {
      avisar("#aviso-comida", App.page.quitarComida({ id: comida.id }));
      pintarComidas();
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

function prepararMedidas() {
  const formulario = $("#medidas");
  const medidas = App.page.verMedidas();
  formulario.elements.peso.value = medidas.peso;
  formulario.elements.grasa.value = medidas.grasa;
  formulario.addEventListener("submit", (evento) => {
    evento.preventDefault();
    avisar("#aviso-medidas", App.page.guardarMedidas({ peso: formulario.elements.peso.value, grasa: formulario.elements.grasa.value }));
  });
}

document.documentElement.lang = T.idioma;
document.title = T.tituloPagina;
for (const el of document.querySelectorAll("[data-t]")) el.textContent = T[el.dataset.t];
$("#agregar-comida").addEventListener("click", () => {
  avisar("#aviso-comida", App.page.agregarComida({ momento: T.nuevaComida, texto: "—" }));
  pintarComidas();
});
App.page.suscribir(pintarRutina);
pintarRutina();
pintarComidas();
prepararMedidas();
