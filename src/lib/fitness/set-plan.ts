// Number of sets (55b): the routine is the base and each exercise moves at most
// one set above or below it, per routine day. The adjustment is stored at the
// end of the session target, which the card already shows. Pure: no Prisma.

import type { ProgressionSpeed } from "./params";
import type { SetAdjust } from "./progression";
import { MUSCLE_GROUPS, type MuscleKey, type MuscleMap } from "./seed-data";
import { weeklyVolume } from "./volume";

const MIN_SETS = 2;
const LESS = " · 1 serie menos";
const MORE = " · 1 serie más";

// "2 × 8 · RIR 2 · 1 serie menos"
export const targetText = (slot: { reps: string; rir: number }, sets: number, adjust: SetAdjust): string =>
  `${sets} × ${slot.reps} · RIR ${slot.rir}${adjust === -1 ? LESS : adjust === 1 ? MORE : ""}`;

export const adjustOf = (target: string): SetAdjust => (target.endsWith(LESS) ? -1 : target.endsWith(MORE) ? 1 : 0);

// The routine's sets in a session that had an extra one: "4 × 8 · RIR 2 · 1 serie más" -> 3.
export const setsBeforeExtra = (target: string): number | undefined =>
  adjustOf(target) === 1 ? parseInt(target, 10) - 1 : undefined;

export type VolumeSlot = {
  sets: number;
  supersetGroup: string | null;
  speed: ProgressionSpeed;
  muscles: MuscleMap;
};

// Supersets and PROTECTED exercises always do the routine's sets.
const isFixed = (slot: VolumeSlot) => slot.supersetGroup !== null || slot.speed === "PROTECTED";

// The stored adjustment, as far as today's routine still allows it.
export const activeAdjust = (slot: VolumeSlot, stored: SetAdjust): SetAdjust =>
  isFixed(slot) || (stored === -1 && slot.sets - 1 < MIN_SETS) ? 0 : stored;

// Whether `slot` may gain or lose a set. `week` is the whole routine, `slot`
// included, with the active adjustments. Going back to the routine always may.
export function canChangeSets(
  slot: VolumeSlot,
  active: SetAdjust,
  change: SetAdjust,
  week: { slot: VolumeSlot; adjust: SetAdjust }[]
): boolean {
  if (isFixed(slot) || Math.abs(active + change) > 1) return false;
  if (active !== 0) return true;
  if (change < 0 && slot.sets - 1 < MIN_SETS) return false;

  const volume = weeklyVolume(week.map((x) => ({ muscles: x.slot.muscles, completedSets: x.slot.sets + x.adjust })));
  const muscles = Object.entries(slot.muscles) as [MuscleKey, number][];
  const direct = muscles.filter(([, factor]) => factor === 1);
  return (direct.length > 0 ? direct : muscles).every(([key, factor]) => {
    const { mavLow, mavHigh } = MUSCLE_GROUPS.find((m) => m.key === key)!;
    const next = volume[key] + change * factor;
    return change < 0 ? next >= mavLow : next <= mavHigh;
  });
}
