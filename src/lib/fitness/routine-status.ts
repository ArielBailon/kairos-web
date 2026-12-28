// Engine status per routine exercise (34d/34e): the suggestion the next session
// would start from, without day modifiers. Used by the deload detector (STALLED
// count) and GET /api/v1/fitness/progression-status.

import { Prisma } from "@/generated/prisma/client";
import { toDateKey } from "@/lib/date";
import { prisma } from "@/lib/prisma";
import { inDeloadWeek } from "./deload";
import { loadStepFor, sessionParamsFromRoutine } from "./params";
import type { ProgressionSpeed } from "./params";
import { MAX_SESSIONS, progressionInputs, suggestProgression, type Suggestion } from "./progression";
import {
  HISTORY_ENTRY_SELECT,
  historySets,
  plannedFatigueOf,
  toProgressionHistory,
  type HistoryEntry,
} from "./progression-history";
import { getFitnessSettings } from "./settings";

export type RoutineExerciseStatus = {
  exerciseId: number;
  slug: string;
  name: string;
  progressionSpeed: ProgressionSpeed;
  params: {
    repMin: number | null;
    repMax: number | null;
    targetRir: number | null;
    loadStepKg: number | null;
    plannedSets: number;
  };
  lastSession: { date: string; sets: { weightKg: number; reps: number; rir: number | null }[] } | null;
  suggestion: Suggestion;
};

const num = (d: Prisma.Decimal | null) => (d === null ? null : d.toNumber());

// One entry per distinct routine exercise, in routine order; the first slot's
// params win when an exercise appears on several days.
export async function loadRoutineStatus(): Promise<RoutineExerciseStatus[]> {
  const [slots, settings, weeks] = await Promise.all([
    prisma.routineExercise.findMany({
      include: { exercise: true, routineDay: { select: { order: true } } },
      orderBy: [{ routineDay: { order: "asc" } }, { order: "asc" }],
    }),
    getFitnessSettings(),
    prisma.deloadWeek.findMany({ select: { startDate: true } }),
  ]);
  const deloadWeeks = weeks.map((w) => ({ startDate: toDateKey(w.startDate) }));
  const firstSlot = new Map<number, (typeof slots)[number]>();
  for (const slot of slots) if (!firstSlot.has(slot.exerciseId)) firstSlot.set(slot.exerciseId, slot);
  if (firstSlot.size === 0) return [];

  // One query: every completed entry with working sets, newest first;
  // MAX_SESSIONS per exercise outside deload weeks, plus the newest one of any kind.
  const entries = await prisma.sessionExercise.findMany({
    where: {
      exerciseId: { in: [...firstSlot.keys()] },
      session: { status: "COMPLETED" },
      sets: { some: { completed: true, reps: { gt: 0 } } },
    },
    orderBy: [{ session: { date: "desc" } }, { session: { startedAt: "desc" } }],
    select: {
      exerciseId: true,
      ...HISTORY_ENTRY_SELECT,
    },
  });
  const newest = new Map<number, HistoryEntry>();
  const picked = new Map<number, HistoryEntry[]>();
  for (const e of entries) {
    const list = picked.get(e.exerciseId) ?? [];
    if (!newest.has(e.exerciseId)) newest.set(e.exerciseId, e);
    if (list.length < MAX_SESSIONS && !inDeloadWeek(toDateKey(e.session.date), deloadWeeks)) list.push(e);
    picked.set(e.exerciseId, list);
  }
  const history = await toProgressionHistory(picked, slots);

  return [...firstSlot.values()].map((slot) => {
    const loadStepKg = loadStepFor({ loadStep: num(slot.exercise.loadStep), equipment: slot.exercise.equipment }, settings);
    const inputs = progressionInputs({
      session: sessionParamsFromRoutine(slot),
      exercise: slot.exercise,
      loadStep: loadStepKg,
      plannedSets: slot.sets,
      plannedFatigue: plannedFatigueOf(slots, slot.routineDayId, {
        exerciseId: slot.exerciseId,
        replacedFromExerciseId: null,
      }),
      history: history.get(slot.exerciseId) ?? [],
    });
    const last = newest.get(slot.exerciseId);
    return {
      exerciseId: slot.exerciseId,
      slug: slot.exercise.slug,
      name: slot.exercise.name,
      progressionSpeed: slot.exercise.progressionSpeed,
      params: {
        repMin: inputs.params.repMin,
        repMax: inputs.params.repMax,
        targetRir: inputs.params.targetRir,
        loadStepKg,
        plannedSets: slot.sets,
      },
      lastSession: last
        ? {
            date: toDateKey(last.session.date),
            sets: historySets(last).map((s) => ({ weightKg: s.weightKg ?? 0, reps: s.reps ?? 0, rir: s.rir })),
          }
        : null,
      suggestion: suggestProgression(inputs.params, inputs.history),
    };
  });
}
