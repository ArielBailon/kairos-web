# Feature: Número de series

**From build-plan:** feature 55b
**Build attempt:** 1
**Branch:** `feature/n-mero-de-series`
**Status:** verified

## Goal

La app decide cuántas series toca hacer de cada ejercicio en cada día de la rutina:
quita una si las últimas caen mucho, la devuelve cuando vuelves a rendir y añade una
si el ejercicio está estancado, sin salirse del MAV semanal.

## Requirements

Del build plan, palabra por palabra:

> 55. Progresión con orden real y fatiga - la sugerencia de la
> próxima sesión toma en cuenta el orden en que se hicieron los
> ejercicios y la fatiga acumulada. Sin migración ni cambios en la
> forma de la API.

> 55b. Número de series - quitar, devolver o añadir una serie
> por ejercicio y día, dentro de los límites de MAV.

De `decisions.md`:

- [55] «Se usa el orden real, no solo el planeado.» «La fatiga cuenta para la sugerencia de la siguiente sesión. No se recalcula a mitad del entreno.» «La app puede cambiar también el número de series.» (2026-12-28).
- [55] «No cambies la forma de la API ni agregues valores a suggestion.status o suggestion.mode: la app Android instalada falla al leer un status desconocido. Los cambios de series se ven en suggestion.sets, en las filas de la sesión y en `reason`.»
- [55] «La hora de cada ✓ y las series de cada sesión ya se guardan, así que no debería hacer falta una migración. Si crees que sí, pregúntame antes.» «El motor sigue siendo puro y determinista.»
- [55a] Regla 3: «Si solo la última serie queda bajo repMin, por 1 o 2 reps, y hay al menos otras dos en rango, no cuenta como fallo.»
- [55a] Regla 4: «Llegué más cansado de lo planeado y rendí menos: HOLD. Esa sesión no cuenta para DELOAD_LOAD, STALLED ni para quitar series. Si aun así llegué al tope, sube normal.»
- [55a, 55b] Recomendación aprobada: «dos sesiones seguidas» son dos días de entreno con fatiga comparable, no dos ejercicios pegados; se saltan los no comparables y se leen más de 5 sesiones de historial (2026-12-28).
- [55a, 55b] Recomendación aprobada: quedarse bajo el rango se juzga con el rango del día en que se hizo; el tope, con el rango del próximo día (2026-12-28).
- [55a, 55b] Recomendación aprobada: quedarse corto cuenta como sesión mala si el RIR de la última serie es igual o menor al objetivo, o no está anotado. Con RIR mayor al objetivo se paró antes de tiempo: no cuenta y se repite el peso (2026-12-28).
- [55a, 55b] F-02, cada día progresa con sus propias sesiones comparables: si el ejercicio se hizo donde tocaba ese día, no cuenta como llegar cansado (ni fresco) para otro día. El «repite el peso» queda para cuando de verdad cambió el orden: «sí, aplica la recomendada» (2026-12-28).
- [55b] Regla 6: «La rutina es la base. La app se mueve como máximo 1 serie arriba o abajo de ella y nunca baja de 2.» Recomendación aprobada: el ajuste es por ejercicio y día de la rutina (2026-12-28).
- [55b] Regla 7: «Quitar una serie, con el mismo peso: dos sesiones seguidas con la fatiga planeada en las que la primera serie cumple el rango, pero las últimas caen más de lo que tolera la regla 3. Si también falla la primera serie, el problema es el peso: DELOAD_LOAD como hoy, sin tocar las series.»
- [55b] Regla 7, recomendaciones aprobadas: si no se puede quitar la serie (mínimo alcanzado, superserie o PROTECTED), se baja el peso: «ok si bajar el peso». Tampoco se quita si el músculo queda bajo `mavLow` en la semana; también ahí se baja el peso (2026-12-28).
- [55b] Regla 8: «Volver al número de la rutina: dos sesiones seguidas con todas las series en rango.» Recomendación aprobada: solo si la última serie supera `repMin` en al menos 1 rep en ambas. La serie extra de la regla 9 solo se quita con la regla 7 (2026-12-28).
- [55b] Regla 8, si a la vez toca subir el peso y devolver la serie: «Queda pendiente»: primero sube el peso; la serie vuelve en la siguiente sesión que no cambie el peso, si la última quedó en rango (2026-12-28).
- [55b] Regla 9: «Añadir una serie: ejercicio estancado con la fatiga planeada, RIR en el objetivo o más, y volumen semanal planeado del músculo que no pase de mavHigh con la serie extra.» Recomendación aprobada: contar solo los músculos directos y sumar las series extra ya activas (2026-12-28).
- [55b] Regla 10: «Nunca cambiar peso y número de series a la vez.» Si tocan los dos, primero el peso. Un check de estado muy bajo sí puede bajar el peso en una sesión que ya empezó con una serie menos.
- [55b] Regla 11: «No cambiar series en superseries, en ejercicios PROTECTED, ni en sesiones de descarga o retorno.»
- [55b] Regla 12: «El número se decide al crear la sesión: filas de SetLog, `target` y suggestion.sets deben coincidir. Si agrego o quito series a mano durante el entreno, se respeta.» El resumen anuncia la próxima sesión de ese mismo día de la rutina.
- [55b] F-01, para quitar o devolver una serie cada día mira solo sus dos últimas sesiones (Push con Push y Upper con Upper). Si las dos últimas malas son de días distintos, se repite el peso y se espera, salvo que no se pueda quitar la serie: ahí baja el peso. Los demás cambios de peso siguen mirando los dos días: «sí, aplica la recomendada y arregla también F-02, F-03 y F-04» (2026-12-28).
- [55b] El ajuste se guarda en el objetivo de la tarjeta, sin migración: «Sí, en el objetivo»: «2 × 8 · RIR 2 · 1 serie menos» o «4 × 8 · RIR 2 · 1 serie más». Si cambian las series de la rutina, el ajuste se aplica sobre el número nuevo (2026-12-28).
- [55a, 55b] Regla 13: «El `reason` lo dice en español simple, por ejemplo: "Lo hiciste al final, con más fatiga: repite 60 kg." o "Las últimas series caen mucho: haz 2 series con 60 kg."»
- [55a, 55b] Regla 14: «Se mantiene la prioridad actual de descarga, retorno, codo y check de estado.»
- [all] Progresión solo tras 2 sesiones (regla global): «si».

De `project-overview.md`:

- Local development uses the production database.

## In scope

- Las reglas 6 a 14 en el motor, al crear la sesión, en la sesión en curso, en el
  resumen y en el estado de progresión.
- Guardar y leer el ajuste en `SessionExercise.target`.
- `docs/fitness-api.md`, `docs/mobile-api.md` y las descripciones de `/docs`.

## Out of scope

- El nuevo orden de la rutina y `npm run db:seed`: es la 55c.
- Migraciones, campos nuevos en la API, valores nuevos de `status` o `mode`.
- Cambios de pantalla en la web o en Android: el objetivo, las filas y `reason` ya se
  muestran.
- Cambiar la rutina, sus series o los límites de MAV.
- Que el resumen y el estado de progresión anticipen una descarga o un retorno. Hoy
  tampoco lo hacen con el peso.
- Sumar los ajustes al volumen «planificado» de Progress: sigue siendo el de la rutina.

## Build loop

`stepReview: feature`: se hacen los pasos seguidos y se presenta un solo paquete de
revisión al final. Los commits de checkpoint están desactivados. `/complete` hace el
commit final.

## Build steps

- [x] **1. El ajuste en el objetivo y los límites, funciones puras.**
  - `src/lib/fitness/set-plan.ts`, sin Prisma ni reloj: escribir y leer el ajuste del
    objetivo, el volumen semanal con ajustes y si un cambio está permitido (ver
    Límites).
  - **Done when:** `set-plan.test.ts` prueba que se escriben y leen
    `2 × 8 · RIR 2 · 1 serie menos` y `4 × 8 · RIR 2 · 1 serie más`; que un objetivo
    antiguo, uno de descarga y uno de ejercicio añadido valen 0; que si la rutina pasa
    de 3 a 4 series, un ajuste de una menos da 3; que nunca se baja de 2 ni se mueve
    más de 1; que superseries y PROTECTED usan siempre el número de la rutina; que se
    puede quedar justo en `mavLow` y en `mavHigh`, pero no pasarlos; y que los ajustes
    activos de otros días cuentan en el volumen.
- [x] **2. Quitar, devolver y añadir en el motor.**
  - `progression.ts` aplica Reglas del motor. Sin los datos nuevos, el motor da lo
    mismo que hoy.
  - **Done when:** los tests prueban, en 8-10 con 60 kg y 3 series:
    - 10, 8, 4 dos veces quita una serie: `HOLD`, 2 series, mismo peso; una vez no.
    - Con la primera serie fallada en una de las dos, o si no se puede quitar, da
      `DELOAD_LOAD` con el número activo de series.
    - Ya con 2 series, dos sesiones en rango con la última en 9 o más devuelven la
      tercera con el mismo peso; con la última en 8, no.
    - 8, 8 → 9, 9 → 10, 10 sube el peso con 2 series, y tras 8, 8 con 62.5 kg vuelve a
      3 series; si esa sesión falla el rango, no.
    - Estancado con RIR en el objetivo o más añade una serie y sigue en `STALLED`; con
      menos RIR o sin anotar, no.
    - Dos sesiones cayendo con 4 series vuelven a 3, y no se añade otra vez mientras
      una sesión con la serie extra siga entre las 5 comparables.
    - Las sesiones cansadas, frescas o de retorno no cuentan para cambiar series, y una
      serie ya quitada no hace que después baje el peso por las mismas dos sesiones.
    - Ninguna sugerencia cambia peso y series a la vez, salvo por el check de estado.
- [x] **3. Decidir y crear la sesión.**
  - Una función común decide las series de todo un día, en el orden de la rutina.
    `createSession` la usa para las filas y el objetivo.
  - `loadSessionDto` lee el cambio ya decidido, no lo vuelve a decidir.
  - **Done when:** los tests prueban que tras crear la sesión coinciden el número de
    filas, el objetivo y `suggestion.sets`, para quitar, devolver y añadir; que dos
    ejercicios del mismo músculo en el mismo día no pasan juntos el límite; que una
    descarga sigue haciendo la mitad de las series de la rutina, sin ajuste, y después
    se retoma el ajuste anterior; que un retorno conserva el número activo sin
    cambiarlo; que añadir o quitar filas a mano cambia `suggestion.sets`, pero no el
    ajuste de la próxima vez; que un ejercicio sustituido no hereda el motivo ni el
    ajuste del original; y que una sesión descartada no cuenta. El número de lecturas
    no crece con el número de ejercicios.
- [x] **4. Resumen y estado de progresión.**
  - Los dos usan la misma decisión por día (ver Lectores).
  - **Done when:** con las mismas filas simuladas, el resumen y el estado anuncian el
    mismo `status`, series y `reason` que luego tiene la sesión creada para ese día,
    en los tres cambios; el resumen de una sesión con filas agregadas a mano o de una
    descarga anuncia el número decidido, no el de sus filas; y `params.plannedSets`
    sigue siendo el de la rutina.
- [x] **5. Documentos.**
  - `docs/fitness-api.md` (Estado de progresión), `docs/mobile-api.md` (`target`,
    `suggestion`) y las descripciones de `src/lib/openapi/`.
  - **Done when:** explican cuándo se quita, vuelve o se añade una serie, los límites y
    los dos textos del objetivo, y piden mostrarlo sin interpretarlo; los valores de
    `status` y `mode` no cambian en el diff; no hay cambios en `prisma/`; pasan
    `npm test`, `npm run lint` y `npm run build`.
- [x] **6. Cada día se juzga con sus propias series (F-01 y F-02).**
  - Quitar y devolver miran las dos últimas sesiones comparables del mismo día, hechas
    con el número de series actual. La serie extra solo cuenta para el día que la tiene.
  - **Done when:** con Push y Upper alternos, si los dos caen en 9, 9, 4 cada uno pierde
    una serie tras sus dos sesiones; si solo cae uno, también, aunque el otro vaya bien;
    sin serie que quitar, baja el peso; la serie extra se quita aunque el otro día vaya
    bien; y 9, 9, 9, 4 con la serie extra de Push no quita series ni peso a Upper.
- [x] **7. Lecturas (F-03 y F-04).**
  - El resumen usa la misma lectura con tope que la sesión, y crear la sesión lee una
    sola vez las semanas de descarga.
  - **Done when:** un test prueba el tope de 10 en el resumen; no queda `deloadWeekFor`;
    pasan `npm test`, `npm run lint` y `npm run build`.
- [x] **8. Las dos caídas de un día, sin repetirlas ni esperar al otro (F-05 y F-06).**
  - Las dos caídas no se usan otra vez si después hubo una sesión con menos peso, y el
    cansancio que cuenta para quitar una serie es el de la última sesión de ese día.
  - **Done when:** tras 9, 9, 4 dos veces con 60 kg, bajar a 50 y volver a 60 en rango da
    `ADD_REP` con las mismas series, si volvió ese día o el otro, y se pueda o no quitar
    una serie; Push pierde su serie aunque Upper llegue siempre más cansado, salvo que
    Upper rinda menos (regla 2) o que la cansada sea la última de Push.

## Reglas del motor

Los términos de la 55a no cambian: comparable, cansada, fresca, fuera de rango y mala.
Los nuevos, por ejercicio y día de la rutina:

- **Ajuste**: -1, 0 o +1 sobre las series de la rutina. El **activo** es el de la última
  sesión terminada de ese mismo día en la que se hizo el ejercicio, sin contar
  semanas de descarga ni sustituciones. Sin ninguna, es 0.
- **Cae al final**: sesión mala cuya primera serie sí cumple el rango.
- **Buena**: todas las series en rango y la última al menos en `repMin` + 1, con el
  rango del día en que se hizo. No cuentan las de retorno.

`L` es la sesión más nueva. Gana la primera regla que se cumpla:

| # | Situación | Sugerencia |
|---|---|---|
| 1 | Sin historial, una sola sesión, sin rango, o PROTECTED con RIR bajo el objetivo | Igual que hoy |
| 2 | `L` cansada y rindió menos | `HOLD`, igual que hoy |
| 3 | Las dos últimas del mismo día caen al final con el mismo peso | `HOLD`, **una serie menos**, mismo peso; si no se puede quitar, `DELOAD_LOAD` |
| 4 | Las dos comparables más nuevas son malas con el mismo peso, en otro caso | `DELOAD_LOAD`, igual que hoy |
| 5 | `L` en el tope, confirmado y con escalón de peso | `UP_WEIGHT`, igual que hoy |
| 6 | Ajuste -1, la última del mismo día con todas las series en rango y dos buenas seguidas de ese día desde que se quitó la serie | `HOLD`, **vuelve la serie**, mismo peso |
| 7 | `L` en el tope, pero falta confirmar o no hay escalón de peso | `HOLD`, igual que hoy |
| 8 | Estancado | `STALLED`, con **una serie más** si se puede añadir |
| 9 | El resto | Igual que hoy |

Detalle:

- **Del mismo día**: sesiones comparables de ese día de la rutina, sin retornos ni
  sustituciones. Las reglas 3 y 6 piden además que el peso no haya cambiado después, y
  la 3, que las dos se hicieran con el ajuste activo y que la última de ese día no
  llegara cansada.
- **Regla 3**: desde +1 vuelve a 0, y desde 0 pasa a -1. Con -1 ya no se puede quitar:
  baja el peso. Si también se cumple la regla 5, primero sube el peso.
- **Regla 4, esperar**: si las dos malas caen al final pero son de días distintos, y la
  rutina deja quitar una serie, no baja el peso: se repite.
- **Serie extra**: para otro día, o cuando ya se quitó, esa sesión se lee sin ella.
- **Serie ya quitada**: si después de esas dos sesiones ya se hizo una con menos ajuste,
  no aplican las reglas 3 ni 4. Es lo mismo que la bajada ya hecha de la 55a.
- **Regla 6**: las dos buenas son seguidas entre las de ese día, pero no tienen que ser
  las últimas. Así queda pendiente cuando la regla 5 sube primero el peso.
- **Regla 8, añadir**: solo desde 0, con `L` comparable, en rango y con el RIR de la
  última serie anotado e igual o mayor al objetivo. La última del mismo día también
  tiene que estar en rango y con ese peso. No se añade si alguna de las 5
  comparables ya llevaba la serie extra: evita ponerla y quitarla en bucle.

### Límites

- Nunca menos de 2 series. Superseries y PROTECTED: siempre el número de la rutina.
- Volumen semanal: todas las series de la rutina guardada, con los ajustes activos;
  directas 1 e indirectas 0.5, como en Progress. Los ejercicios del mismo día que ya
  se decidieron cuentan con su número nuevo.
- Se revisan los músculos directos del ejercicio; si no tiene, los indirectos.
- Pasar de 0 a -1 exige que cada uno quede en `mavLow` o más.
- Pasar de 0 a +1 exige que cada uno quede en `mavHigh` o menos.
- Volver a 0 siempre se puede: la rutina es la base.

### Textos

| Caso | `reason` |
|---|---|
| Regla 3 | `Las últimas series caen mucho: haz 2 series con 60 kg.` |
| Regla 6 | `Dos sesiones en rango: vuelve a 3 series con 60 kg.` |
| Regla 8, añadir | `Estancado: añade una serie y haz 4 series con 60 kg.` |

Con peso corporal se omite `con 60 kg`. El número es el decidido al crear la sesión,
aunque luego cambien las filas. Los demás textos quedan igual.

## Files / areas

| Área | Archivos |
|---|---|
| Ajuste y límites | `src/lib/fitness/set-plan.ts` y `set-plan.test.ts`, nuevos; reutiliza `weeklyVolume` de `volume.ts` |
| Motor | `src/lib/fitness/progression.ts`, `progression.test.ts`, `modifiers.test.ts` |
| Historial común | `src/lib/fitness/progression-history.ts`, `progression-history.test.ts` |
| Creación y lectores | `src/lib/fitness/sessions.ts`, `session-summary.ts`, `routine-status.ts`, `deload-state.ts` |
| Tests con base simulada | `sessions.test.ts`, `return-mark.test.ts` |
| Documentos | `docs/fitness-api.md`, `docs/mobile-api.md`, `src/lib/openapi/` |

`modifiers.ts` no debería cambiar: descarga, retorno, codo y check de estado siguen por
encima y usan el número de filas de la sesión.

## Data / contracts

**Objetivo** (`SessionExercise.target`):

| Caso | Texto |
|---|---|
| Sin ajuste | `3 × 8 · RIR 2`, igual que hoy |
| Una menos | `2 × 8 · RIR 2 · 1 serie menos` |
| Una más | `4 × 8 · RIR 2 · 1 serie más` |
| Descarga | `2 × 8 · RIR 2 · descarga`, igual que hoy |

El ajuste se lee solo del final del texto. Cualquier otro final vale 0.

**Lectores**

| Lector | Cambio de series | Número de series |
|---|---|---|
| Crear la sesión | Lo decide | Rutina + ajuste; en descarga, la mitad de la rutina |
| Sesión en curso | El ajuste de su objetivo menos el activo antes de ella | Sus filas |
| Resumen | Lo decide para el próximo mismo día, con el historial hasta esa sesión | Rutina + ajuste |
| Estado de progresión | Lo decide para el primer día donde aparece | Rutina + ajuste |

- En el resumen, un ejercicio sustituido, añadido o sin día de rutina sigue usando sus
  filas, como hoy.
- El historial lleva también el objetivo y el día de cada sesión. El ajuste de otro día
  no se usa, aunque su rendimiento sí cuente por ser comparable.
- Si la rutina deja quitar una serie se mira sin los ajustes de la semana, así la sesión
  en curso puede saberlo sin volver a decidir.
- Decidir necesita el historial de todos los ejercicios de la rutina, por el volumen
  semanal. Se lee en una consulta, con el tope de 10 sesiones por ejercicio. Si un
  día no aparece en esas 10, su ajuste es 0.
- La fatiga planeada sigue saliendo de la rutina, sin ajustes.
- Los límites de MAV salen de `MUSCLE_GROUPS`, como en Progress. Las series y los
  músculos, de la base.

**API**: ninguna respuesta gana, pierde o renombra campos.

## Testing

- `npm test` desde PowerShell: desde Git Bash fallan todos los archivos en esta PC.
- Punto de partida, hoy en `87cafb9`: 1226 tests, lint y build pasan.
- Los tests actuales del motor deben pasar sin tocarlos. Los de bases simuladas pueden
  necesitar los campos y lecturas nuevos; si cambia otra cosa, se explica por qué.
- No hay comando de Browser tests. Ver la tarjeta con datos reales exigiría crear una
  sesión en producción: solo con permiso.

## Notes for the AI

- La base local es la de producción: ni seed, ni migraciones, ni sesiones de prueba.
- El motor no usa reloj, Prisma ni datos al azar.
- La base es remota: al crear la sesión, las lecturas nuevas van en paralelo con las
  que ya existen cuando no dependen de ellas.
- La sesión en curso no puede volver a decidir: el volumen semanal pudo cambiar y las
  filas ya están creadas.
- La rutina se compara con la guardada en la base, no con `ROUTINE` del seed.


<!-- blueprint:completion {"schemaVersion":2,"specBytes":19938,"specSha256":"30a994092c18ac6ac4e97f403117909dc26033c6e6f2ef7881ff6b9631570d24","branch":"refs/heads/feature/n-mero-de-series","head":"87cafb94aacbd5b97b6e94d28d6263188cd7a2ed","baseRef":"refs/heads/master","baseCommit":"87cafb94aacbd5b97b6e94d28d6263188cd7a2ed","sourceTree":"b8eb6fda7009cefaeaea67938c00f54617df9d18","landing":"local-merge","absentOptional":[]} -->

## Findings

### 55b/F-01 [P1] closed - Un ejercicio que va en dos días puede quedarse atascado con una serie que siempre falla

**File:** src/lib/fitness/progression.ts:259
**Found:** 2026-12-28 by /audit (scope: current; lens: quality, security, performance, tests)
**Why it matters:** El ajuste es por día, pero «dos sesiones seguidas» mezcla los dos días. Si Push y Upper caen al final con 9, 9, 4, Push baja a 2 series y sale bien. Desde ahí se alternan una buena de Push y una mala de Upper: nunca hay dos malas seguidas, y Upper sigue con 3 series y 9, 9, 4 sin perder la serie ni bajar el peso. La 55a sí bajaba el peso en ese caso. Lo mismo pasa con la serie extra: si solo un día la tiene y siempre cae, no se quita nunca, aunque la regla 7 es la única que puede hacerlo. Comprobado simulando 9 y 10 sesiones alternas. Afecta a los ejercicios con dos días comparables: press inclinado, aperturas, elevaciones laterales y curl femoral, y encogimientos y elevación de talones con la serie extra. Los tests solo cubren sesiones de un mismo día.
**Suggested fix:** Requiere una decisión del usuario. Opción recomendada: para quitar o devolver una serie, cada día mira sus dos últimas sesiones comparables propias (Push con Push). Mientras las dos últimas malas caen al final pero son de días distintos, se repite el peso y se espera, salvo que no se pueda quitar la serie. Subir o bajar el peso sigue mirando todas las comparables. Añadir tests con dos días alternos.
**Resolution:** Reparado el 2026-12-28 con la opción recomendada, aprobada por el usuario. Quitar y devolver miran las dos últimas sesiones comparables del mismo día (`dropSet` y `restoreSet` en progression.ts). Si las dos últimas malas son de días distintos se repite el peso, salvo que no se pueda quitar la serie: baja el peso. Tests con Push y Upper alternos en progression.test.ts. Revisado el 2026-12-28: con los dos días en el orden planeado ya no se atasca, pero no se cierra todavía. La reparación trajo F-05, y queda un caso del mismo atasco en F-06. Cerrado por `/audit` el 2026-12-28, con F-05 y F-06 ya reparados: 90 000 sesiones de dos días con un 10 % fuera de orden, sin atascos.

### 55b/F-02 [P1] closed - La serie extra de un día le quita una serie al otro

**File:** src/lib/fitness/progression.ts:259
**Found:** 2026-12-28 by /audit (scope: current; lens: quality, security, performance, tests)
**Why it matters:** Una sesión con más series que las que tocan hoy cuenta igual como prueba. Dos Push seguidos con la cuarta serie extra en 9, 9, 9, 4 (por ejemplo, si faltas a Upper) dejan Upper en 2 series, aunque las 3 series de Upper estaban en rango. Si no se puede quitar, baja el peso de Upper por una serie que añadió la app. Comprobado ejecutando el motor.
**Suggested fix:** La opción recomendada de F-01 lo resuelve para las series, porque cada día se juzga con las suyas. Para el peso, no contar como mala en un día una sesión de otro día que solo falló en su serie extra. Añadir un test con la serie extra en un solo día.
**Resolution:** Reparado el 2026-12-28. Cada día usa solo sus sesiones para cambiar series, y `progressionInputs` lee sin la serie extra las sesiones de otro día, o las del mismo cuando ya se quitó. Tests en progression.test.ts. Cerrado por `/audit` el 2026-12-28: la serie extra se lee solo en el día que la tiene, los tests lo cubren y quitar esa regla los hace fallar.

### 55b/F-03 [P2] closed - El resumen lee todo el historial de la rutina, sin el tope de 10

**File:** src/lib/fitness/session-summary.ts:96
**Found:** 2026-12-28 by /audit (scope: current; lens: quality, security, performance, tests)
**Why it matters:** La spec pide «una consulta, con el tope de 10 sesiones por ejercicio». La consulta del resumen no tiene `take`: trae todas las sesiones anteriores con sus series y descarta el resto en memoria. Antes solo lo hacía con los ejercicios de la sesión; ahora, con toda la rutina, en cada resumen que se abre. Crece con cada semana de entreno contra una base remota. No se midió el tiempo.
**Suggested fix:** Leer las semanas de descarga junto con los ajustes y la rutina, que ya se leen antes, y usar la misma lectura con tope que la sesión (`loadHistory`), movida a `progression-history.ts`. Se borra la consulta propia del resumen. El test que fija que el historial no espera a las semanas cambia: ya no hay espera extra. Requisito que se pierde: ninguno.
**Resolution:** Reparado el 2026-12-28. El resumen usa `loadHistory` de progression-history.ts, con el tope de 10, igual que la sesión. return-mark.test.ts comprueba el tope. Cerrado por `/audit` el 2026-12-28: una sola lectura con `take: 10` para la sesión y el resumen, sin pasos de lectura añadidos.

### 55b/F-04 [P3] closed - Crear la sesión lee dos veces las semanas de descarga

**File:** src/lib/fitness/sessions.ts:492
**Found:** 2026-12-28 by /audit (scope: current; lens: quality, security, performance, tests)
**Why it matters:** `deloadWeekFor(today)` y `deloadWeek.findMany` piden lo mismo a la vez. La lista completa ya basta para saber si hoy es descarga.
**Suggested fix:** Usar `inDeloadWeek(today, ...)` con la lista, como hace la sesión en curso, y borrar `deloadWeekFor`, que solo se usa aquí. Requisito que se pierde: ninguno.
**Resolution:** Reparado el 2026-12-28. `createSession` lee una vez las semanas de descarga y usa `inDeloadWeek`; `deloadWeekFor` se borró. Cerrado por `/audit` el 2026-12-28: una sola lectura y ninguna referencia a `deloadWeekFor` en src ni docs.

### 55b/F-05 [P2] closed - El peso puede bajar dos veces por las mismas dos sesiones

**File:** src/lib/fitness/progression.ts:222
**Found:** 2026-12-28 by /audit (scope: current; lens: quality, security, performance, tests)
**Why it matters:** La spec pide para la regla 3 «que el peso no haya cambiado después», y la 55a ya evitaba repetir una bajada tras volver al mismo peso. `dropsTwice` solo mira que el peso actual sea igual al de las dos caídas, no si entre medias se bajó. Ejemplo: dos sesiones de 9, 9, 4 con 60 kg, baja a 50, vuelves a 60 llegando más fresco y haces 9, 9, 8. La app baja otra vez a 50 kg, o quita una serie; la 55a pedía una rep más. También pasa si fue el otro día el que bajó y volvió a subir. Hace falta que ese día no tenga una sesión comparable nueva entre medias, por eso es raro: 9 veces en 90 000 sesiones simuladas con un 10 % fuera de orden. Lo introdujo la reparación de F-01 y ningún test lo cubre.
**Suggested fix:** En `dropsTwice`, exigir que ninguna sesión posterior a `D1` tenga un peso menor que el suyo. Probado en una copia: los cuatro casos vuelven a pedir una rep más. Añadir un test por cada camino, bajar el peso y quitar la serie. Requisito que se pierde: ninguno.
**Resolution:** Reparado el 2026-12-28. `dropsTwice` no usa las dos caídas si después hubo una sesión con menos peso, de cualquier día. Test en progression.test.ts con los dos caminos, el otro día y el mismo, y con o sin poder quitar la serie. Cerrado por `/audit` el 2026-12-28: en tres simulaciones de 90 000 sesiones ninguna bajada reutiliza las mismas dos sesiones, y quitar la condición hace fallar el test.

### 55b/F-06 [P2] closed - Un día no quita su serie si el otro se hace siempre más tarde de lo planeado

**File:** src/lib/fitness/progression.ts:225
**Found:** 2026-12-28 by /audit (scope: current; lens: quality, security, performance, tests)
**Why it matters:** La decisión de F-01 es que para quitar una serie «cada día mira solo sus dos últimas sesiones». `dropsTwice` exige que la sesión más nueva de cualquier día no sea cansada. Si Push cae siempre en 9, 9, 4 y Upper se hace siempre con 6 o más series previas de las planeadas, Push sigue con 3 series sin límite: ni quita la serie ni baja el peso. Comprobado con 6 sesiones de Push alternadas con Upper. Se arregla solo en cuanto Upper se hace una vez en su orden. La 55a tampoco bajaba el peso en ese caso.
**Suggested fix:** En `dropsTwice`, mirar el cansancio de la última sesión de ese día (`ownDay[0]`) y no el de `L`. La regla 2 sigue antes: si `L` llegó cansada y rindió menos, se repite. Probado en una copia: Push pierde la serie en su tercera sesión. Añadir un test. Requisito que se pierde: ninguno.
**Resolution:** Reparado el 2026-12-28. `dropsTwice` mira el cansancio de la última sesión de ese día. La regla 2 sigue antes. Test en progression.test.ts. Cerrado por `/audit` el 2026-12-28: Push pierde la serie en su tercera sesión aunque Upper llegue siempre cansado, y volver a la condición anterior hace fallar el test.
