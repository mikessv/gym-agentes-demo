import { App } from "./app.js";
import { pedirConfirmacion } from "./dialogo.js";
import { T } from "./textos.js";

export function detallesDeClase(clase) {
  return {
    [T.rotuloClase]: clase.nombre,
    [T.rotuloCuando]: `${clase.dia}, ${clase.hora}`,
    [T.rotuloLibres]: clase.lugares_libres,
  };
}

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
      nodo("span", "detalle", `${clase.minutos} ${T.minutos} · ${clase.lugares_libres ? T.libres(clase.lugares_libres, clase.cupo) : T.lleno}`),
    );
    const boton = nodo("button", "boton secundario", clase.apartada ? T.apartada : T.apartar);
    boton.type = "button";
    boton.dataset.id = clase.id;
    boton.disabled = Boolean(clase.apartada) || clase.lugares_libres < 1;
    boton.addEventListener("click", () => alPulsarApartar(clase.id));
    fila.append(nodo("time", "hora", clase.hora), datos, boton);
    lista.append(fila);
  }
}

document.documentElement.lang = T.idioma;
document.title = T.tituloPagina;
for (const el of document.querySelectorAll("[data-t]")) el.textContent = T[el.dataset.t];
App.page.suscribir((recibo) => {
  document.querySelector("#aviso").textContent = T.folio(recibo.folio, recibo.clase);
  pintar();
});
pintar();
