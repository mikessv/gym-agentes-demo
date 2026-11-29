// Horario inventado. La posición es el día de la semana: 0 = domingo.
const c = (hora, nombre, minutos, cupo, ocupados) => ({ hora, nombre, minutos, cupo, ocupados });

export const HORARIO = [
  [c("09:00", "Movilidad", 45, 12, 5), c("11:00", "Ciclismo bajo techo", 50, 16, 11)],
  [c("07:00", "Funcional", 50, 14, 9), c("18:00", "Fuerza", 60, 10, 8), c("19:30", "Yoga", 60, 15, 6)],
  [c("07:00", "Ciclismo bajo techo", 50, 16, 16), c("18:30", "Boxeo recreativo", 60, 12, 7)],
  [c("07:00", "Funcional", 50, 14, 4), c("19:00", "Pilates", 50, 10, 9)],
  [c("07:00", "Fuerza", 60, 10, 3), c("18:30", "Ciclismo bajo techo", 50, 16, 12)],
  [c("07:00", "Yoga", 60, 15, 8), c("17:30", "Funcional", 50, 14, 14)],
  [c("09:00", "Boxeo recreativo", 60, 12, 5), c("10:30", "Fuerza", 60, 10, 6)],
];
