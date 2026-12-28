// Prior fatigue of an exercise (55a): how many sets of other exercises came
// before it. Pure: no Prisma, no clock. Every set counts the same.

// A difference this large makes two sessions not comparable.
const RELEVANT_SETS = 6;

// One exercise of a session with its working sets (completed, reps > 0).
export type FatigueSlot = {
  id: number;
  exerciseId: number;
  order: number;
  sets: { completedAt: Date | null }[];
};

const firstTime = (slot: FatigueSlot): number | null => {
  const times = slot.sets.flatMap((s) => (s.completedAt ? [s.completedAt.getTime()] : []));
  return times.length > 0 ? Math.min(...times) : null;
};

// Sets of other exercises done before the slot's first ✓. The planned order
// decides when a time is missing or equal (one web save stamps several sets).
export function priorSets(slots: FatigueSlot[], slotId: number): number | null {
  const slot = slots.find((x) => x.id === slotId);
  if (!slot) return null;
  const start = firstTime(slot);
  return slots
    .filter((x) => x.exerciseId !== slot.exerciseId)
    .flatMap((x) => x.sets.map((s) => ({ time: s.completedAt?.getTime() ?? null, order: x.order })))
    .filter(({ time, order }) =>
      start === null || time === null || time === start ? order < slot.order : time < start
    ).length;
}

// Sets the routine day plans before the exercise; null when it is not in it.
export function plannedPriorSets(
  day: { exerciseId: number; order: number; sets: number }[],
  exerciseId: number
): number | null {
  const slot = day.find((x) => x.exerciseId === exerciseId);
  if (!slot) return null;
  return day.filter((x) => x.order < slot.order).reduce((n, x) => n + x.sets, 0);
}

export type FatigueLevel = "TIRED" | "FRESH" | "COMPARABLE";

// Unknown fatigue on either side is comparable: there is nothing to compare.
export function fatigueLevel(actual: number | null | undefined, planned: number | null | undefined): FatigueLevel {
  if (actual == null || planned == null) return "COMPARABLE";
  if (actual - planned >= RELEVANT_SETS) return "TIRED";
  if (planned - actual >= RELEVANT_SETS) return "FRESH";
  return "COMPARABLE";
}
