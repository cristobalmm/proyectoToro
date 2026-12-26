import type { GuideExerciseId } from "@coach/core";

/** Cómo se hace cada ejercicio de la guía, en una frase (ADR 0045). Explicación general: no reemplaza a quien te corrija. */
export const EXERCISE_HOW: Record<GuideExerciseId, string> = {
  bench_press: "Acostado en el banco con los pies en el suelo, baja la barra controlada hasta el pecho y empújala hacia arriba.",
  squat: "Con los pies al ancho de los hombros, baja como si te sentaras en una silla, con la espalda firme, y sube empujando el suelo.",
  deadlift: "Con la barra pegada a las piernas y la espalda firme, levántala estirando piernas y caderas a la vez.",
  lat_pulldown: "Sentado en la máquina, tira la barra hacia la parte alta del pecho bajando los codos, y vuelve lento.",
  seated_row: "Sentado con la espalda recta, tira del agarre hacia el abdomen llevando los codos atrás, y vuelve lento.",
  hip_thrust: "Con la espalda alta apoyada en un banco y los pies en el suelo, sube la cadera hasta quedar recto y baja lento.",
  overhead_press: "De pie o sentado, empuja el peso desde los hombros hacia arriba sin arquear la espalda.",
  biceps_curl: "Con los codos pegados al cuerpo, dobla los brazos para subir el peso y bájalo lento.",
  triceps_extension: "En la polea, con los codos pegados al cuerpo, estira los brazos hacia abajo y vuelve lento.",
  leg_press: "Sentado en la máquina, con la espalda apoyada, baja la plataforma doblando las rodillas y empújala sin estirarlas de golpe.",
  lunge: "Da un paso largo hacia adelante, baja la rodilla de atrás cerca del suelo y vuelve empujando con la pierna de adelante.",
  pull_up: "Colgado de la barra, sube hasta pasar el mentón y baja lento.",
  dip: "Apoyado en las barras paralelas, baja doblando los codos hasta donde estés cómodo y empuja hacia arriba.",
  lateral_raise: "De pie, con un peso liviano en cada mano, sube los brazos por los lados hasta la altura de los hombros y baja lento.",
  crunch: "Acostado con las rodillas dobladas, levanta solo la parte alta de la espalda, sin tirar del cuello.",
  push_up: "Con las manos bajo los hombros y el cuerpo recto, baja el pecho y empuja. Más fácil: apoya las rodillas, o las manos en un banco firme.",
  step_up: "Sube a un escalón firme con una pierna, estírala arriba y baja lento.",
  plank: "Apoya antebrazos y pies, con el cuerpo recto, y aguanta sin dejar caer la cadera. Más fácil: apoya las rodillas.",
};
