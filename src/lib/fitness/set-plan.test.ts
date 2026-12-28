import { describe, expect, it } from "vitest";
import type { SetAdjust } from "./progression";
import { activeAdjust, adjustOf, canChangeSets, setsBeforeExtra, targetText, type VolumeSlot } from "./set-plan";

const slot = (over: Partial<VolumeSlot> = {}): VolumeSlot => ({
  sets: 3,
  supersetGroup: null,
  speed: "NORMAL",
  muscles: { cuads: 1 }, // MAV 12-18
  ...over,
});
// The slot under test plus another one that fills the week up to `total` sets.
const weekOf = (x: VolumeSlot, total: number, otherAdjust: SetAdjust = 0) => [
  { slot: x, adjust: 0 as SetAdjust },
  { slot: slot({ sets: total - x.sets, muscles: x.muscles }), adjust: otherAdjust },
];

describe("the adjustment in the target", () => {
  it.each([
    [2, -1, "2 × 8 · RIR 2 · 1 serie menos"],
    [3, 0, "3 × 8 · RIR 2"],
    [4, 1, "4 × 8 · RIR 2 · 1 serie más"],
  ] as const)("%i sets, %i", (sets, adjust, text) => {
    expect(targetText({ reps: "8", rir: 2 }, sets, adjust)).toBe(text);
    expect(adjustOf(text)).toBe(adjust);
  });

  it("is 0 in any other target", () => {
    for (const text of ["", "3 × 8–10 · RIR 2", "2 × 8 · RIR 2 · descarga", "3 series · RIR 1–2"]) {
      expect(adjustOf(text)).toBe(0);
    }
  });
});

it("setsBeforeExtra is the routine's number, only with an extra set", () => {
  expect(setsBeforeExtra("4 × 8 · RIR 2 · 1 serie más")).toBe(3);
  for (const text of ["2 × 8 · RIR 2 · 1 serie menos", "3 × 8 · RIR 2", "2 × 8 · RIR 2 · descarga"]) {
    expect(setsBeforeExtra(text)).toBeUndefined();
  }
});

describe("activeAdjust", () => {
  it("applies to today's routine", () => {
    const four = slot({ sets: 4 });
    expect(four.sets + activeAdjust(four, -1)).toBe(3);
    expect(activeAdjust(slot({ sets: 2 }), -1)).toBe(0); // never below 2
    expect(activeAdjust(slot({ sets: 2 }), 1)).toBe(1);
  });

  it("is always 0 in supersets and PROTECTED exercises", () => {
    for (const stored of [-1, 1] as const) {
      expect(activeAdjust(slot({ supersetGroup: "A" }), stored)).toBe(0);
      expect(activeAdjust(slot({ speed: "PROTECTED" }), stored)).toBe(0);
    }
  });
});

describe("canChangeSets", () => {
  it("removes a set down to mavLow, not below", () => {
    expect(canChangeSets(slot(), 0, -1, weekOf(slot(), 13))).toBe(true); // 12 left
    expect(canChangeSets(slot(), 0, -1, weekOf(slot(), 12))).toBe(false);
  });

  it("adds a set up to mavHigh, not above", () => {
    expect(canChangeSets(slot(), 0, 1, weekOf(slot(), 17))).toBe(true); // 18 in all
    expect(canChangeSets(slot(), 0, 1, weekOf(slot(), 18))).toBe(false);
  });

  it("counts the active adjustments of the other days", () => {
    expect(canChangeSets(slot(), 0, -1, weekOf(slot(), 13, -1))).toBe(false);
    expect(canChangeSets(slot(), 0, 1, weekOf(slot(), 17, 1))).toBe(false);
    expect(canChangeSets(slot(), 0, 1, weekOf(slot(), 18, -1))).toBe(true);
  });

  it("never goes below 2 sets nor more than 1 away from the routine", () => {
    expect(canChangeSets(slot({ sets: 2 }), 0, -1, weekOf(slot({ sets: 2 }), 15))).toBe(false);
    expect(canChangeSets(slot(), -1, -1, weekOf(slot(), 15))).toBe(false);
    expect(canChangeSets(slot(), 1, 1, weekOf(slot(), 15))).toBe(false);
  });

  it("always lets an exercise go back to the routine", () => {
    expect(canChangeSets(slot(), 1, -1, weekOf(slot(), 5))).toBe(true); // below mavLow
    expect(canChangeSets(slot(), -1, 1, weekOf(slot(), 30))).toBe(true); // above mavHigh
  });

  it("never changes supersets or PROTECTED exercises", () => {
    for (const fixed of [slot({ supersetGroup: "A" }), slot({ speed: "PROTECTED" })]) {
      expect(canChangeSets(fixed, 0, -1, weekOf(fixed, 15))).toBe(false);
      expect(canChangeSets(fixed, 0, 1, weekOf(fixed, 15))).toBe(false);
    }
  });

  it("looks at the direct muscles, and at the indirect ones only without any", () => {
    // Glutes are at 0: only their own exercise would mind.
    const press = slot({ muscles: { cuads: 1, gluteo: 0.5 } });
    expect(canChangeSets(press, 0, -1, weekOf(press, 13))).toBe(true);
    const hyper = slot({ muscles: { gluteo: 0.5 } }); // MAV 4-12, half a set each
    expect(canChangeSets(hyper, 0, -1, weekOf(hyper, 9))).toBe(true); // 4.5 -> 4
    expect(canChangeSets(hyper, 0, -1, weekOf(hyper, 8))).toBe(false); // 4 -> 3.5
  });
});
