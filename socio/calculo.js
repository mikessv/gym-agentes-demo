// Cálculo orientativo de grasa corporal y macros. No es consejo médico ni sustituye a un
// profesional de la salud. Fórmulas públicas: Marina de EE. UU. (grasa) y Mifflin-St Jeor.
export const ACTIVIDAD = { baja: 1.2, ligera: 1.375, media: 1.55, alta: 1.725 };
export const OBJETIVO = { bajar: -0.15, mantener: 0, subir: 0.1 };

const redondo = (n, d = 0) => Math.round(n * 10 ** d) / 10 ** d;

export function calculoOrientativo(m = {}) {
  const peso = Number(m.peso);
  const altura = Number(m.altura);
  const cintura = Number(m.cintura);
  const cuello = Number(m.cuello);
  const cadera = Number(m.cadera);
  const edad = Number(m.edad);
  const faltan = [];
  if (!(peso >= 30 && peso <= 300)) faltan.push("peso");
  if (!(altura >= 120 && altura <= 230)) faltan.push("altura");
  if (!(edad >= 15 && edad <= 100)) faltan.push("edad");
  if (!["hombre", "mujer"].includes(m.sexo)) faltan.push("sexo");
  if (!ACTIVIDAD[m.actividad]) faltan.push("actividad");
  if (!(m.objetivo in OBJETIVO)) faltan.push("objetivo");
  if (faltan.length) return { ok: false, faltan };

  let grasa = null;
  const log = Math.log10;
  if (m.sexo === "hombre" && cintura > cuello && cuello > 0) {
    grasa = 495 / (1.0324 - 0.19077 * log(cintura - cuello) + 0.15456 * log(altura)) - 450;
  } else if (m.sexo === "mujer" && cintura + cadera > cuello && cuello > 0 && cadera > 0) {
    grasa = 495 / (1.29579 - 0.35004 * log(cintura + cadera - cuello) + 0.221 * log(altura)) - 450;
  }
  if (grasa !== null && !(grasa >= 2 && grasa <= 70)) grasa = null;

  const basal = 10 * peso + 6.25 * altura - 5 * edad + (m.sexo === "hombre" ? 5 : -161);
  const kcal = basal * ACTIVIDAD[m.actividad] * (1 + OBJETIVO[m.objetivo]);
  const proteina = 1.8 * peso;
  const grasas = (kcal * 0.25) / 9;
  const carbohidratos = Math.max(0, (kcal - proteina * 4 - grasas * 9) / 4);
  return {
    ok: true,
    grasa: grasa === null ? null : redondo(grasa, 1),
    kcal: redondo(kcal),
    proteina_g: redondo(proteina),
    grasas_g: redondo(grasas),
    carbohidratos_g: redondo(carbohidratos),
  };
}
