// Double-progression engine. Pure and deterministic: no Prisma, no clock, no I/O.
// Same params and history give a deeply equal suggestion.

import { fatigueLevel } from "./fatigue";
import type { ProgressionSpeed } from "./params";

// Sets above or below the routine (55b).
export type SetAdjust = -1 | 0 | 1;
// `active`: the adjustment before the session. `change`: what was decided for it.
// `count`: the sets that gives, even if rows are added or removed by hand later.
// `canDrop`: the routine leaves room to remove a set from here.
export type SetPlan = { active: SetAdjust; change: SetAdjust; count: number; canDrop: boolean };

export type ProgressionParams = {
  repMin: number | null;
  repMax: number | null;
  targetRir: number | null;
  loadStep: number | null; // null = bodyweight or no equipment
  speed: ProgressionSpeed;
  plannedSets: number;
  // Sets planned before this exercise next time (55a); null = not in the routine.
  plannedFatigue?: number | null;
  setPlan?: SetPlan;
};

export type HistorySet = { weightKg: number; reps: number; rir: number | null };
// Newest first. `returning`: done in return mode (33b), at a reduced weight.
// `fatigue`: sets of other exercises done before it (55a). `repMin` and
// `targetRir` are that day's own; without them the current params apply.
// `dayPlan`: sets its own routine day planned before it. `setAdjust`: the
// adjustment it was done with (55b), only in sessions of the same routine day.
export type HistorySession = {
  sets: HistorySet[];
  returning?: boolean;
  fatigue?: number | null;
  dayPlan?: number | null;
  repMin?: number | null;
  targetRir?: number | null;
  setAdjust?: SetAdjust | null;
};

export type SuggestionStatus = "UP_WEIGHT" | "ADD_REP" | "HOLD" | "DELOAD_LOAD" | "STALLED";
export type SuggestedSet = { weightKg: number | null; reps: number };
export type Suggestion = { status: SuggestionStatus; sets: SuggestedSet[]; reason: string };

// More than the stall window: tired and fresh sessions are skipped in it.
export const MAX_SESSIONS = 10;
const STALL_SESSIONS = 5;
// Reps the last set may miss without making the session a failure.
const LAST_SET_TOLERANCE = 2;
const DELOAD_FACTOR = 0.9;
const EPS = 1e-9;

// Two decimals at most, no floating-point residue.
export const round2 = (n: number) => Math.round(n * 100) / 100;

// "60 kg", "52.5 kg", "PC" for 0 kg (same convention as formatSet).
export const fmtWeight = (kg: number) => (kg === 0 ? "PC" : `${round2(kg)} kg`);

export const baseWeight = (s: HistorySession) => Math.max(...s.sets.map((x) => x.weightKg));
export const setE1rm = (x: HistorySet) => x.weightKg * (1 + x.reps / 30);
export const sessionE1rm = (s: HistorySession) => Math.max(...s.sets.map(setE1rm));

const allAtTop = (s: HistorySession, repMax: number) => s.sets.every((x) => x.reps >= repMax);
const totalReps = (s: HistorySession) => s.sets.reduce((n, x) => n + x.reps, 0);
const lastRirOf = (s: HistorySession) => s.sets[s.sets.length - 1].rir;

// A set below that day's repMin, unless only the last one falls short by 1 or 2
// reps and at least two others are in range.
function belowFloor(s: HistorySession, repMin: number): boolean {
  const short = s.sets.filter((x) => x.reps < repMin);
  if (short.length === 0) return false;
  const last = s.sets[s.sets.length - 1];
  const tolerated =
    short.length === 1 && short[0] === last && repMin - last.reps <= LAST_SET_TOLERANCE && s.sets.length >= 3;
  return !tolerated;
}
const sameBase = (a: HistorySession, b: HistorySession) => Math.abs(baseWeight(a) - baseWeight(b)) < EPS;

// Exactly `n` sets: set i comes from source i, extra sets copy the last one.
export function shape(source: SuggestedSet[], n: number): SuggestedSet[] {
  const out: SuggestedSet[] = [];
  for (let i = 0; i < n; i++) {
    const s = source[Math.min(i, source.length - 1)];
    out.push({ weightKg: s.weightKg === null ? null : round2(s.weightKg), reps: s.reps });
  }
  return out;
}

export const repeatLast = (last: HistorySession, n: number) =>
  shape(
    last.sets.map((x) => ({ weightKg: x.weightKg, reps: x.reps })),
    n,
  );

export const uniform = (weightKg: number | null, reps: number, n: number) => shape([{ weightKg, reps }], n);

// Sessions the engine reads: working sets only (reps > 0), empty sessions
// dropped, newest first, at most MAX_SESSIONS.
export const workingSessions = (history: HistorySession[]): HistorySession[] =>
  history
    .map((s) => ({ ...s, sets: s.sets.filter((x) => x.reps > 0) }))
    .filter((s) => s.sets.length > 0)
    .slice(0, MAX_SESSIONS);

// Each routine day progresses with its own sessions (55a): one done where its
// own day planned it says nothing about a day that plans it much earlier or
// later. When there is nothing else, every session is used.
function ownDaySessions(params: ProgressionParams, all: HistorySession[]): HistorySession[] {
  const own = all.filter(
    (s) =>
      s.dayPlan == null ||
      fatigueLevel(s.fatigue, params.plannedFatigue) === "COMPARABLE" ||
      fatigueLevel(s.fatigue, s.dayPlan) !== "COMPARABLE",
  );
  return own.length > 0 ? own : all;
}

export const relevantSessions = (params: ProgressionParams, history: HistorySession[]): HistorySession[] =>
  ownDaySessions(params, workingSessions(history));

// -10 % rounded down to the load step, at least one step below base, never below 0.
export function deloadWeight(base: number, loadStep: number): number {
  const target = Math.floor((base * DELOAD_FACTOR) / loadStep + EPS) * loadStep;
  return round2(Math.max(0, Math.min(target, base - loadStep)));
}

// The change of sets the history asks for (55b), before any limit.
export function wantedSetChange(params: ProgressionParams, history: HistorySession[]): SetAdjust {
  let wanted: SetAdjust = 0;
  suggestProgression(params, history, (change) => {
    wanted = change;
    return true;
  });
  return wanted;
}

// `changeSets` is asked when a rule wants to change the sets; the default only
// allows what was decided when the session was created.
export function suggestProgression(
  params: ProgressionParams,
  history: HistorySession[],
  changeSets: (change: SetAdjust) => boolean = (change) => params.setPlan?.change === change,
): Suggestion {
  const { repMin, repMax, targetRir, loadStep, speed, plannedSets, setPlan } = params;
  const n = Math.max(0, plannedSets);

  const all = workingSessions(history);
  const sessions = ownDaySessions(params, all);

  // 1. No history.
  if (sessions.length === 0) {
    return {
      status: "HOLD",
      sets: uniform(null, repMin ?? 0, n),
      reason:
        targetRir === null
          ? "Primera vez: elige un peso con el que completes todas las series."
          : `Primera vez: elige un peso que te deje RIR ${targetRir}.`,
    };
  }

  const L = sessions[0];
  const base = baseWeight(L);
  const lastRir = lastRirOf(L);
  const rirBelowTarget = lastRir !== null && targetRir !== null && lastRir < targetRir;

  // 1b. A single session is not enough to progress from: repeat it.
  if (all.length === 1) {
    return {
      status: "HOLD",
      sets: repeatLast(L, n),
      reason: `Primera sesión registrada: repite ${fmtWeight(base)}; la progresión empieza con 2 sesiones.`,
    };
  }

  // 2. No range.
  if (repMin === null || repMax === null) {
    return { status: "HOLD", sets: repeatLast(L, n), reason: "Sin rango de reps definido: repite la última sesión." };
  }

  // 3. Protected and the last set was harder than the target.
  if (speed === "PROTECTED" && rirBelowTarget) {
    return {
      status: "HOLD",
      sets: repeatLast(L, n),
      reason: `Protegido: RIR ${lastRir} por debajo de ${targetRir}; repite ${fmtWeight(base)}.`,
    };
  }

  const level = (s: HistorySession) => fatigueLevel(s.fatigue, params.plannedFatigue);
  const comparable = sessions.filter((s) => level(s) === "COMPARABLE");
  const floorOf = (s: HistorySession) => s.repMin ?? repMin;
  const missedRange = (s: HistorySession) => belowFloor(s, floorOf(s));
  // Stopped with more in reserve than asked: too few reps say nothing about the weight.
  const stoppedEarly = (s: HistorySession) => {
    const rir = lastRirOf(s);
    const target = s.targetRir ?? targetRir;
    return rir !== null && target !== null && rir > target;
  };
  const failed = (s: HistorySession) => missedRange(s) && !stoppedEarly(s);

  const [C1, C2] = comparable;
  const failedTwice = Boolean(C1 && C2 && failed(C1) && failed(C2) && sameBase(C1, C2));
  // That weight was already lowered after failing: do not go back to it, nor lower it again.
  const alreadyLowered =
    failedTwice && sessions.slice(0, sessions.indexOf(C1)).some((s) => baseWeight(s) < baseWeight(C1) - EPS);

  // Number of sets (55b): each routine day is judged by its own sessions, so a
  // good one on another day does not hide that this one keeps falling. Return
  // sessions prove nothing about it.
  const ownDay = sessions.filter((s) => s.setAdjust != null);
  const ownSteady = ownDay.filter((s) => level(s) === "COMPARABLE" && !s.returning);
  const withWeight = (s: HistorySession) => (baseWeight(s) === 0 ? "" : ` con ${fmtWeight(baseWeight(s))}`);
  const allInRange = (s: HistorySession) => s.sets.every((x) => x.reps >= floorOf(s));
  const dropsAtEnd = (s: HistorySession) => failed(s) && !s.returning && s.sets[0].reps >= floorOf(s);
  // The weight is the one this day last used: sets and weight never change together.
  const ownWeight = ownDay.length > 0 && sameBase(ownDay[0], L);

  // The last two of this day, with the sets it has now, fall at the end. Not used
  // again once the weight was lowered after them, on any day.
  const [D1, D2] = ownSteady;
  const dropsTwice = Boolean(
    setPlan &&
      D2 &&
      level(ownDay[0]) !== "TIRED" &&
      ownWeight &&
      !sessions.slice(0, sessions.indexOf(D1)).some((s) => baseWeight(s) < baseWeight(D1) - EPS) &&
      [D1, D2].every((s) => s.setAdjust === setPlan.active && dropsAtEnd(s) && sameBase(s, L)),
  );
  // A set was already removed after those two sessions: they are not used again.
  const alreadyCut =
    failedTwice &&
    ownDay.some(
      (s, i) => sessions.indexOf(s) < sessions.indexOf(C1) && s.setAdjust! < (ownDay[i + 1]?.setAdjust ?? 0),
    );

  const lowerWeight = (from: HistorySession): Suggestion => {
    if (loadStep === null) {
      return {
        status: "HOLD",
        sets: repeatLast(L, n),
        reason: "Dos sesiones por debajo del rango: quita reps o usa una variante más fácil.",
      };
    }
    const failedBase = baseWeight(from);
    const weight = deloadWeight(failedBase, loadStep);
    return {
      status: "DELOAD_LOAD",
      sets: uniform(weight, repMin, n),
      reason: `Dos sesiones por debajo del rango con ${fmtWeight(failedBase)}: baja a ${fmtWeight(weight)} y vuelve a ${repMin} reps.`,
    };
  };
  // One set less at the same weight or, when it may not be removed, less weight.
  const dropSet = (): Suggestion | null => {
    if (!setPlan || !dropsTwice) return null;
    if (setPlan.active === -1 || !changeSets(-1)) return lowerWeight(D1);
    return {
      status: "HOLD",
      sets: repeatLast(D1, n),
      reason: `Las últimas series caen mucho: haz ${setPlan.count} series${withWeight(D1)}.`,
    };
  };
  // The removed set comes back after two good sessions in a row since then. They
  // may not be the last two: raising the weight goes first.
  const restoreSet = (): Suggestion | null => {
    if (setPlan?.active !== -1 || !ownWeight || ownDay[0].returning || !allInRange(ownDay[0])) return null;
    const before = ownSteady.findIndex((s) => s.setAdjust !== -1);
    const good = (before === -1 ? ownSteady : ownSteady.slice(0, before)).map(
      (s) => allInRange(s) && s.sets[s.sets.length - 1].reps > floorOf(s),
    );
    if (!good.some((g, i) => g && good[i + 1]) || !changeSets(1)) return null;
    return {
      status: "HOLD",
      sets: repeatLast(ownDay[0], n),
      reason: `Dos sesiones en rango: vuelve a ${setPlan.count} series${withWeight(L)}.`,
    };
  };

  // 4. More tired than planned and did less: repeat, without lowering anything.
  if (level(L) === "TIRED" && !L.returning) {
    const ref = alreadyLowered ? undefined : comparable.find((s) => !s.returning);
    const didLess =
      ref !== undefined &&
      (baseWeight(L) < baseWeight(ref) - EPS ||
        (sameBase(L, ref) && L.sets.length === ref.sets.length && totalReps(L) < totalReps(ref)));
    const reachedTop = allAtTop(L, repMax) && (!ref || baseWeight(L) >= baseWeight(ref) - EPS);
    if (!reachedTop && (missedRange(L) || didLess)) {
      // The weight lowered for being tired is not the one to repeat.
      const source = ref && baseWeight(ref) >= baseWeight(L) - EPS ? ref : L;
      return {
        status: "HOLD",
        sets: repeatLast(source, n),
        reason: `Lo hiciste más tarde, con más fatiga: repite ${fmtWeight(baseWeight(source))}.`,
      };
    }
  }

  // 5. The two newest comparable sessions failed at the same weight. When only
  // the last sets fell, on different days, wait for each day's own two.
  if (level(L) !== "TIRED" && failedTwice && !alreadyLowered && !alreadyCut) {
    const waits = setPlan?.canDrop && !dropsTwice && dropsAtEnd(C1) && dropsAtEnd(C2);
    if (!waits) return dropSet() ?? lowerWeight(C1);
  }

  // 6. At the top of the range. Slow exercises, and reaching it fresher than
  // planned, need the session before to be there too.
  if (allAtTop(L, repMax) && !rirBelowTarget) {
    const fresh = level(L) === "FRESH";
    const needsTwo = speed === "SLOW" || speed === "PROTECTED" || fresh;
    const before = sessions.slice(1).find((s) => level(s) !== "TIRED" || allAtTop(s, repMax));
    const unconfirmed = needsTwo && !(before && allAtTop(before, repMax) && sameBase(L, before));
    const setChange = unconfirmed || loadStep === null ? (dropSet() ?? restoreSet()) : null;
    if (setChange) return setChange;
    if (unconfirmed) {
      return {
        status: "HOLD",
        sets: repeatLast(L, n),
        reason: fresh
          ? `Lo hiciste antes, con menos fatiga: repite ${fmtWeight(base)} una sesión más antes de subir.`
          : `Una sesión más en el tope del rango (${repMax} reps con ${fmtWeight(base)}) antes de subir.`,
      };
    }
    if (loadStep === null) {
      return {
        status: "HOLD",
        sets: repeatLast(L, n),
        reason: `En el tope del rango (${repMax} reps): añade lastre.`,
      };
    }
    const steps = speed === "FAST" ? 2 : 1;
    const weight = round2(Math.round((base + steps * loadStep) / loadStep) * loadStep);
    return {
      status: "UP_WEIGHT",
      sets: uniform(weight, repMin, n),
      reason: `Tope del rango con ${fmtWeight(base)}: sube a ${fmtWeight(weight)} y vuelve a ${repMin} reps.`,
    };
  }

  const setChange = dropSet() ?? restoreSet();
  if (setChange) return setChange;

  // 7. No e1RM gain since the 5th comparable session. A fresher session proves
  // nothing. Paused while a return session (33, lighter on purpose) is among
  // them (F-21).
  const reference = comparable[STALL_SESSIONS - 1] as HistorySession | undefined;
  if (reference && base > 0) {
    const newer = sessions.slice(0, sessions.indexOf(reference));
    const best = Math.max(...newer.filter((s) => level(s) !== "FRESH").map(sessionE1rm));
    const paused = all.slice(0, all.indexOf(reference) + 1).some((s) => s.returning);
    if (!paused && best <= sessionE1rm(reference) + EPS) {
      const target = L.targetRir ?? targetRir;
      const roomForMore = lastRir !== null && target !== null && lastRir >= target;
      const hadExtra = comparable.slice(0, STALL_SESSIONS).some((s) => s.setAdjust === 1);
      if (
        setPlan?.active === 0 &&
        level(L) === "COMPARABLE" &&
        allInRange(L) &&
        (ownDay.length === 0 || (ownWeight && allInRange(ownDay[0]))) &&
        roomForMore &&
        !hadExtra &&
        changeSets(1)
      ) {
        return {
          status: "STALLED",
          sets: repeatLast(L, n),
          reason: `Estancado: añade una serie y haz ${setPlan.count} series${withWeight(L)}.`,
        };
      }
      return {
        status: "STALLED",
        sets: repeatLast(L, n),
        reason: `Estancado: el e1RM no supera ${round2(sessionE1rm(reference))} kg en ${STALL_SESSIONS} sesiones.`,
      };
    }
  }

  // At the top but harder than the target: no rep left to add, so hold.
  if (allAtTop(L, repMax)) {
    return {
      status: "HOLD",
      sets: repeatLast(L, n),
      reason: `En el tope del rango pero con RIR ${lastRir} (objetivo ${targetRir}): consolida ${fmtWeight(base)}.`,
    };
  }

  // 8. Below the floor once, or stopped before the target effort.
  if (missedRange(L)) {
    return {
      status: "HOLD",
      sets: repeatLast(L, n),
      reason: stoppedEarly(L)
        ? `Paraste con RIR ${lastRir} (objetivo ${L.targetRir ?? targetRir}): repite ${fmtWeight(base)} y completa el rango.`
        : `Por debajo de ${floorOf(L)} reps: repite ${fmtWeight(base)} y completa el rango.`,
    };
  }

  // 9. Inside the range: one more rep per set.
  return {
    status: "ADD_REP",
    sets: shape(
      L.sets.map((x) => ({ weightKg: base, reps: Math.min(x.reps + 1, repMax) })),
      n,
    ),
    reason: `Suma una rep por serie con ${fmtWeight(base)} (hasta ${repMax}).`,
  };
}

// Row-to-input mapping for the Workout DTO (32b). Session params fall back per
// field to the exercise defaults; only completed sets with reps > 0 count.
type HistoryRowSet = { weightKg: number | null; reps: number | null; completed: boolean; rir: number | null };
export type ProgressionHistoryRow = Omit<HistorySession, "sets"> & {
  routineDayId?: number | null;
  // Sessions with an extra set (55b): how many the routine asked for.
  setsBeforeExtra?: number;
  sets: HistoryRowSet[];
};
type ParamsSource = { repMin: number | null; repMax: number | null; targetRir: number | null };

export function progressionInputs(input: {
  session: ParamsSource;
  exercise: ParamsSource & { progressionSpeed: ProgressionSpeed };
  loadStep: number | null;
  plannedSets: number;
  plannedFatigue?: number | null;
  // The day the suggestion is for, and its sets decision (55b).
  routineDayId?: number | null;
  setPlan?: SetPlan;
  history: ProgressionHistoryRow[];
}): { params: ProgressionParams; history: HistorySession[] } {
  const { session, exercise } = input;
  return {
    params: {
      repMin: session.repMin ?? exercise.repMin,
      repMax: session.repMax ?? exercise.repMax,
      targetRir: session.targetRir ?? exercise.targetRir,
      loadStep: input.loadStep,
      speed: exercise.progressionSpeed,
      plannedSets: input.plannedSets,
      plannedFatigue: input.plannedFatigue,
      setPlan: input.setPlan,
    },
    history: input.history.map((h) => {
      const ownDay = input.routineDayId != null && h.routineDayId === input.routineDayId;
      // The extra set only counts for the day that has it now.
      const usable = ownDay && input.setPlan?.active === 1 ? h.sets : h.sets.slice(0, h.setsBeforeExtra);
      return {
        ...(h.returning && { returning: true }),
        fatigue: h.fatigue,
        dayPlan: h.dayPlan,
        repMin: h.repMin,
        targetRir: h.targetRir,
        setAdjust: ownDay ? h.setAdjust : undefined,
        sets: usable
          .filter((s) => s.completed && s.reps !== null && s.reps > 0)
          .map((s) => ({ weightKg: s.weightKg ?? 0, reps: s.reps ?? 0, rir: s.rir })),
      };
    }),
  };
}
