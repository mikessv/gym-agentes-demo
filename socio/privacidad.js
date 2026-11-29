// Filtro de salida: revisa cada pregunta dirigida a otro sitio antes de enviarla.
// Si menciona peso, grasa o comida, se detiene. Prefiere detener de más que dejar pasar.

const TERMINOS = /\b(peso|pesas? corporal|kg|kgs|kilos?|kilogramos?|libras|grasa|imc|dietas?|comidas?|comer|como de|desayun\w*|almuerz\w*|colacion\w*|cenas?|calori\w*|kcal|proteina\w*|carbohidrat\w*|aliment\w*|nutri\w*|medidas|cintura|weight|body fat|diet|meals?)\b|%/;

// Palabras de las comidas que también aparecen en preguntas normales sobre clases.
const COMUNES = new Set(["para", "como", "pero", "antes", "despues", "noche", "tarde", "manana", "hora", "clase", "clases", "gimnasio", "semana", "natural", "plancha"]);

export function normalizar(texto) {
  return String(texto ?? "").normalize("NFD").replace(/[̀-ͯ]/g, "").toLowerCase();
}

export function revisarSalida(texto, privados = { numeros: [], textos: [] }) {
  const limpio = normalizar(texto);
  if (TERMINOS.test(limpio)) return { ok: false, motivo: "termino" };
  for (const numero of privados.numeros.map(Number).filter(Number.isFinite)) {
    // Los enteros pequeños se confunden con fechas y horas; ya los cubren las palabras y el signo %.
    if (Number.isInteger(numero) && numero <= 31) continue;
    const patron = String(numero).replace(".", "[.,]");
    // No cuenta si es parte de una hora o de un número más largo.
    if (new RegExp(`(?<![0-9]|[0-9]:)${patron}(?![0-9]|:[0-9])`).test(limpio)) return { ok: false, motivo: "medida" };
  }
  const palabras = new Set(limpio.split(/[^a-z0-9]+/));
  for (const comida of privados.textos) {
    for (const palabra of normalizar(comida).split(/[^a-z0-9]+/)) {
      if (palabra.length >= 4 && !COMUNES.has(palabra) && palabras.has(palabra)) return { ok: false, motivo: "comida" };
    }
  }
  return { ok: true };
}
