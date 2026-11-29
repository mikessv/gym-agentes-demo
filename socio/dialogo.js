// Diálogo de confirmación del sitio. Lo usan el botón de la página y el asistente.
export function pedirConfirmacion({ titulo, texto, si, no, detalles = {} }) {
  return new Promise((resolver) => {
    const dialogo = document.createElement("dialog");
    dialogo.className = "confirmacion";
    const encabezado = document.createElement("h2");
    encabezado.textContent = titulo;
    encabezado.tabIndex = -1;
    encabezado.autofocus = true;
    const parrafo = document.createElement("p");
    parrafo.textContent = texto;
    const lista = document.createElement("dl");
    for (const [rotulo, valor] of Object.entries(detalles)) {
      const t = document.createElement("dt");
      t.textContent = rotulo;
      const d = document.createElement("dd");
      d.textContent = String(valor);
      lista.append(t, d);
    }
    const aceptar = document.createElement("button");
    aceptar.type = "button";
    aceptar.className = "boton";
    aceptar.textContent = si;
    aceptar.addEventListener("click", () => dialogo.close("si"));
    const rechazar = document.createElement("button");
    rechazar.type = "button";
    rechazar.className = "boton secundario";
    rechazar.textContent = no;
    rechazar.addEventListener("click", () => dialogo.close("no"));
    dialogo.addEventListener("close", () => {
      dialogo.remove();
      resolver(dialogo.returnValue === "si");
    });
    dialogo.append(encabezado, parrafo, lista, aceptar, rechazar);
    document.body.append(dialogo);
    dialogo.showModal();
  });
}
