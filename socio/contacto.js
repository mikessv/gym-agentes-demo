// Lo único que esta app le dice al gimnasio sobre cómo contactar al socio. Tres campos, nada más:
//   avisos_activos  : si tiene encendidos los avisos para volver
//   canal_preferido : 'aviso' o 'llamada'
//   horario_silencio: si en este momento está dentro de su horario de silencio
// Nunca peso, medidas, comida ni rutina. Una prueba revisa que no se cuele ningún otro campo.
import { enSilencio } from "./retencion.js";

export const CAMPOS_CONTACTO = ["avisos_activos", "canal_preferido", "horario_silencio"];
export const CANALES = ["aviso", "llamada"];
export const CLAVE_ESPEJO = "gimnasio-demo.espejo-preferencias";
export const FRESCURA_MS = 120_000; // lo copiado hace más de 2 minutos ya no se entrega

export function preferenciasDeContacto({ prefs, retencion }) {
  return {
    avisos_activos: prefs.avisosRegreso === true,
    canal_preferido: CANALES.includes(prefs.canalPreferido) ? prefs.canalPreferido : "aviso",
    horario_silencio: enSilencio(retencion.hora, prefs),
  };
}

// Quita todo lo que no sea de los tres campos (por si alguien le pasa de más).
export function soloContacto(dato) {
  if (!dato || typeof dato !== "object") return null;
  const { avisos_activos: a, canal_preferido: c, horario_silencio: h } = dato;
  if (typeof a !== "boolean" || typeof h !== "boolean" || !CANALES.includes(c)) return null;
  return { avisos_activos: a, canal_preferido: c, horario_silencio: h };
}
