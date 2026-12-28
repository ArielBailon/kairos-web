# Feature: Nuevo orden de la rutina

**From build-plan:** feature 55c
**Build attempt:** 1
**Branch:** `feature/nuevo-orden-de-la-rutina`
**Status:** verified

## Goal

La rutina pone los compuestos antes que los aislados en Push, Upper y Legs B, y sube
las series de pantorrilla, abdomen y trapecio hasta su mínimo semanal (`mavLow`). El
cambio llega a la base de datos real solo después de compararla y de que el usuario dé
permiso.

## Requirements

Del build plan (55 y 55c), palabra por palabra:

> 55. Progresión con orden real y fatiga - la sugerencia de la
> próxima sesión toma en cuenta el orden en que se hicieron los
> ejercicios y la fatiga acumulada. Sin migración ni cambios en la
> forma de la API.

> 55c. Nuevo orden de la rutina - compuestos antes que
> aislados en Push, Upper y Legs B. El seed contra datos
> reales se corre solo con permiso.

De `decisions.md`:

- [55c] Orden de la rutina: «Compuestos primero, luego aislados»: «Push: press militar antes de aperturas.» «Upper: jalón unilateral arrodillado antes de aperturas.» «Legs B: prensa con pies altos antes de curl femoral.» «Legs A: sin cambios. Las hiperextensiones se quedan al final a propósito.» «La superserie de Upper sigue junta.»
- [55c] «El orden llega a la base con `npm run db:seed`, que borra y recrea los ejercicios de cada día. Antes de correrlo contra datos reales, compara la rutina guardada con el seed y pídeme permiso.»
- [55c] Series por debajo de `mavLow` en pantorrilla (8 de 12), abdomen (12 de 16) y trapecio (7.5 de 12): «Subirlas en la 55c». «Harían falta unas 13 series más por semana (4 de pantorrilla, 4 de abdomen y 5 de trapecio), con sesiones más largas. Te propongo el reparto por día en la spec.» El «Legs A: sin cambios» sigue valiendo para el orden, no para las series (2026-12-28).
- [55c] Reparto de las series, aprobado al ejecutar `/implement` sin cambios: talones 6 en Legs A y Legs B; elevaciones de piernas 4 en Push, Legs A y Legs B; plancha 4; encogimientos 5 en Push y Upper; face pull 4 (2026-12-28).
- [55b] El ajuste se guarda en el objetivo de la tarjeta, sin migración: «Sí, en el objetivo»: «2 × 8 · RIR 2 · 1 serie menos» o «4 × 8 · RIR 2 · 1 serie más». Si cambian las series de la rutina, el ajuste se aplica sobre el número nuevo (2026-12-28).

## In scope

- `ROUTINE` en `src/lib/fitness/seed-data.ts`: tres cambios de orden y nueve de series.
- Tests de la rutina y del volumen semanal planeado.
- Comparar en solo lectura la base real con el seed, pedir permiso, correr
  `npm run db:seed` y volver a comparar.

## Out of scope

- Migraciones, cambios en la API, en el motor o en las pantallas.
- Cambiar `prisma/seed.ts`, reps, RIR, notas, descansos o límites de MAV.
- Ejercicios nuevos en la rutina. Pull no cambia.
- Glúteo planeado en 13, uno por encima de `mavHigh` (12): ya estaba así.
- Las sesiones ya hechas o en curso: guardan su propio orden, objetivo y filas.

## Build loop

`stepReview: feature`: se hacen los pasos seguidos y se presenta un solo paquete de
revisión al final. La única parada obligatoria es el permiso del paso 3. Los commits de
checkpoint están desactivados. `/complete` hace el commit final.

## Build steps

- [x] **1. Orden y series en el seed.**
  - Aplicar en `ROUTINE` las tablas de Rutina nueva. Solo cambian la posición de tres
    ejercicios y el campo `sets` en nueve filas.
  - **Done when:** `seed-data.test.ts` prueba, y falla antes del cambio, que Push tiene
    el press militar justo antes de las aperturas, Upper el jalón unilateral arrodillado
    justo antes de las aperturas y Legs B la prensa con pies altos justo antes del curl
    femoral; que Legs A conserva su orden, con las hiperextensiones en el séptimo puesto;
    que la superserie de Upper sigue junta; y las series nuevas de cada día.
    `volume.test.ts` prueba que lo planeado es 12 en pantorrilla, 16 en abdomen y 12 en
    trapecio. Pasan `npm test`, `npm run lint` y `npm run build`.
- [x] **2. Comparar la base real con el seed, sin escribir.**
  - Un script temporal fuera del repo lee todo lo que el seed escribe (ver Qué
    compara) y lista cada diferencia, y dice si hay un entreno `IN_PROGRESS`.
  - **Done when:** se muestra al usuario la lista completa, separando lo que pide esta
    spec de cualquier otra diferencia. Si hay otra, se explica qué valor se perdería.
- [x] **3. Correr el seed con permiso.**
  - Preguntar al usuario y esperar su sí. Este permiso no se deduce de aprobar la
    spec. No correrlo con un entreno en curso.
  - **Done when:** `npm run db:seed` termina sin error y la misma comparación no
    encuentra diferencias; el número de sesiones, series registradas y notas de
    ejercicios es el mismo que antes. Si el usuario dice que no, la 55c queda sin cerrar
    y la base no cambia.
  - **Hecho el 2026-12-28**, con el permiso del usuario: «sí, corre el seed». Antes había 15
    diferencias, todas de esta spec; después, ninguna. Siguen 50 sesiones, 1402 series y 13
    ejercicios con nota.

## Rutina nueva

**Orden.** Cada cambio intercambia dos ejercicios seguidos; el resto queda igual.

| Día | Antes | Después |
|---|---|---|
| Push, 3.º y 4.º | aperturas, press militar | press militar, aperturas |
| Upper, 3.º y 4.º | aperturas, jalón unilateral arrodillado | jalón unilateral arrodillado, aperturas |
| Legs B, 2.º y 3.º | curl femoral, prensa con pies altos | prensa con pies altos, curl femoral |

**Series.** Reparto propuesto; se aprueba con esta spec.

| Ejercicio | Push | Legs A | Upper | Legs B |
|---|---|---|---|---|
| Elevación de talones de pie | | 4 → 6 | | 4 → 6 |
| Elevaciones de piernas en L | 3 → 4 | 3 → 4 | | 3 → 4 |
| Plancha | | 3 → 4 | | |
| Encogimientos con barra | 3 → 5 | | 3 → 5 | |
| Face pull en polea | | | 3 → 4 | |

| Músculo | Antes | Después | MAV |
|---|---|---|---|
| Pantorrilla | 8 | 12 | 12-16 |
| Abdomen | 12 | 16 | 16-20 |
| Trapecio | 7.5 | 12 | 12-20 |
| Deltoide posterior | 10 | 11 | 10-16 |

| Día | Series antes | Series después |
|---|---|---|
| Push | 27 | 30 |
| Pull | 28 | 28 |
| Legs A | 32 | 36 |
| Upper | 28 | 31 |
| Legs B | 29 | 32 |

## Files / areas

| Área | Archivos |
|---|---|
| Rutina | `src/lib/fitness/seed-data.ts` |
| Tests | `src/lib/fitness/seed-data.test.ts`, `src/lib/fitness/volume.test.ts` |
| Se ejecuta, no cambia | `prisma/seed.ts` |

## Data / contracts

**Qué compara el paso 2**, que es todo lo que el seed sobrescribe:

- `MuscleGroup`: todos los campos.
- `Exercise`, por `slug`: `name`, `muscles`, `isElbowFriendly`, `active`, `category`,
  `equipment`, `progressionSpeed`, `repMin`, `repMax`, `targetRir` y `substituteIds`.
- `RoutineDay`, por `key`: `label`, `subtitle`, `dayOfWeek` y `order`.
- `RoutineExercise`, por día y `order`: ejercicio, `sets`, `reps`, `repMin`, `repMax`,
  `rir`, `note` y `supersetGroup`, y las filas que sobran o faltan.
- Notas vacías de un ejercicio que el seed rellenaría.

El seed no toca `notes` ya escritas, `restSec`, `loadStep`, `FitnessSettings` ni
`FitnessGoal` existentes, ni sesiones, series o cuerpo.

**Efecto en la progresión de la 55:**

- Ningún ejercicio cambia 6 series o más de fatiga planeada, así que las sesiones
  anteriores siguen siendo comparables y no se pierde progreso.
- El ajuste de una serie más o menos se aplica sobre el número nuevo. Una serie nueva
  sin historial copia el peso y las reps de la última.
- Pantorrilla, abdomen y trapecio quedan justo en `mavLow`: la app puede añadir una
  serie, pero no quitarla. Si las series nuevas caen dos veces, baja el peso.

**El seed no es una transacción:** si se corta a mitad, un día puede quedarse sin
ejercicios. Se arregla corriéndolo otra vez, porque siempre deja el mismo resultado.

**Progress** calcula las series planeadas con `ROUTINE` del código, no con la base.
Entre el seed y el despliegue mostrará los números antiguos; no afecta al entreno.

## Testing

- `npx vitest run src/lib/fitness` desde PowerShell mientras se trabaja; al final
  `npm test`, `npm run lint` y `npm run build`.
- Los tests no usan la base. La comparación antes y después del seed es la única
  prueba con datos reales.
- Sin pruebas de navegador: ninguna pantalla cambia.

## Notes for the AI

- El desarrollo local usa la base de datos de producción. No escribir en ella antes del
  sí del paso 3; el script del paso 2 solo lee.
- No crear entrenos de prueba ni imprimir la dirección de la base.
- Actualizar los tests que hoy fijan el orden de Push y las 4 series de talones.


<!-- blueprint:completion {"schemaVersion":2,"specBytes":8607,"specSha256":"b62480fe4c16131adb941ff8cd2d36b955df1792926f9df44a5e38020cdeecbf","branch":"refs/heads/feature/nuevo-orden-de-la-rutina","head":"2e83c469bdcbd173b82f649b893bcf92c505ff64","baseRef":"refs/heads/master","baseCommit":"2e83c469bdcbd173b82f649b893bcf92c505ff64","sourceTree":"351f61282410e14671c81151ae6a98fc32931d0f","landing":"local-merge","absentOptional":[]} -->
