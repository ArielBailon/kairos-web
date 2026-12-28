// What the three readers of the progression engine (open session, summary and
// routine status) share, so they give it the same data (55a).

import type { Prisma } from "@/generated/prisma/client";
import { parseDateKey } from "@/lib/date";
import { prisma } from "@/lib/prisma";
import { plannedPriorSets, priorSets, type FatigueSlot } from "./fatigue";
import { loadStepFor, sessionParamsFromRoutine, type FitnessSettingsValues } from "./params";
import {
  MAX_SESSIONS,
  progressionInputs,
  wantedSetChange,
  type ProgressionHistoryRow,
  type SetAdjust,
  type SetPlan,
} from "./progression";
import type { MuscleMap } from "./seed-data";
import { activeAdjust, adjustOf, canChangeSets, setsBeforeExtra, type VolumeSlot } from "./set-plan";
import { addDays } from "./week";

const WORKING_SET = { completed: true, reps: { gt: 0 } } satisfies Prisma.SetLogWhereInput;

export const HISTORY_ENTRY_SELECT = {
  id: true,
  repMin: true,
  targetRir: true,
  replacedFromExerciseId: true,
  target: true,
  session: { select: { id: true, date: true, returnSession: true, routineDayId: true } },
  sets: { where: WORKING_SET, orderBy: { setNumber: "asc" } },
} satisfies Prisma.SessionExerciseSelect;

export type HistoryEntry = Prisma.SessionExerciseGetPayload<{ select: typeof HISTORY_ENTRY_SELECT }>;

export const historySets = (entry: HistoryEntry) =>
  entry.sets.map((s) => ({
    weightKg: s.weightKg === null ? null : s.weightKg.toNumber(),
    reps: s.reps,
    completed: s.completed,
    rir: s.rir,
  }));

const ROUTINE_SLOT_SELECT = {
  routineDayId: true,
  exerciseId: true,
  order: true,
  sets: true,
  reps: true,
  rir: true,
  supersetGroup: true,
  exercise: {
    select: {
      muscles: true,
      progressionSpeed: true,
      equipment: true,
      loadStep: true,
      repMin: true,
      repMax: true,
      targetRir: true,
    },
  },
} satisfies Prisma.RoutineExerciseSelect;

export type RoutineSlot = Prisma.RoutineExerciseGetPayload<{ select: typeof ROUTINE_SLOT_SELECT }>;

// The whole routine: each session is compared with the plan of its own day too,
// and the weekly volume counts every day.
export const loadRoutineSlots = (): Promise<RoutineSlot[]> =>
  prisma.routineExercise.findMany({ select: ROUTINE_SLOT_SELECT });

// Sets planned before an exercise on a routine day. A replaced one has the
// position of the original.
export const plannedFatigueOf = (
  routine: RoutineSlot[],
  routineDayId: number | null,
  slot: { exerciseId: number; replacedFromExerciseId: number | null }
) =>
  plannedPriorSets(
    routine.filter((x) => x.routineDayId === routineDayId),
    slot.replacedFromExerciseId ?? slot.exerciseId
  );

// Engine rows per exercise, with the fatigue each one was done with. One read
// for the sessions of every exercise.
export async function toProgressionHistory(
  byExercise: Map<number, HistoryEntry[]>,
  routine: RoutineSlot[]
): Promise<Map<number, ProgressionHistoryRow[]>> {
  const sessionIds = [...new Set([...byExercise.values()].flat().map((e) => e.session.id))];
  const slots =
    sessionIds.length === 0
      ? []
      : await prisma.sessionExercise.findMany({
          where: { sessionId: { in: sessionIds } },
          select: {
            id: true,
            sessionId: true,
            exerciseId: true,
            order: true,
            sets: { where: WORKING_SET, select: { completedAt: true } },
          },
        });
  const bySession = new Map<number, FatigueSlot[]>();
  for (const slot of slots) bySession.set(slot.sessionId, [...(bySession.get(slot.sessionId) ?? []), slot]);

  return new Map(
    [...byExercise].map(([exerciseId, entries]) => [
      exerciseId,
      entries.map((e) => ({
        // Return sessions (33) pause the stall rule (F-21).
        returning: e.session.returnSession !== null,
        fatigue: priorSets(bySession.get(e.session.id) ?? [], e.id),
        dayPlan: plannedFatigueOf(routine, e.session.routineDayId, {
          exerciseId,
          replacedFromExerciseId: e.replacedFromExerciseId,
        }),
        repMin: e.repMin,
        targetRir: e.targetRir,
        routineDayId: e.session.routineDayId,
        // A substitute was done with the sets of the original exercise (55b).
        setAdjust: e.replacedFromExerciseId === null ? adjustOf(e.target) : null,
        setsBeforeExtra: setsBeforeExtra(e.target),
        sets: historySets(e),
      })),
    ])
  );
}

// Progression history (32b) by exercise id: the newest COMPLETED sessions among
// `session` whose entry for the exercise has a completed set with reps > 0. One
// read for all of them: `take` counts per exercise. Sessions in a deload week
// are left out (see inDeloadWeek).
export async function loadHistory(
  session: Prisma.WorkoutSessionWhereInput,
  exerciseIds: number[],
  deloadWeeks: { startDate: string }[],
  routine: RoutineSlot[] | Promise<RoutineSlot[]>
): Promise<Map<number, ProgressionHistoryRow[]>> {
  const rows = await prisma.exercise.findMany({
    where: { id: { in: exerciseIds } },
    select: {
      id: true,
      sessionExercises: {
        where: {
          session: {
            ...session,
            status: "COMPLETED",
            NOT: deloadWeeks.map(({ startDate }) => ({
              date: { gte: parseDateKey(startDate)!, lte: parseDateKey(addDays(startDate, 6))! },
            })),
          },
          sets: { some: WORKING_SET },
        },
        orderBy: [{ session: { date: "desc" } }, { session: { startedAt: "desc" } }],
        take: MAX_SESSIONS,
        select: HISTORY_ENTRY_SELECT,
      },
    },
  });
  return toProgressionHistory(new Map(rows.map((x) => [x.id, x.sessionExercises])), await routine);
}

const volumeSlot = (slot: RoutineSlot): VolumeSlot => ({
  sets: slot.sets,
  supersetGroup: slot.supersetGroup,
  speed: slot.exercise.progressionSpeed,
  muscles: slot.exercise.muscles as MuscleMap,
});

// Adjustment of a routine slot (55b): the one of its newest session on that day.
const activeAdjustOf = (slot: RoutineSlot, rows: ProgressionHistoryRow[] | undefined): SetAdjust =>
  activeAdjust(
    volumeSlot(slot),
    rows?.find((r) => r.routineDayId === slot.routineDayId && r.setAdjust != null)?.setAdjust ?? 0
  );

// Whether the routine alone, without the adjustments of the week, leaves room to
// remove a set: the open session can tell it without deciding again.
const canDrop = (slot: RoutineSlot, active: SetAdjust, routine: RoutineSlot[]): boolean =>
  canChangeSets(volumeSlot(slot), active, -1, routine.map((x) => ({ slot: volumeSlot(x), adjust: 0 })));

// Sets decision of a session that already exists, read from its target; the
// week may have changed since, so it is not decided again.
export function storedSetPlan(
  routine: RoutineSlot[],
  routineDayId: number | null,
  entry: { exerciseId: number; replacedFromExerciseId: number | null; target: string },
  rows: ProgressionHistoryRow[]
): SetPlan | undefined {
  const slot = routine.find((x) => x.routineDayId === routineDayId && x.exerciseId === entry.exerciseId);
  if (!slot || entry.replacedFromExerciseId !== null) return undefined;
  const active = activeAdjustOf(slot, rows);
  const adjust = adjustOf(entry.target);
  return {
    active,
    change: Math.sign(adjust - active) as SetAdjust,
    count: slot.sets + adjust,
    canDrop: canDrop(slot, active, routine),
  };
}

// Engine inputs of the next session of a routine day, by exercise id, with the
// number of sets already decided (55b). One exercise after another in routine
// order: a set given to the first one counts in the volume of the next.
// `changeSets: false` (return mode) keeps the active number. `history` must
// hold every exercise of the routine.
export function planDay(input: {
  routine: RoutineSlot[];
  routineDayId: number;
  history: Map<number, ProgressionHistoryRow[]>;
  settings: FitnessSettingsValues;
  changeSets?: boolean;
}) {
  const { routine, routineDayId, history, settings, changeSets = true } = input;
  const week = routine.map((x) => ({
    source: x,
    slot: volumeSlot(x),
    adjust: activeAdjustOf(x, history.get(x.exerciseId)),
  }));
  const day = week
    .filter((x) => x.source.routineDayId === routineDayId)
    .sort((a, b) => a.source.order - b.source.order);

  return new Map(
    day.map((x) => {
      const { source, adjust: active } = x;
      const { exercise } = source;
      const inputsFor = (change: SetAdjust) => {
        const count = source.sets + active + change;
        return progressionInputs({
          session: sessionParamsFromRoutine(source),
          exercise,
          loadStep: loadStepFor(
            { loadStep: exercise.loadStep?.toNumber() ?? null, equipment: exercise.equipment },
            settings
          ),
          plannedSets: count,
          plannedFatigue: plannedFatigueOf(routine, routineDayId, {
            exerciseId: source.exerciseId,
            replacedFromExerciseId: null,
          }),
          routineDayId,
          setPlan: { active, change, count, canDrop: canDrop(source, active, routine) },
          history: history.get(source.exerciseId) ?? [],
        });
      };
      const same = inputsFor(0);
      const wanted = changeSets ? wantedSetChange(same.params, same.history) : 0;
      if (wanted === 0 || !canChangeSets(x.slot, active, wanted, week)) return [source.exerciseId, same] as const;
      x.adjust = (active + wanted) as SetAdjust;
      return [source.exerciseId, inputsFor(wanted)] as const;
    })
  );
}
