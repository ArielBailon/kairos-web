# Feature: Orden y fatiga en peso y reps

**From build-plan:** feature 55a
**Build attempt:** 1
**Branch:** `feature/orden-y-fatiga-en-peso-y-reps`
**Status:** verified

## Goal

La sugerencia de peso y reps toma en cuenta en qué orden se hicieron de verdad
los ejercicios y cuánta fatiga había. Rendir menos por llegar cansado repite el
peso en vez de bajarlo, y una última serie floja deja de contar como fallo.

## Requirements

Del build plan (55 y 55a), palabra por palabra:

> 55. Progresión con orden real y fatiga - la sugerencia de la
> próxima sesión toma en cuenta el orden en que se hicieron los
> ejercicios y la fatiga acumulada. Sin migración ni cambios en la
> forma de la API.

> 55a. Orden y fatiga en peso y reps - fatiga previa según la
> hora de cada ✓, última serie tolerada, sesiones comparables y
> las mismas reglas en sesión, resumen y estado de progresión.

De `decisions.md`:

- [55] Progresión que toma en cuenta el orden real y la fatiga: «La sugerencia de la próxima sesión (subir, mantener o bajar peso, reps y número de series) debe tomar en cuenta en qué orden hice de verdad los ejercicios y cuánta fatiga llevaba. Lo ideal es seguir el orden de la rutina, pero a veces la máquina está ocupada y hago los ejercicios según disponibilidad. Rendir menos por llegar cansado no es estancarse.» (2026-12-28).
- [55] «Se usa el orden real, no solo el planeado.» «La fatiga cuenta para la sugerencia de la siguiente sesión. No se recalcula a mitad del entreno.» «La app puede cambiar también el número de series.» (2026-12-28).
- [55] Las reglas numeradas de la 55 son su propuesta del 2026-12-28 con los ajustes de las respuestas; «usa todas las recomendadas» aprueba todas las recomendaciones (2026-12-28).
- [55] «No cambies la forma de la API ni agregues valores a suggestion.status o suggestion.mode: la app Android instalada falla al leer un status desconocido. Los cambios de series se ven en suggestion.sets, en las filas de la sesión y en `reason`.»
- [55] «La hora de cada ✓ y las series de cada sesión ya se guardan, así que no debería hacer falta una migración. Si crees que sí, pregúntame antes.» «El motor sigue siendo puro y determinista.»
- [55a] Regla 1: «Fatiga previa de un ejercicio = series completadas de otros ejercicios de esa sesión antes de su primer ✓, según completedAt. Si falta la hora, usar `order`. Todas las series valen lo mismo; no ponderar por músculo por ahora.»
- [55a] Regla 2: «Se compara con la fatiga planeada para la próxima vez: las series de los ejercicios que van antes en la rutina. Diferencia relevante inicial: 6 series o más.»
- [55a] Regla 3: «Si solo la última serie queda bajo repMin, por 1 o 2 reps, y hay al menos otras dos en rango, no cuenta como fallo.»
- [55a] Regla 4: «Llegué más cansado de lo planeado y rendí menos: HOLD. Esa sesión no cuenta para DELOAD_LOAD, STALLED ni para quitar series. Si aun así llegué al tope, sube normal.»
- [55a] Regla 4, recomendación aprobada: rendir menos es fallar el rango, usar menos peso, o hacer menos reps totales con el mismo peso y las mismas series. Se repite el peso de la última sesión con fatiga normal, no el que se bajó por cansancio (2026-12-28).
- [55a] Regla 5: «Llegué más fresco de lo planeado y toqué el tope: confirmar una sesión más antes de subir.» Los ejercicios SLOW y PROTECTED siguen necesitando dos sesiones en el tope, no tres.
- [55a] Propuestas de la spec, aprobadas al ejecutar `/implement` sin cambios: si se llegó cansado se repite el mayor entre el peso de esa sesión y el de la última con fatiga normal; en PROTECTED con RIR bajo el objetivo manda primero su regla; el texto dice «Lo hiciste más tarde, con más fatiga» (2026-12-28).
- [55a, 55b] Recomendación aprobada: «dos sesiones seguidas» son dos días de entreno con fatiga comparable, no dos ejercicios pegados; se saltan los no comparables y se leen más de 5 sesiones de historial (2026-12-28).
- [55a, 55b] Recomendación aprobada: quedarse bajo el rango se juzga con el rango del día en que se hizo; el tope, con el rango del próximo día (2026-12-28).
- [55a, 55b] Recomendación aprobada: quedarse corto cuenta como sesión mala si el RIR de la última serie es igual o menor al objetivo, o no está anotado. Con RIR mayor al objetivo se paró antes de tiempo: no cuenta y se repite el peso (2026-12-28).
- [55a, 55b] F-02, cada día progresa con sus propias sesiones comparables: si el ejercicio se hizo donde tocaba ese día, no cuenta como llegar cansado (ni fresco) para otro día. El «repite el peso» queda para cuando de verdad cambió el orden: «sí, aplica la recomendada» (2026-12-28).
- [55a, 55b] Regla 13: «El `reason` lo dice en español simple, por ejemplo: "Lo hiciste al final, con más fatiga: repite 60 kg." o "Las últimas series caen mucho: haz 2 series con 60 kg."»
- [55a, 55b] Regla 14: «Se mantiene la prioridad actual de descarga, retorno, codo y check de estado.»
- [all] Progresión solo tras 2 sesiones (regla global): «si».
- [32, 33, 34] F-21, «Estancado» tras un retorno: «Pausar tras retorno»: no marcar «Estancado» mientras alguna de las últimas 5 sesiones del ejercicio sea de retorno; el aviso vuelve tras 5 sesiones normales (2026-12-17).

De `project-overview.md`:

- Local development uses the production database.

## In scope

- Calcular la fatiga previa real y la planeada de cada ejercicio.
- Las reglas 1 a 5, 13 y 14 en el motor, con las recomendaciones aprobadas.
- Que la sesión en curso, el resumen y el estado de progresión le pasen al motor
  los mismos datos.
- `docs/fitness-api.md`, `docs/mobile-api.md` y las descripciones de `/docs`.

## Out of scope

- Cambiar el número de series (reglas 6 a 12): es la 55b. Hasta entonces, 10, 8, 4
  dos veces con la fatiga planeada baja el peso, como hoy.
- El nuevo orden de la rutina y `npm run db:seed`: es la 55c.
- Ponderar la fatiga por músculo o recalcular la sugerencia a mitad del entreno.
- Migraciones, campos nuevos en la API, valores nuevos de `status` o `mode`.
- Cambios de pantalla en la web y en la app Android.
- Que la web envíe `completedAt`. Hoy guarda la hora en que llega el autoguardado,
  y eso basta para saber el orden.

## Build loop

`stepReview: feature`: se hacen los pasos seguidos y se presenta un solo paquete
de revisión al final. Los commits de checkpoint están desactivados. `/complete`
hace el commit final.

## Build steps

- [x] **1. Fatiga previa y planeada, funciones puras.**
  - `src/lib/fitness/fatigue.ts`, sin Prisma ni reloj: `priorSets` (real),
    `plannedPriorSets` (rutina) y `fatigueLevel` (ver Data / contracts).
  - **Done when:** `fatigue.test.ts` prueba el orden de la rutina, el orden
    cambiado, una superserie con series intercaladas, un ejercicio reemplazado,
    uno agregado que no está en la rutina, series sin hora, horas iguales, series
    agregadas a mano, y que 5 series de diferencia no cuentan y 6 sí.
- [x] **2. Qué cuenta como sesión mala.**
  - En `progression.ts`: última serie tolerada, rango del propio día y RIR mayor al
    objetivo (ver Reglas del motor). Los campos nuevos del historial son
    opcionales: sin ellos se usan los parámetros actuales.
  - **Done when:** los tests prueban que en 8-10, 10, 9, 7 no baja el peso, ni
    repetido dos sesiones; que 10, 9, 5 sí es sesión mala (3 reps por debajo); que
    con 2 series no hay tolerancia; que dos sesiones malas desde la primera serie
    bajan el peso; que un RIR mayor al objetivo no cuenta y repite el peso; que un
    RIR sin anotar sí cuenta; y que 8 reps hechas en un día 8-10 no fallan al
    sugerir un día 10-12, mientras el tope se mide con 12.
- [x] **3. Reglas de fatiga en el motor.**
  - Sesiones comparables, llegar más cansado, llegar más fresco y estancado, en el
    orden de Reglas del motor. El historial pasa de 5 a 10 sesiones.
  - **Done when:** los tests prueban que el mismo rendimiento con distinta fatiga da
    distinta sugerencia; los casos cansado (HOLD, tope que sube normal, peso
    bajado que vuelve al de fatiga normal); el caso fresco en el tope (HOLD una vez,
    sube a la segunda, y SLOW y PROTECTED siguen en dos, no tres); que las sesiones
    cansadas se saltan al buscar «dos sesiones seguidas» y al contar `STALLED`; que
    la pausa por retorno (F-21) sigue; y que con una sola sesión no hay progresión.
    `modifiers.test.ts` sigue probando descarga > retorno > codo > check de estado.
- [x] **4. Los tres lectores usan los mismos datos.**
  - `progressionInputs` pasa al motor la fatiga planeada y, por sesión del
    historial, la fatiga previa, `repMin` y `targetRir`.
  - `sessions.ts`, `routine-status.ts` y `session-summary.ts` mantienen su consulta
    de entradas, con el tope de 10 compartido. Una función común lee, en una sola
    consulta, los ejercicios y series de las sesiones elegidas y calcula la fatiga.
  - **Done when:** un test con las mismas filas simuladas y la misma posición
    planeada da el mismo `status`, `sets` y `reason` en los tres, para una sesión
    normal, una más cansada y una más fresca; otro prueba el ejercicio reemplazado;
    y el número de lecturas no crece con el número de ejercicios.
- [x] **5. Documentos.**
  - `docs/fitness-api.md` (Estado de progresión), la descripción de
    `suggestionStatus` en `src/lib/openapi/fitness-v1.ts` y, en
    `docs/mobile-api.md`, que `completedAt` decide el orden real que usa la
    siguiente sugerencia.
  - **Done when:** los tres explican sesiones comparables, la última serie tolerada
    y qué pasa al llegar más cansado o más fresco; los valores de `status` y `mode`
    no cambian en el diff; pasan `npm test`, `npm run lint` y `npm run build`.

- [x] **6. Cada día progresa con sus propias sesiones (F-02).**
  - El historial lleva también la fatiga que planeaba el día de cada sesión. Una
    sesión que cumplió ese plan pero no es comparable con el próximo día se ignora,
    en el motor y en los ajustes del día (`modifiers.ts`). Si no queda ninguna, se
    usan todas, como referencia de peso.
  - **Done when:** con extensión de cuádriceps tras 4 series en Legs A y tras 11 en
    Legs B, 10, 10, 10 en Legs A sube el peso aunque Legs B hiciera 9, 9, 9, y 9, 9, 8
    suma una rep; Legs B progresa desde Legs B; cambiar el orden de verdad sigue
    dando `HOLD`; un check de estado bajo repite el peso del mismo día; y los tres
    lectores coinciden.
- [x] **7. Una bajada ya hecha no se deshace ni se repite (F-01).**
  - Si las dos comparables más nuevas son malas con el mismo peso y después ya se usó
    menos peso, se progresa desde la sesión más nueva.
  - **Done when:** tras dos malas con 70 kg y una sesión con 62.5 kg, cansada o
    fresca, ninguna sugerencia vuelve a 70 kg ni repite la bajada; en el tope sube
    desde 62.5 kg con las reglas normales; pasan `npm test`, `npm run lint` y
    `npm run build`.

## Reglas del motor

Términos, siempre sobre series completadas con reps > 0:

- **Nivel de una sesión**: fatiga previa real menos la planeada para la próxima vez.
  6 o más es *cansada*; -6 o menos es *fresca*; el resto es *comparable*. Si falta
  alguno de los dos datos, es comparable.
- **De otro día**: no es comparable con el próximo día, pero cumplió la fatiga que
  planeaba el suyo. Se ignora, salvo que no haya otras. El mínimo de 2 sesiones para
  progresar sí las cuenta, y también la pausa por retorno.
- **Fuera de rango**: alguna serie bajo el `repMin` del día en que se hizo, salvo que
  solo sea la última, le falten 1 o 2 reps y haya al menos otras dos en rango.
- **Mala**: fuera de rango y con el RIR de la última serie igual o menor al objetivo
  de ese día, o sin anotar.
- **Referencia**: la sesión comparable más nueva que no sea de retorno.

`L` es la sesión más nueva. Gana la primera regla que se cumpla:

| # | Situación | Sugerencia |
|---|---|---|
| 1 | Sin historial, una sola sesión, sin rango, o PROTECTED con RIR bajo el objetivo | Igual que hoy |
| 2 | `L` cansada, no de retorno, y rindió menos que la referencia o quedó fuera de rango | `HOLD` |
| 3 | `L` no es cansada, y las dos comparables más nuevas son malas con el mismo peso | `DELOAD_LOAD` desde ese peso; sin escalón de peso, `HOLD` como hoy |
| 4 | `L` en el tope del próximo día, sin RIR bajo el objetivo | `UP_WEIGHT`, o `HOLD` si falta confirmar |
| 5 | Estancado | `STALLED` |
| 6 | `L` en el tope pero con RIR bajo el objetivo | `HOLD`, igual que hoy |
| 7 | `L` fuera de rango | `HOLD` |
| 8 | El resto | `ADD_REP`, igual que hoy |

Detalle:

- **Regla 2, rindió menos**: menos peso que la referencia, o el mismo peso y número
  de series con menos reps totales. Si llegó al tope del próximo día con al menos el
  peso de la referencia, esta regla no aplica y sube normal. Se repite la referencia
  si su peso es igual o mayor que el de `L`; si `L` usó más peso, o no hay
  referencia, se repite `L`. Así no se pierde una subida ya hecha.
- **Bajada ya hecha**: si las dos comparables más nuevas son malas con el mismo peso
  y una sesión posterior usó menos, no aplica la regla 3 y la regla 2 no compara con
  la referencia: se sigue desde `L`.
- **Regla 4, confirmar**: hace falta si `L` es fresca o el ejercicio es SLOW o
  PROTECTED. Confirma la sesión anterior si está en el tope con el mismo peso. Al
  buscarla se saltan las cansadas que no llegaron al tope.
- **Regla 5**: se miran las 5 comparables más nuevas. Está estancado si ninguna
  sesión posterior a la quinta, comparable o cansada, supera su e1RM. Se pausa si hay
  una sesión de retorno entre `L` y esa quinta. Con peso corporal no aplica.

Textos nuevos o cambiados de `reason` (los demás quedan igual):

| Caso | Texto |
|---|---|
| Regla 2 | `Lo hiciste más tarde, con más fatiga: repite 60 kg.` |
| Regla 3 | `Dos sesiones por debajo del rango con 60 kg: baja a 52.5 kg y vuelve a 8 reps.` |
| Regla 3, sin escalón | `Dos sesiones por debajo del rango: quita reps o usa una variante más fácil.` |
| Regla 4, fresca | `Lo hiciste antes, con menos fatiga: repite 60 kg una sesión más antes de subir.` |
| Regla 7, paró antes | `Paraste con RIR 3 (objetivo 2): repite 60 kg y completa el rango.` |

## Files / areas

| Área | Archivos |
|---|---|
| Fatiga | `src/lib/fitness/fatigue.ts` y `fatigue.test.ts`, nuevos |
| Motor | `src/lib/fitness/progression.ts`, `progression.test.ts`, `modifiers.test.ts` |
| Lectores | `src/lib/fitness/sessions.ts`, `routine-status.ts`, `session-summary.ts`; un módulo común nuevo, `progression-history.ts` |
| Tests de lectores | `return-mark.test.ts` (su base simulada necesita la lectura nueva) y `progression-history.test.ts` |
| Documentos | `docs/fitness-api.md`, `docs/mobile-api.md`, `src/lib/openapi/fitness-v1.ts` |

`modifiers.ts` cambia solo en qué sesiones lee (paso 6).

## Data / contracts

**Fatiga previa real** de un ejercicio en una sesión: cuántas series completadas con
reps > 0 de otros ejercicios se hicieron antes de su primer ✓.

- El primer ✓ es el `completedAt` más temprano de sus series completadas.
- Una serie ajena cuenta si su hora es anterior. Si falta una de las dos horas, o son
  iguales (la web guarda varias series con la misma hora), decide
  `SessionExercise.order`.
- Las series agregadas a mano cuentan como las demás.

**Fatiga planeada**: suma de `RoutineExercise.sets` de los ejercicios con `order`
menor en la rutina guardada, sin ajustes de descarga.

| Lector | Día de rutina | Ejercicio |
|---|---|---|
| Sesión en curso y resumen | El de la sesión (`routineDayId`) | `replacedFromExerciseId` si fue reemplazado; si no, `exerciseId` |
| Estado de progresión | El primer día donde aparece, como hoy | `exerciseId` |

Sin día de rutina, o con un ejercicio agregado que no está en ella, es `null`: no se
compara la fatiga.

**Motor**: `ProgressionParams` gana `plannedFatigue` y `HistorySession` gana
`fatigue`, `dayPlan` (la fatiga que planeaba su día), `repMin` y `targetRir`, todos opcionales. `Suggestion` no cambia. Las
sesiones antiguas sin `repMin` o `targetRir` usan los parámetros actuales.

**API**: ninguna respuesta gana, pierde o renombra campos.

## Testing

- `npm test` desde PowerShell: desde Git Bash fallan todos los archivos en esta PC.
- Dos tests actuales fijan la regla vieja con 9, 8, 7 (`HOLD the first time a set
  falls below repMin` y `DELOAD after two sessions below at the same weight`), y otro
  fija el texto de la bajada. Se cambian a casos que siguen siendo fallo, sin borrar
  su cobertura. Los demás deben pasar sin tocarlos; si no, se explica por qué.
- `10, 8, 4` y las pruebas de añadir o quitar series son de la 55b.
- No hay comando de Browser tests. La sugerencia se ve en pantallas que no cambian.

## Notes for the AI

- La base local es la de producción. Esta parte no necesita escribir en ella: ni
  seed, ni migraciones, ni crear sesiones de prueba.
- El motor no usa reloj, Prisma ni datos al azar.
- El umbral de 6, la tolerancia de 2 reps y el tope de 10 son constantes con nombre,
  no ajustes.
- La base es remota: la fatiga se lee en una consulta para todas las sesiones, no
  metiendo la sesión entera dentro de cada entrada del historial.
- La sesión en curso compara con la rutina, no con el orden en que se va haciendo,
  así que la sugerencia no cambia a mitad del entreno.
- La 55b reutiliza sesiones comparables y sesión mala. No añadir nada para ella ahora.


<!-- blueprint:completion {"schemaVersion":2,"specBytes":17551,"specSha256":"aff920c84cf8188444f54bcedc5b28ceefbe03957b2462e3c347df8dbfbd2148","branch":"refs/heads/feature/orden-y-fatiga-en-peso-y-reps","head":"9874986dad58f8b29935c7480dc0a6a75e583cae","baseRef":"refs/heads/master","baseCommit":"9874986dad58f8b29935c7480dc0a6a75e583cae","sourceTree":"078612333034a6a927b9cf89276b23c2da9f5c34","landing":"local-merge","absentOptional":[]} -->

## Findings

### 55a/F-01 [P1] closed - Una bajada de peso ya hecha se deshace o se repite

**File:** src/lib/fitness/progression.ts:160
**Found:** 2026-12-28 by /audit (scope: current; lens: quality, security, performance, tests)
**Why it matters:** Tras dos sesiones malas con 70 kg la app sugiere 62.5 kg. Si la siguiente sesión, hecha con 62.5 kg, es cansada, la regla de fatiga cree que el peso bajó por cansancio y responde «repite 70 kg» con 7, 6, 6 reps, aunque se llegara al tope. Si es fresca (línea 180), las dos malas de 70 kg siguen siendo las comparables más nuevas y vuelve a decir «baja a 62.5 kg», también con dos sesiones seguidas en el tope. Contradice el objetivo de `DELOAD_LOAD`. Comprobado ejecutando el motor con esas secuencias. Ningún test cubre la sesión posterior a una bajada.
**Suggested fix:** Si las dos comparables más nuevas son malas con el mismo peso y `L` ya usó menos peso, la bajada está hecha: no volver a la referencia ni repetir la bajada, y progresar desde `L`. Añadir tests de sesión cansada y fresca después de `DELOAD_LOAD`.
**Resolution:** 2026-12-28, `/implement` paso 7. Si las dos comparables más nuevas fallaron con el mismo peso y después se usó menos, no se vuelve a la referencia ni se repite la bajada. Tests: «after lowering the weight (F-01)». Cerrado el 2026-12-28 por `/audit` (scope: current; todas las lentes): código releído, sus tests pasan y 120 000 historiales aleatorios con fatiga no rompen ninguna regla comprobada.

### 55a/F-02 [P1] closed - Seguir la rutina al pie de la letra cuenta como llegar cansado y frena el día fresco

**File:** src/lib/fitness/progression.ts:160
**Found:** 2026-12-28 by /audit (scope: current; lens: quality, security, performance, tests)
**Why it matters:** Cuatro ejercicios van en posiciones que difieren 6 series o más según el día: extensión de cuádriceps (4 y 11), elevaciones laterales (12, 19, 12, 22), curl bayesiano (16 y 22) y jalón de tríceps (16 y 25). Aun sin cambiar el orden, la sesión anterior a Legs A es la de Legs B, siempre «cansada». Si rindió menos, que es lo normal, Legs A recibe `HOLD`: con 10, 10, 10 en Legs A y 9, 9, 9 en Legs B no sube el peso, y con 9, 9, 8 y 8, 8, 8 tampoco suma reps. Antes de la 55a las dos daban `ADD_REP`. El día fresco solo avanza si el cansado lo alcanza. Cumple la letra de las reglas 2 y 4, pero contradice «Rendir menos por llegar cansado no es estancarse». Comprobado ejecutando el motor.
**Suggested fix:** Requiere una decisión del usuario. Opción recomendada: si una sesión se hizo con la fatiga que planeaba su propio día, no es una desviación; se ignora para el otro día, que progresa desde su sesión comparable más nueva. `HOLD` queda para cuando de verdad cambió el orden. Añadir tests con el mismo ejercicio en dos posiciones.
**Resolution:** 2026-12-28, `/implement` paso 6. El usuario eligió la opción recomendada. Una sesión que cumplió el plan de su propio día se ignora para los otros días, en el motor y en `modifiers.ts`; los tres lectores pasan `dayPlan`. Tests: «one exercise on two routine days (F-02)» y su par en `modifiers.test.ts` y `progression-history.test.ts`. Cerrado el 2026-12-28 por `/audit` (scope: current; todas las lentes): releídos el motor, `modifiers.ts` y los tres lectores; sus tests pasan y 60 000 historiales sin datos de fatiga dan lo mismo que el motor anterior, salvo las tolerancias nuevas.
