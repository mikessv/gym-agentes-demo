// Datos inventados de un socio ficticio. La posición de la rutina es el día de la semana: 0 = domingo.
export const GIMNASIO = {
  nombre: "Gimnasio Demo",
  pagina: "http://127.0.0.1:8102/",
  puente: "http://127.0.0.1:8102/bridge/action-bridge.html",
  espejo: "http://127.0.0.1:8102/bridge/espejo.html",
};

const e = (id, nombre, series) => ({ id, nombre, series });

export const RUTINA = [
  { nombre: "Descanso activo", ejercicios: [e("caminata", "Caminata ligera", "30 min"), e("movilidad", "Movilidad de cadera y hombros", "10 min")] },
  { nombre: "Pierna", ejercicios: [e("sentadilla", "Sentadilla", "4 × 8"), e("prensa", "Prensa", "3 × 12"), e("pantorrilla", "Elevación de talones", "3 × 15")] },
  { nombre: "Espalda y bíceps", ejercicios: [e("jalon", "Jalón al pecho", "4 × 10"), e("remo", "Remo con mancuerna", "3 × 10"), e("curl", "Curl alterno", "3 × 12")] },
  { nombre: "Cardio y abdomen", ejercicios: [e("bici", "Bicicleta", "25 min"), e("plancha", "Plancha", "3 × 40 s"), e("giro", "Giro ruso", "3 × 20")] },
  { nombre: "Pecho y tríceps", ejercicios: [e("press", "Press con mancuernas", "4 × 8"), e("aperturas", "Aperturas", "3 × 12"), e("polea", "Extensión en polea", "3 × 12")] },
  { nombre: "Cuerpo completo", ejercicios: [e("zancada", "Zancadas", "3 × 10 por pierna"), e("flexion", "Lagartijas", "3 × 10"), e("kettle", "Balanceo con pesa rusa", "3 × 15")] },
  { nombre: "Hombro y abdomen", ejercicios: [e("militar", "Press de hombro", "4 × 8"), e("lateral", "Elevaciones laterales", "3 × 15"), e("hueco", "Posición hueca", "3 × 30 s")] },
];

export const COMIDAS = [
  { id: 1, momento: "Desayuno", texto: "Avena con plátano y nueces" },
  { id: 2, momento: "Comida", texto: "Pollo a la plancha, arroz y ensalada" },
  { id: 3, momento: "Cena", texto: "Yogur natural con fresas" },
];

// Medidas de ejemplo de un socio ficticio.
export const MEDIDAS = { peso: 68.5, grasa: 22.4, altura: 170, cintura: 82, cuello: 37, cadera: null, edad: 29, sexo: "hombre", actividad: "media", objetivo: "mantener" };
