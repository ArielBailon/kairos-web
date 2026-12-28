// What the three readers of the progression engine (open session, summary and
// routine status) share, so they give it the same data (55a).

import type { Prisma } from "@/generated/prisma/client";
import { prisma } from "@/lib/prisma";
import { plannedPriorSets, priorSets, type FatigueSlot } from "./fatigue";
import type { ProgressionHistoryRow } from "./progression";

const WORKING_SET = { completed: true, reps: { gt: 0 } } satisfies Prisma.SetLogWhereInput;

export const HISTORY_ENTRY_SELECT = {
  id: true,
  repMin: true,
  targetRir: true,
  replacedFromExerciseId: true,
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

type RoutineSlot = { routineDayId: number; exerciseId: number; order: number; sets: number };

// The whole routine: each session is compared with the plan of its own day too.
export const loadRoutineSlots = (): Promise<RoutineSlot[]> =>
  prisma.routineExercise.findMany({
    select: { routineDayId: true, exerciseId: true, order: true, sets: true },
  });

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
        sets: historySets(e),
      })),
    ])
  );
}
