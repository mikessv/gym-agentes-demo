import { App } from "./app.js";
import { ACCIONES, NIVELES } from "./autonomia.js";
import { pedirConfirmacion } from "./dialogo.js";
import { detallesDeClase } from "./detalles.js";
import { T } from "./textos.js";

export { detallesDeClase };

function nodo(etiqueta, clase, texto) {
  const el = document.createElement(etiqueta);
  if (clase) el.className = clase;
  if (texto !== undefined) el.textContent = texto;
  return el;
}

async function alPulsarApartar(idClase) {
  const revision = App.page.revisarApartado({ idClase });
  const aviso = document.querySelector("#aviso");
  if (!revision.ok) {
    aviso.textContent = revision.reason;
    return;
  }
  const acepta = await pedirConfirmacion({
    titulo: T.dialogoTitulo, texto: T.dialogoTexto, si: T.dialogoSi, no: T.dialogoNo,
    detalles: detallesDeClase(revision.clase),
  });
  if (!acepta) return;
  const recibo = App.page.apartar({ idClase });
  if (!recibo.ok) aviso.textContent = recibo.reason;
}

async function alPulsarCancelar(idClase) {
  const revision = App.page.revisarCancelacion({ idClase });
  const aviso = document.querySelector("#aviso");
  if (!revision.ok) {
    aviso.textContent = revision.reason;
    return;
  }
  const acepta = await pedirConfirmacion({
    titulo: T.cancelarTitulo, texto: T.cancelarTexto, si: T.cancelarSi, no: T.cancelarNo,
    detalles: detallesDeClase(revision.clase),
  });
  if (!acepta) return;
  const recibo = App.page.cancelar({ idClase });
  if (!recibo.ok) aviso.textContent = recibo.reason;
}

function pintar() {
  const contenedor = document.querySelector("#clases");
  const { clases } = App.page.verClases();
  contenedor.replaceChildren();
  if (!clases.length) contenedor.append(nodo("p", "", T.sinClases));
  let dia = "";
  let lista = null;
  for (const clase of clases) {
    if (clase.dia !== dia) {
      dia = clase.dia;
      const grupo = nodo("section", "dia");
      lista = nodo("ul", "lista");
      grupo.append(nodo("h3", "", dia), lista);
      contenedor.append(grupo);
    }
    const fila = nodo("li", "fila");
    const datos = nodo("div", "datos");
    datos.append(
      nodo("strong", "", clase.nombre),
      nodo("span", "detalle", `${clase.minutos} ${T.minutos} · ${clase.lugares_libres ? T.libres(clase.lugares_libres, clase.capacidad_total) : T.lleno}`),
    );
    const boton = nodo("button", "boton secundario", clase.apartada ? T.apartada : T.apartar);
    boton.type = "button";
    boton.dataset.id = clase.id;
    boton.disabled = Boolean(clase.apartada) || clase.lugares_libres < 1;
    boton.addEventListener("click", () => alPulsarApartar(clase.id));
    fila.append(nodo("time", "hora", clase.hora), datos, boton);
    if (clase.apartada) {
      const cancelar = nodo("button", "boton plano", T.cancelarBoton);
      cancelar.type = "button";
      cancelar.dataset.cancelar = clase.id;
      cancelar.addEventListener("click", () => alPulsarCancelar(clase.id));
      fila.append(cancelar);
      fila.classList.add("con-cancelar");
    }
    lista.append(fila);
  }
}

function pintarRecepcion() {
  const lista = document.querySelector("#bandeja");
  const { casos } = App.recepcion.verBandeja();
  lista.replaceChildren();
  if (!casos.length) lista.append(nodo("li", "vacio", T.recepcionVacia));
  for (const caso of [...casos].reverse()) {
    const fila = nodo("li", caso.estado === "pendiente" ? "fila caso alto" : "fila caso");
    const estado = caso.estado === "pendiente" ? T.estadoPendiente : T.estadoAtendido;
    fila.append(nodo("span", "datos", T.casoLinea({ ...caso, estado })));
    if (caso.estado === "pendiente") {
      const boton = nodo("button", "boton secundario", T.atendido);
      boton.type = "button";
      boton.addEventListener("click", () => {
        App.recepcion.marcarAtendido({ numero: Number(caso.referencia.slice(4)) });
        pintarRecepcion();
      });
      fila.append(boton);
    }
    lista.append(fila);
  }
}

// Panel del dueño: un selector por acción. Se guarda al cambiarlo.
function pintarPanel() {
  const lista = document.querySelector("#panel-autonomia");
  const niveles = App.autonomia.todas();
  lista.replaceChildren();
  for (const [accion, regla] of Object.entries(ACCIONES)) {
    const fila = nodo("li", `fila caso nivel-${niveles[accion]}`);
    const etiqueta = nodo("label", "datos");
    const selector = nodo("select");
    selector.dataset.accion = accion;
    selector.setAttribute("aria-label", T.accionesPanel[accion]);
    for (const nivel of NIVELES) {
      const opcion = nodo("option", "", T.nivelesPanel[nivel]);
      opcion.value = nivel;
      selector.append(opcion);
    }
    selector.value = niveles[accion];
    selector.addEventListener("change", () => {
      const r = App.autonomia.cambiar(accion, selector.value);
      document.querySelector("#aviso-panel").textContent = r.ok ? T.panelGuardado(T.accionesPanel[accion], T.nivelesPanel[selector.value]) : r.reason;
      pintarPanel();
    });
    etiqueta.append(nodo("strong", "", T.accionesPanel[accion]));
    if (regla.irreversible) etiqueta.append(nodo("span", "detalle", T.panelIrreversible));
    fila.append(etiqueta, selector);
    lista.append(fila);
  }
}

// ---- Lista de riesgo de la semana ----------------------------------------------------------------------
function celda(fila, ...hijos) {
  const td = nodo("td");
  td.append(...hijos);
  fila.append(td);
  return td;
}

async function alAprobar(item) {
  const aviso = document.querySelector("#aviso-riesgo");
  const revision = App.lista.revisarEnvio(item.id);
  if (!revision.ok) {
    aviso.textContent = revision.reason;
    return;
  }
  const enviar = item.decision === "escribir";
  const acepta = await pedirConfirmacion({
    titulo: enviar ? T.enviarTitulo : T.llamarTitulo, texto: enviar ? T.enviarTexto : T.llamarTexto,
    si: enviar ? T.enviarSi : T.llamarSi, no: T.enviarNo,
    detalles: { [T.rotuloSocio]: item.nombre, [T.rotuloDecision]: T.decisiones[item.decision], ...(enviar ? { [T.rotuloMensaje]: item.mensaje } : {}) },
  });
  if (!acepta) return;
  const r = App.lista.aprobar(item.id);
  aviso.textContent = r.ok ? (enviar ? T.riesgoAvisoEnviado(item.nombre) : T.riesgoAvisoLlamada(item.nombre)) : r.reason;
}

function alEditar(item, area) {
  const r = App.lista.editarMensaje(item.id, area.value);
  if (!r.ok) document.querySelector("#aviso-riesgo").textContent = r.reason;
}

function pintarRiesgo() {
  const tabla = document.querySelector("#tabla-riesgo");
  const items = App.lista.items;
  tabla.replaceChildren();
  if (!items.length) {
    tabla.append(nodo("caption", "nota", T.riesgoVacia));
  } else {
    const cabecera = nodo("tr");
    for (const t of [T.colSocio, T.colRiesgo, T.colRazones, T.colDecision, T.colMensaje, T.colAcciones]) cabecera.append(nodo("th", "", t));
    cabecera.querySelectorAll("th").forEach((th) => th.setAttribute("scope", "col"));
    tabla.append(cabecera);
  }
  for (const item of items) {
    const fila = nodo("tr", `fila-riesgo ${item.estado}`);
    fila.dataset.socio = item.id;
    const socio = celda(fila, nodo("strong", "", item.nombre), nodo("span", "detalle", ` ${item.id}`));
    if (item.cancelacion_silenciosa) socio.append(nodo("br"), nodo("span", "etiqueta-silenciosa", T.silenciosa));
    celda(fila, nodo("span", `nivel-pill ${item.nivel}`, `${item.riesgo} · ${T.niveles[item.nivel]}`));
    const razones = nodo("ul", "razones");
    for (const r of item.razones) razones.append(nodo("li", "", r));
    celda(fila, razones);
    const decision = celda(fila, nodo("strong", "", item.decision ? T.decisiones[item.decision] : "—"));
    if (item.razon_decision) decision.append(nodo("br"), nodo("span", "detalle", item.razon_decision));
    const mensaje = celda(fila);
    if (item.decision === "escribir") {
      const area = nodo("textarea", "");
      area.value = item.mensaje;
      area.disabled = item.estado !== "propuesto";
      area.setAttribute("aria-label", T.editarMensajeEtiqueta(item.nombre));
      area.addEventListener("change", () => alEditar(item, area));
      mensaje.append(area, nodo("span", "detalle", T.mensajeOrigen[item.mensaje_origen] || ""));
    }
    const acciones = celda(fila);
    acciones.className = "acciones";
    if (item.estado === "propuesto") {
      if (item.decision === "escribir" || item.decision === "llamar") {
        const aprobar = nodo("button", "boton", item.decision === "escribir" ? T.aprobarEnviar : T.aprobarLlamada);
        aprobar.type = "button";
        aprobar.dataset.aprobar = item.id;
        aprobar.addEventListener("click", () => alAprobar(item));
        acciones.append(aprobar);
      }
      const descartar = nodo("button", "boton secundario", T.descartarBoton);
      descartar.type = "button";
      descartar.dataset.descartar = item.id;
      descartar.addEventListener("click", () => {
        App.lista.descartar(item.id);
        document.querySelector("#aviso-riesgo").textContent = T.riesgoDescartado(item.nombre);
      });
      acciones.append(descartar);
    } else if (item.estado === "descartado") {
      const deshacer = nodo("button", "boton plano", T.deshacerBoton);
      deshacer.type = "button";
      deshacer.dataset.deshacer = item.id;
      deshacer.addEventListener("click", () => App.lista.deshacer(item.id));
      acciones.append(nodo("span", "detalle", T.estadosRiesgo.descartado), deshacer);
    } else {
      acciones.append(nodo("span", "detalle", T.estadosRiesgo[item.estado]));
    }
    tabla.append(fila);
  }
  const bitacora = document.querySelector("#bitacora-riesgo");
  bitacora.replaceChildren();
  if (!App.lista.bitacora.length) bitacora.append(nodo("li", "vacio", T.bitacoraVacia));
  for (const entrada of App.lista.bitacora) bitacora.append(nodo("li", entrada.a === T.agentes.sitioSocio || entrada.de === T.agentes.sitioSocio ? "ajeno" : "", T.bitacoraLinea(entrada)));
}

async function alGenerar() {
  const boton = document.querySelector("#generar-riesgo");
  const aviso = document.querySelector("#aviso-riesgo");
  boton.disabled = true;
  aviso.textContent = "…";
  try {
    const r = await App.lista.generar({ permiso: () => pedirConfirmacion({ titulo: T.riesgoConfirmarTitulo, texto: T.riesgoConfirmarTexto, si: T.riesgoConfirmarSi, no: T.riesgoConfirmarNo }) });
    const hora = App.lista.ahora().toLocaleTimeString("es-MX", { hour: "2-digit", minute: "2-digit" });
    aviso.textContent = r.ok ? `${T.riesgoGenerada(r.total, hora)}${r.sin_preferencias ? ` ${r.sin_preferencias}` : ""}` : r.reason;
  } finally {
    boton.disabled = false;
  }
}

document.querySelector("#generar-riesgo").addEventListener("click", alGenerar);
App.lista.suscribir(pintarRiesgo);

// La ventana del gimnasio que abre la app del socio guarda en este mismo almacenamiento.
window.addEventListener("storage", () => {
  App.page.recargar();
  App.recepcion.recargar();
  App.lista.recargar();
  pintarRiesgo();
  pintar();
  pintarRecepcion();
  pintarPanel();
});

document.documentElement.lang = T.idioma;
document.title = T.tituloPagina;
for (const el of document.querySelectorAll("[data-t]")) el.textContent = T[el.dataset.t];
App.page.suscribir((recibo) => {
  document.querySelector("#aviso").textContent = recibo.cancelado ? T.canceladoAviso(recibo.clase) : T.folio(recibo.folio, recibo.clase);
  pintar();
});
pintar();
pintarRecepcion();
pintarPanel();
pintarRiesgo();
