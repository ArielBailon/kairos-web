import { describe, expect, it } from "vitest";
import { fatigueLevel, plannedPriorSets, priorSets, type FatigueSlot } from "./fatigue";

// at(5) -> five minutes into the session; null = no stored time.
const at = (min: number | null) => ({
  completedAt: min === null ? null : new Date(Date.UTC(2026, 11, 28, 12, min)),
});
const slot = (id: number, order: number, minutes: (number | null)[]): FatigueSlot => ({
  id,
  exerciseId: id * 100,
  order,
  sets: minutes.map(at),
});

describe("priorSets", () => {
  it("counts the sets of the exercises before it in the routine's order", () => {
    const slots = [slot(1, 1, [1, 3, 5]), slot(2, 2, [7, 9, 11]), slot(3, 3, [13, 15])];
    expect(slots.map((s) => priorSets(slots, s.id))).toEqual([0, 3, 6]);
  });

  it("follows the real order when it changed", () => {
    const slots = [slot(1, 1, [20, 22, 24]), slot(2, 2, [1, 3, 5]), slot(3, 3, [7, 9, 11, 13])];
    expect(slots.map((s) => priorSets(slots, s.id))).toEqual([7, 0, 3]);
  });

  it("counts only the first partner set in an alternating superset", () => {
    const slots = [slot(1, 1, [1, 3]), slot(2, 2, [5, 9, 13]), slot(3, 3, [7, 11, 15])];
    expect(priorSets(slots, 2)).toBe(2);
    expect(priorSets(slots, 3)).toBe(3);
  });

  it("uses the planned order when a time is missing", () => {
    const slots = [slot(1, 1, [null, null]), slot(2, 2, [1, 3]), slot(3, 3, [null])];
    expect(slots.map((s) => priorSets(slots, s.id))).toEqual([0, 2, 4]);
  });

  it("uses the planned order when the times are equal", () => {
    const slots = [slot(1, 1, [5, 5, 5]), slot(2, 2, [5, 5, 5])];
    expect(slots.map((s) => priorSets(slots, s.id))).toEqual([0, 3]);
  });

  it("counts the sets added by hand", () => {
    const slots = [slot(1, 1, [1, 2, 3, 4, 5]), slot(2, 2, [7])];
    expect(priorSets(slots, 2)).toBe(5);
  });

  it("does not count another entry of the same exercise", () => {
    const slots = [slot(1, 1, [1, 2]), { ...slot(2, 2, [3]), exerciseId: 100 }, slot(3, 3, [4])];
    expect(priorSets(slots, 2)).toBe(0);
    expect(priorSets(slots, 3)).toBe(3);
  });

  it("is null for an unknown slot", () => {
    expect(priorSets([slot(1, 1, [1])], 9)).toBeNull();
  });
});

describe("plannedPriorSets", () => {
  const day = [
    { exerciseId: 300, order: 3, sets: 4 },
    { exerciseId: 100, order: 1, sets: 3 },
    { exerciseId: 200, order: 2, sets: 3 },
  ];

  it("adds the sets planned before it, whatever the row order", () => {
    expect([100, 200, 300].map((id) => plannedPriorSets(day, id))).toEqual([0, 3, 6]);
  });

  it("is null for an exercise added outside the routine", () => {
    expect(plannedPriorSets(day, 999)).toBeNull();
    expect(plannedPriorSets([], 100)).toBeNull();
  });

  // A replaced exercise keeps the slot: the caller asks for the original one.
  it("gives a replaced exercise the position of the original", () => {
    const replaced = { exerciseId: 777, replacedFromExerciseId: 200 };
    expect(plannedPriorSets(day, replaced.replacedFromExerciseId ?? replaced.exerciseId)).toBe(3);
  });
});

describe("fatigueLevel", () => {
  it("5 sets of difference do not count, 6 do", () => {
    expect(fatigueLevel(11, 6)).toBe("COMPARABLE");
    expect(fatigueLevel(12, 6)).toBe("TIRED");
    expect(fatigueLevel(1, 6)).toBe("COMPARABLE");
    expect(fatigueLevel(0, 6)).toBe("FRESH");
  });

  it("is comparable when either side is unknown", () => {
    expect(fatigueLevel(null, 6)).toBe("COMPARABLE");
    expect(fatigueLevel(20, null)).toBe("COMPARABLE");
    expect(fatigueLevel(undefined, undefined)).toBe("COMPARABLE");
  });
});
