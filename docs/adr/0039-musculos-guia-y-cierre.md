# ADR 0039: Músculos por deporte, qué hacer en la sesión y cierre de semana

- **Estado:** propuesto (25 dic 2026). Amplía ADR 0019 §4 y ADR 0021 §3. Fuentes: investigación §8 (F50–F75).

## Contexto
El dueño pidió que el plan considere qué músculos trabaja cada deporte y el estado físico, y que al final de la semana
la app diga, de forma específica, motivadora **y sin mentir**, por qué fue una buena semana ("el lunes trabajaste
pecho, el miércoles piernas en el trekking…"). Además, la sesión decía deporte, minutos e intensidad, pero no qué hacer.

## Decisión
1. **Un mapa de 9 grupos** (`muscles.ts`): pecho, espalda, hombros, brazos, core, glúteos, cuádriceps, isquiotibiales y
   pantorrillas, cada uno *principal* o de *apoyo* según el deporte o el ejercicio. El gimnasio depende de los ejercicios
   que anotas; el peso corporal queda como "no se sabe".
2. **Qué hacer en la sesión** (`session-guide.ts`): calentamiento, parte principal y vuelta a la calma que suman los
   minutos planificados. En tenis y fútbol el calentamiento va **antes** del partido: su duración es fija. En gimnasio y
   peso corporal elige ejercicios de los grupos que menos trabajaste en 7 días y evita lo que cargaste ayer.
3. **Cierre de semana** (`week-recap.ts`): se calcula siempre desde tus registros y no se guarda, así una sesión anotada
   tarde lo corrige solo. Aparece en Inicio el domingo, cuando no queda nada pendiente hoy, y el lunes y martes sobre la
   semana anterior. Sin registros no aparece. Si quedan sesiones sin marcar (ADR 0035), va después de "¿La hiciste?", dice
   "Llevas 3 de 4 días" y no habla de faltas ni de grupos que faltaron.
4. **Honestidad:** "buena semana" solo si cumpliste la meta. El apoyo no se presenta como trabajo principal (la natación
   usa el core para estabilizar). Con sesiones sin ejercicios anotados no se dice qué grupo faltó.
5. **El plan** usará el mismo mapa para elegir y ordenar deportes, en un PR aparte (después de los cambios de intensidad).

## Límites
- La base no guarda qué meta tenías cada semana. Si aceptas una progresión de días, la semana pasada se cierra con la meta
  anterior; si la cambias a mano en Ajustes, el cierre usa la nueva (igual que la racha).
- "Sin ser el foco" no significa que un grupo no trabajó: solo que ningún estudio usado lo pone como principal.
- La guía aparece en las sesiones pendientes de hoy: depende de lo que hiciste estos días.

## Consecuencias
- Sin migración y sin IA. Core devuelve códigos y números; la web pone el texto.
- Los 15 ejercicios de la lista común ahora tienen fuente y dicen qué trabajan. Los que escribes tú, no.
- El reparto en principal y apoyo es una clasificación nuestra sobre estudios chicos: se revisa en un solo archivo.
