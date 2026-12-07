# Conocimiento por deporte: borrador para revisión

**Estado:** revisado por el dueño del proyecto el 7 de diciembre de 2026 (decisiones al final de cada sección).
**Regla:** cada afirmación que la app muestre debe tener una fuente de esta lista. Lo que no tiene fuente
no se muestra. Fuentes consultadas el 5 de diciembre de 2026.

---

## 1. Cuánto moverse (la meta de la semana)

- **OMS 2020**: los adultos deberían hacer **150–300 min de actividad aeróbica moderada, o 75–150 min de
  vigorosa**, o una combinación equivalente, por semana. También recomienda actividad de fortalecimiento
  muscular regular. Hacer algo es mejor que nada, y más es mejor. [F1]
- **Qué cuenta como moderado o vigoroso** (CDC): la natación recreativa y el tenis de dobles son
  moderados; nadar vueltas y el tenis de singles son vigorosos. [F2]

> **Decisión 1 (resuelta):** los 150 minutos no motivan como meta personal. La app muestra **tres métricas**
> en un carrusel horizontal, cada una con un (i) que explica cómo se calcula (ADR 0016):
> **constancia** (días entrenados vs. días meta, y racha de semanas), **puntos de esfuerzo** (MET × minutos,
> así la intensidad cuenta sola) y **rendimiento por deporte** (ritmo por 100 m, metros por semana y mes).
> La recomendación de la OMS queda como referencia informativa en Progreso.

## 2. Qué trabaja cada deporte

### Natación (crol)
- Los estudios con electromiografía (EMG) del crol miden sobre todo músculos del tren superior: **trapecio
  superior, dorsal ancho, pectoral mayor, deltoides anterior y posterior, tríceps y bíceps**. [F3]
- También hay mediciones en piernas: **recto femoral, bíceps femoral, gastrocnemio y tibial anterior**. [F4]
- Ojo: la misma revisión advierte que la investigación se ha concentrado en los brazos y que falta estudiar
  mejor el aporte de piernas y tronco. [F4] La app no va a decir "la natación trabaja todo el cuerpo por
  igual".
- **Salud**: en una cohorte de 80.306 adultos británicos, nadar se asoció a un riesgo de muerte por cualquier
  causa 28% menor (HR 0,72) y por enfermedad cardiovascular 41% menor (HR 0,59). [F5]

### Tenis
- **Saque**: es una cadena cinética. La fuerza nace en las piernas (**cuádriceps, isquiotibiales, rotadores
  de cadera**) y sube por el tronco hasta el brazo. [F6] En el hombro se activan el **deltoides** y el
  **manguito rotador** (supraespinoso, infraespinoso, redondo menor). [F7]
- **Derecha (forehand)**: la velocidad de la raqueta viene principalmente de la **rotación de pelvis y tronco**
  y de la aducción horizontal y rotación interna del hombro. [F8]
- **Antebrazo**: los extensores de la muñeca predominan en la mayoría de los golpes. [F9]
- **Salud**: en la misma cohorte, los deportes de raqueta se asociaron a un riesgo de muerte por cualquier
  causa 47% menor (HR 0,53) y cardiovascular 56% menor (HR 0,44). [F5]

### Trote
- En esa cohorte, el trote no mostró una asociación significativa una vez ajustados los demás factores. [F5]
  La app no va a afirmar beneficios de mortalidad para el trote basándose en este estudio.

### Advertencia sobre los estudios de salud
Son **asociaciones observacionales**, no prueban que el deporte cause el beneficio (por ejemplo, quienes
juegan tenis pueden tener otros hábitos sanos). La app las presenta como "se asocia con", nunca como
"te va a dar".

## 3. Energía gastada (requiere tu peso)

- **MET**: múltiplo del gasto en reposo; el *Compendium* define 1 MET = 3,5 ml O₂/kg/min. [F10]
- **Fórmula** (estándar ACSM): `kcal/min = MET × 3,5 × peso (kg) / 200`. [F11]
- **Límite honesto**: es una **estimación**. El gasto real en reposo de cada persona suele ser distinto de
  3,5 ml/kg/min. [F12] La app mostrará "≈ 420 kcal (estimado)" y nunca decimales falsos.
- Los valores del *Compendium* 2024 son para adultos de 19–59 años. [F13]

### MET por deporte e intensidad de la app

| App | Natación [F14] | Tenis [F15] | Trote [F16] | Peso corporal [F17] |
|---|---|---|---|---|
| Suave | 5,8 — vueltas, crol lento, recreativo (18240) | 4,5 — dobles (15685) | 6,0 — trote/caminata (12010) | 2,8 — liviano: abdominales, plancha (02024) |
| Moderado | 8,0 — crol a velocidad media, ~46 m/min (18290) | 6,8 — general, esfuerzo moderado (15675) | 7,5 — trote general, ritmo propio (12020) | 3,8 — moderado: flexiones, estocadas (02022) |
| Intenso | 9,8 — vueltas, crol rápido (18230) | 8,0 — competitivo (15676) | 9,3 — ~10 km/h (12050) | 7,5 — vigoroso: burpees, saltos (02020) |

> **Decisión 2 (resuelta):**
> - **Natación**: se registra el tiempo y, opcionalmente, la distancia. Con distancia, el MET sale de la
>   **velocidad** usando las filas de crol del *Compendium* [F14]: hasta 41 m/min → 5,8 (18292, crol lento
>   30–45 yd/min); 41–57 m/min → 8,0 (18290, ~50 yd/min); 57–82 m/min → 10,5 (18280, ~75 yd/min);
>   más de 82 m/min → 14,5 (18294, élite). Cortes: 41 m/min es el límite superior de la fila lenta (45 yd/min);
>   57 m/min es el punto medio entre 50 y 75 yd/min; 82 m/min es el límite inferior de la fila élite (90 yd/min).
>   El ritmo promedio incluye las pausas, así que la estimación queda por debajo (conservadora), y la app lo dice.
>   Sin distancia, se usa la intensidad 1–3 de la tabla de arriba.
> - **Tenis**: intensidad del 1 al 3 → 4,5 / 6,8 / 8,0 (tabla de arriba).
> - El *Compendium* pide no modificar sus valores ni promediar filas [F10]: por eso se usan tramos y no
>   una interpolación.

**Ejemplo** (70 kg, 45 min de natación moderada): 8,0 × 3,5 × 70 / 200 × 45 ≈ **441 kcal (estimado)**.

## 4. Peso y actividad física (lo que la app dirá y no dirá)

- **ACSM 2009**: 150–250 min/semana de actividad moderada **previenen subir de peso**, pero solo dan una
  **baja modesta**; bajas clínicamente significativas se asocian a más de 250 min/semana. [F18]
- Una revisión estima que programas aeróbicos dentro de las recomendaciones dan, en promedio, **~2 kg** de
  baja, con mucha variación entre personas, y que hay muchos beneficios de salud **aunque el peso no cambie**. [F19]
- **IMC**: no distingue músculo de grasa. En 622 atletas hombres, más del 25% salió con sobrepeso u obesidad
  por IMC, pero menos del 4% al medir la grasa con más precisión. [F20] La app puede mostrar el IMC con esa
  advertencia, pero **no lo usará para concluir nada** sobre tu salud.

**Lo que la app dirá**: tu energía estimada por sesión y por semana, y tu peso en el tiempo junto a tus
minutos, si los registras. **Lo que no dirá**: diagnósticos, "peso ideal" ni promesas de bajar de peso.

> **Decisión 3 (resuelta):** recordatorio cada 4 semanas (decisión de producto, no sale de una fuente).
> El peso es opcional; sin él la app funciona completa, sin energía estimada.

---

## Fuentes

- **[F1]** Bull FC et al. *World Health Organization 2020 guidelines on physical activity and sedentary behaviour.* Br J Sports Med 2020;54:1451–1462. https://pmc.ncbi.nlm.nih.gov/articles/PMC7719906/
- **[F2]** CDC. *How to Measure Physical Activity Intensity.* https://www.cdc.gov/physicalactivity/basics/measuring/
- **[F3]** Estudio EMG de crol en siete músculos del tren superior. MDPI. https://www.mdpi.com/3524878
- **[F4]** Kwok WY, So BCL, Ng SMS. *Underwater Surface Electromyography for the Evaluation of Muscle Activity during Front Crawl Swimming: A Systematic Review.* J Sports Sci Med 2023;22(1):1–16. https://doi.org/10.52082/jssm.2023.1
- **[F5]** Oja P et al. *Associations of specific types of sports and exercise with all-cause and cardiovascular-disease mortality: a cohort study of 80 306 British adults.* Br J Sports Med 2017;51(10):812–817. https://doi.org/10.1136/bjsports-2016-096822
- **[F6]** *The tennis serve* (revisión de biomecánica y cadena cinética). https://pmc.ncbi.nlm.nih.gov/articles/PMC3445225
- **[F7]** Kibler WB et al. *Muscle activation in coupled scapulohumeral motions in the high performance tennis serve.* Br J Sports Med 2007;41(11):745–749. https://pmc.ncbi.nlm.nih.gov/articles/PMC2465270
- **[F8]** Reid M, Elliott B, Crespo M. *Mechanics and Learning Practices Associated with the Tennis Forehand: A Review.* J Sports Sci Med 2013;12(2):225–231. https://pmc.ncbi.nlm.nih.gov/articles/PMC3761830
- **[F9]** *Electromyographic Assessment of Forearm Muscle Function in Tennis Players With and Without Lateral Epicondylitis.* Liverpool Hope University. https://hira.hope.ac.uk/610/
- **[F10]** Herrmann SD et al. *2024 Adult Compendium of Physical Activities.* J Sport Health Sci 2024;13(1):6–12. https://pmc.ncbi.nlm.nih.gov/articles/PMC10818145/
- **[F11]** ACSM, fórmulas metabólicas: METs a kcal/min = MET × 3,5 × kg / 200. https://www.depts.ttu.edu/ksm/_documents/grad/acsm_comps/6c-23-2013_HFI_Metabolic_Calculations.pdf
- **[F12]** NASM. *Metabolic equivalents.* https://blog.nasm.org/metabolic-equivalents-for-weight-loss
- **[F13]** = F10 (rango de edad 19–59).
- **[F14]** Compendium 2024, actividades acuáticas. https://pacompendium.com/water-activities/
- **[F15]** Compendium 2024, deportes. https://pacompendium.com/sports/
- **[F16]** Compendium 2024, carrera. https://pacompendium.com/running/
- **[F17]** Compendium 2024, ejercicio de acondicionamiento. https://pacompendium.com/conditioning-exercise
- **[F18]** Donnelly JE et al. *ACSM Position Stand: Appropriate physical activity intervention strategies for weight loss and prevention of weight regain for adults.* Med Sci Sports Exerc 2009;41(2):459–471. https://pubmed.ncbi.nlm.nih.gov/19127177/
- **[F19]** *Physical activity and exercise training in the prevention of weight gain, weight loss, weight maintenance and the obesity paradox.* https://pmc.ncbi.nlm.nih.gov/articles/PMC3925973
- **[F20]** Estudio en 622 atletas hombres, European Congress on Obesity 2025. https://www.scimex.org/newsfeed/bmi-is-not-a-good-guide-to-obesity-in-male-athletes
