import { describe, expect, it } from "vitest";
import {
  progressionInputs,
  suggestProgression,
  wantedSetChange,
  type HistorySession,
  type ProgressionParams,
  type SetAdjust,
} from "./progression";

const P = (over: Partial<ProgressionParams> = {}): ProgressionParams => ({
  repMin: 8,
  repMax: 12,
  targetRir: 2,
  loadStep: 2.5,
  speed: "NORMAL",
  plannedSets: 3,
  ...over,
});

// sess(60, [10, 9, 8]) -> three sets at 60 kg; rir applies to every set.
const sess = (weightKg: number, reps: number[], rir: number | null = null): HistorySession => ({
  sets: reps.map((r) => ({ weightKg, reps: r, rir })),
});

// The engine needs two sessions before it progresses: `one(L)` puts an older,
// neutral session behind L (another weight, at the floor) so the rules under
// test only read L.
const one = (L: HistorySession): HistorySession[] => [L, sess(1, [8])];

const weights = (s: { sets: { weightKg: number | null }[] }) => s.sets.map((x) => x.weightKg);
const reps = (s: { sets: { reps: number }[] }) => s.sets.map((x) => x.reps);

describe("suggestProgression - core rules", () => {
  it("no history: HOLD with no weight and repMin reps", () => {
    const s = suggestProgression(P(), []);
    expect(s.status).toBe("HOLD");
    expect(s.sets).toEqual([
      { weightKg: null, reps: 8 },
      { weightKg: null, reps: 8 },
      { weightKg: null, reps: 8 },
    ]);
    expect(s.reason).toBe("Primera vez: elige un peso que te deje RIR 2.");
  });

  it("one session only: HOLD repeating it, whatever it shows", () => {
    for (const L of [sess(60, [12, 12, 12]), sess(60, [10, 9, 8]), sess(60, [7, 6, 6])]) {
      const s = suggestProgression(P({ speed: "FAST" }), [L]);
      expect(s.status).toBe("HOLD");
      expect(s.sets).toEqual(L.sets.map((x) => ({ weightKg: 60, reps: x.reps })));
      expect(s.reason).toBe("Primera sesión registrada: repite 60 kg; la progresión empieza con 2 sesiones.");
    }
    const bw = suggestProgression(P({ loadStep: null }), [sess(0, [12, 12, 12])]);
    expect(bw.status).toBe("HOLD");
    expect(bw.reason).toBe("Primera sesión registrada: repite PC; la progresión empieza con 2 sesiones.");
  });

  it("ignores sessions without working sets", () => {
    const s = suggestProgression(P(), [{ sets: [{ weightKg: 60, reps: 0, rir: null }] }]);
    expect(s.reason).toMatch(/^Primera vez/);
  });

  it("no range: HOLD repeating the last session", () => {
    const s = suggestProgression(P({ repMin: null }), one(sess(60, [10, 9, 8])));
    expect(s.status).toBe("HOLD");
    expect(weights(s)).toEqual([60, 60, 60]);
    expect(reps(s)).toEqual([10, 9, 8]);
    expect(s.reason).toBe("Sin rango de reps definido: repite la última sesión.");
  });

  it("ADD_REP: one more rep per set, capped at repMax", () => {
    const s = suggestProgression(P(), one(sess(60, [10, 9, 8])));
    expect(s.status).toBe("ADD_REP");
    expect(reps(s)).toEqual([11, 10, 9]);
    expect(weights(s)).toEqual([60, 60, 60]);

    const capped = suggestProgression(P(), one(sess(60, [12, 11, 10])));
    expect(reps(capped)).toEqual([12, 12, 11]);
  });

  it("UP_WEIGHT at the top with RIR unknown", () => {
    const s = suggestProgression(P(), one(sess(60, [12, 12, 12])));
    expect(s.status).toBe("UP_WEIGHT");
    expect(weights(s)).toEqual([62.5, 62.5, 62.5]);
    expect(reps(s)).toEqual([8, 8, 8]);
  });

  it("UP_WEIGHT at the top with RIR at or above target", () => {
    expect(suggestProgression(P(), one(sess(60, [12, 12, 12], 2))).status).toBe("UP_WEIGHT");
    expect(suggestProgression(P(), one(sess(60, [12, 12, 12], 3))).status).toBe("UP_WEIGHT");
  });

  it("targetRir null makes RIR unknown, never a failure", () => {
    expect(suggestProgression(P({ targetRir: null }), one(sess(60, [12, 12, 12], 0))).status).toBe("UP_WEIGHT");
  });

  it("no UP when the last RIR is below target", () => {
    const s = suggestProgression(P(), one(sess(60, [12, 12, 12], 1)));
    expect(s.status).toBe("HOLD");
    expect(weights(s)).toEqual([60, 60, 60]);
  });

  it("HOLD the first time a set falls below repMin", () => {
    const s = suggestProgression(P(), [sess(60, [9, 7, 7]), sess(57.5, [12, 12, 12])]);
    expect(s.status).toBe("HOLD");
    expect(reps(s)).toEqual([9, 7, 7]);
    expect(s.reason).toContain("8 reps");
  });

  it("DELOAD after two sessions below at the same weight", () => {
    const s = suggestProgression(P(), [sess(60, [9, 7, 7]), sess(60, [8, 7, 7])]);
    expect(s.status).toBe("DELOAD_LOAD");
    expect(weights(s)).toEqual([52.5, 52.5, 52.5]);
    expect(reps(s)).toEqual([8, 8, 8]);

    const small = suggestProgression(P({ loadStep: 5 }), [sess(20, [7, 6]), sess(20, [7, 7])]);
    expect(weights(small)).toEqual([15, 15, 15]);
  });

  it("deload is at least one step below and never below 0", () => {
    const s = suggestProgression(P({ loadStep: 5 }), [sess(5, [6]), sess(5, [6])]);
    expect(weights(s)).toEqual([0, 0, 0]);
  });

  it("no DELOAD when the weight changed between sessions", () => {
    const s = suggestProgression(P(), [sess(62.5, [7, 7, 6]), sess(60, [7, 7, 7])]);
    expect(s.status).toBe("HOLD");
  });

  it("mixed weights use the highest as base", () => {
    const L: HistorySession = {
      sets: [
        { weightKg: 60, reps: 12, rir: null },
        { weightKg: 57.5, reps: 12, rir: null },
      ],
    };
    const s = suggestProgression(P({ plannedSets: 2 }), one(L));
    expect(weights(s)).toEqual([62.5, 62.5]);

    const add = suggestProgression(
      P({ plannedSets: 2 }),
      one({ sets: [{ weightKg: 57.5, reps: 9, rir: null }, { weightKg: 60, reps: 8, rir: null }] }),
    );
    expect(add.status).toBe("ADD_REP");
    expect(weights(add)).toEqual([60, 60]);
  });

  it("plannedSets longer than L copies the last set; shorter truncates", () => {
    const longer = suggestProgression(P({ plannedSets: 5 }), one(sess(60, [10, 9])));
    expect(reps(longer)).toEqual([11, 10, 10, 10, 10]);
    const shorter = suggestProgression(P({ plannedSets: 2 }), one(sess(60, [10, 9, 8, 8])));
    expect(reps(shorter)).toEqual([11, 10]);
  });

  it("bodyweight at the top: HOLD asking for added load", () => {
    const s = suggestProgression(P({ loadStep: null }), one(sess(0, [12, 12, 12])));
    expect(s.status).toBe("HOLD");
    expect(weights(s)).toEqual([0, 0, 0]);
    expect(s.reason).toBe("En el tope del rango (12 reps): añade lastre.");
  });

  it("bodyweight below twice: HOLD instead of deload", () => {
    const s = suggestProgression(P({ loadStep: null }), [sess(0, [7, 6]), sess(0, [7, 7])]);
    expect(s.status).toBe("HOLD");
    expect(s.reason).toContain("variante más fácil");
  });

  it("only the 5 newest sessions count", () => {
    // Six sessions; the sixth would be the stall reference if it were used.
    const h = [
      sess(60, [10, 9, 9]),
      sess(60, [10, 9, 8]),
      sess(60, [10, 9, 8]),
      sess(60, [10, 9, 8]),
      sess(50, [8, 8, 8]),
      sess(80, [12, 12, 12]),
    ];
    expect(suggestProgression(P(), h).status).toBe("ADD_REP");
  });
});

describe("suggestProgression - modifiers and STALLED", () => {
  it("FAST adds two steps", () => {
    const s = suggestProgression(P({ speed: "FAST" }), one(sess(60, [12, 12, 12])));
    expect(weights(s)).toEqual([65, 65, 65]);
  });

  for (const speed of ["SLOW", "PROTECTED"] as const) {
    it(`${speed} needs two sessions at the top at the same weight`, () => {
      const one = suggestProgression(P({ speed }), [sess(60, [12, 12, 12]), sess(60, [11, 10, 10])]);
      expect(one.status).toBe("HOLD");
      expect(one.reason).toBe("Una sesión más en el tope del rango (12 reps con 60 kg) antes de subir.");

      const diffWeight = suggestProgression(P({ speed }), [sess(60, [12, 12, 12]), sess(57.5, [12, 12, 12])]);
      expect(diffWeight.status).toBe("HOLD");

      const two = suggestProgression(P({ speed }), [sess(60, [12, 12, 12]), sess(60, [12, 12, 12])]);
      expect(two.status).toBe("UP_WEIGHT");
      expect(weights(two)).toEqual([62.5, 62.5, 62.5]);
    });
  }

  it("PROTECTED with last RIR below target holds even at the top", () => {
    const h = [sess(60, [12, 12, 12], 1), sess(60, [12, 12, 12], 1)];
    const s = suggestProgression(P({ speed: "PROTECTED" }), h);
    expect(s.status).toBe("HOLD");
    expect(s.reason).toContain("RIR 1");
    expect(s.reason).toContain("2");
  });

  const flat = [
    sess(60, [10, 9, 8]),
    sess(60, [10, 9, 8]),
    sess(60, [10, 9, 8]),
    sess(60, [10, 9, 8]),
    sess(60, [10, 9, 8]),
  ];

  it("STALLED with 5 sessions and no e1RM gain", () => {
    const s = suggestProgression(P(), flat);
    expect(s.status).toBe("STALLED");
    expect(reps(s)).toEqual([10, 9, 8]);
    expect(weights(s)).toEqual([60, 60, 60]);
    expect(s.reason).toBe("Estancado: el e1RM no supera 80 kg en 5 sesiones.");
  });

  it("not STALLED with only 4 sessions", () => {
    expect(suggestProgression(P(), flat.slice(0, 4)).status).toBe("ADD_REP");
  });

  it("not STALLED when the 4 newest improve", () => {
    const h = [sess(60, [11, 9, 8]), ...flat.slice(1)];
    expect(suggestProgression(P(), h).status).toBe("ADD_REP");
  });

  // F-21: return sessions (33) are deliberately lighter, so the stall check
  // waits until none of the last 5 sessions is a return session.
  const ret = (s: HistorySession): HistorySession => ({ ...s, returning: true });

  it("not STALLED while a return session is among the last 5", () => {
    const h = [
      sess(100, [10, 10, 10]),
      ret(sess(100, [10, 10, 10])),
      ret(sess(90, [10, 10, 10])),
      ret(sess(85, [10, 10, 10])),
      sess(100, [10, 10, 10]),
    ];
    expect(suggestProgression(P(), h).status).toBe("ADD_REP");
    expect(suggestProgression(P(), [...flat.slice(0, 4), ret(flat[4])]).status).toBe("ADD_REP");
  });

  it("STALLED again once the last 5 sessions are normal", () => {
    expect(suggestProgression(P(), [...flat, ret(sess(60, [10, 9, 8]))]).status).toBe("STALLED");
  });

  it("not STALLED for bodyweight", () => {
    const bw = Array.from({ length: 5 }, () => sess(0, [10, 9, 8]));
    expect(suggestProgression(P({ loadStep: null }), bw).status).toBe("ADD_REP");
  });

  it("rounds the new weight to the step", () => {
    const s = suggestProgression(P({ loadStep: 5 }), one(sess(47.5, [12, 12, 12])));
    expect(weights(s)).toEqual([55, 55, 55]);
    expect(s.reason).toBe("Tope del rango con 47.5 kg: sube a 55 kg y vuelve a 8 reps.");
  });

  it("no floating-point residue", () => {
    const s = suggestProgression(P({ loadStep: 0.1 }), one(sess(0.3, [12])));
    expect(weights(s)).toEqual([0.4, 0.4, 0.4]);
  });

  it("is deterministic", () => {
    const h = [sess(60, [12, 12, 12], 2), sess(60, [11, 11, 10], 2)];
    expect(suggestProgression(P(), h)).toEqual(suggestProgression(P(), h));
  });

  it("reasons carry the numbers", () => {
    expect(suggestProgression(P(), one(sess(60, [10, 9, 8]))).reason).toBe(
      "Suma una rep por serie con 60 kg (hasta 12).",
    );
    expect(suggestProgression(P(), [sess(60, [9, 7, 7]), sess(60, [8, 7, 7])]).reason).toBe(
      "Dos sesiones por debajo del rango con 60 kg: baja a 52.5 kg y vuelve a 8 reps.",
    );
  });
});

// Range 8-10 (a routine "8"), target RIR 2.
describe("suggestProgression - what counts as a failed session (55a)", () => {
  const R = (over: Partial<ProgressionParams> = {}) => P({ repMax: 10, ...over });
  const twice = (s: HistorySession) => [s, s];

  it("tolerates a last set 1 or 2 reps short, even two sessions in a row", () => {
    for (const last of [7, 6]) {
      for (const history of [one(sess(60, [10, 9, last])), twice(sess(60, [10, 9, last]))]) {
        const s = suggestProgression(R(), history);
        expect(s.status).toBe("ADD_REP");
        expect(weights(s)).toEqual([60, 60, 60]);
        expect(reps(s)).toEqual([10, 10, last + 1]);
      }
    }
  });

  it("does not tolerate 3 reps short, another set short, or only one set in range", () => {
    for (const r of [[10, 9, 5], [10, 7, 7], [7, 9, 9], [10, 7]]) {
      expect(suggestProgression(R(), one(sess(60, r))).status, String(r)).toBe("HOLD");
      expect(suggestProgression(R(), twice(sess(60, r))).status, String(r)).toBe("DELOAD_LOAD");
    }
  });

  it("two sessions short from the first set lower the weight", () => {
    const s = suggestProgression(R(), [sess(60, [7, 6, 6]), sess(60, [7, 7, 6])]);
    expect(s.status).toBe("DELOAD_LOAD");
    expect(weights(s)).toEqual([52.5, 52.5, 52.5]);
  });

  it("a RIR above the target means stopping early: repeat, never lower", () => {
    const s = suggestProgression(R(), twice(sess(60, [7, 6, 6], 3)));
    expect(s.status).toBe("HOLD");
    expect(weights(s)).toEqual([60, 60, 60]);
    expect(s.reason).toBe("Paraste con RIR 3 (objetivo 2): repite 60 kg y completa el rango.");
  });

  it("a RIR at or below the target, or not recorded, counts", () => {
    for (const rir of [2, 0, null]) {
      expect(suggestProgression(R(), twice(sess(60, [7, 6, 6], rir))).status).toBe("DELOAD_LOAD");
    }
  });

  it("judges the RIR with that day's target", () => {
    const s = { ...sess(60, [7, 6, 6], 2), targetRir: 1 };
    expect(suggestProgression(R(), twice(s)).reason).toBe(
      "Paraste con RIR 2 (objetivo 1): repite 60 kg y completa el rango.",
    );
  });

  it("judges the floor with that day's range and the top with the next one", () => {
    const next = P({ repMin: 10, repMax: 12 });
    const eights = { ...sess(60, [8, 8, 8]), repMin: 8 };
    expect(suggestProgression(next, twice(eights)).status).toBe("ADD_REP");
    expect(suggestProgression(next, twice(sess(60, [8, 8, 8]))).status).toBe("DELOAD_LOAD");
    // 10 was that day's top, not the next one's.
    expect(suggestProgression(next, one({ ...sess(60, [10, 10, 10]), repMin: 8 })).status).toBe("ADD_REP");
    expect(suggestProgression(next, one({ ...sess(60, [12, 12, 12]), repMin: 8 })).status).toBe("UP_WEIGHT");
  });

  it("names that day's floor in the reason", () => {
    const s = suggestProgression(P({ repMin: 10 }), one({ ...sess(60, [8, 7, 7]), repMin: 8 }));
    expect(s.reason).toBe("Por debajo de 8 reps: repite 60 kg y completa el rango.");
  });
});

// Planned after 9 sets: 15 or more is tired, 3 or fewer is fresh.
describe("suggestProgression - real order and fatigue (55a)", () => {
  const R = (over: Partial<ProgressionParams> = {}) => P({ repMax: 10, plannedFatigue: 9, ...over });
  const planned = (s: HistorySession): HistorySession => ({ ...s, fatigue: 9 });
  const tired = (s: HistorySession): HistorySession => ({ ...s, fatigue: 15 });
  const fresh = (s: HistorySession): HistorySession => ({ ...s, fatigue: 3 });

  it("the same work gives another suggestion with another fatigue", () => {
    const before = planned(sess(60, [10, 9, 8]));
    const less = sess(60, [9, 8, 8]);
    expect(suggestProgression(R(), [planned(less), before]).status).toBe("ADD_REP");
    expect(suggestProgression(R(), [tired(less), before]).status).toBe("HOLD");

    const top = sess(60, [10, 10, 10]);
    expect(suggestProgression(R(), [planned(top), before]).status).toBe("UP_WEIGHT");
    expect(suggestProgression(R(), [fresh(top), before]).status).toBe("HOLD");
  });

  it("5 sets of difference change nothing", () => {
    const before = planned(sess(60, [10, 9, 8]));
    expect(suggestProgression(R(), [{ ...sess(60, [9, 8, 8]), fatigue: 14 }, before]).status).toBe("ADD_REP");
    expect(suggestProgression(R(), [{ ...sess(60, [10, 10, 10]), fatigue: 4 }, before]).status).toBe("UP_WEIGHT");
  });

  it("without a planned position the fatigue is not compared", () => {
    const h = [tired(sess(60, [7, 6, 6])), tired(sess(60, [7, 6, 6]))];
    expect(suggestProgression(R({ plannedFatigue: null }), h).status).toBe("DELOAD_LOAD");
  });

  it("tired and short of the range: repeats the last normal session", () => {
    const s = suggestProgression(R(), [tired(sess(60, [7, 6, 5])), planned(sess(60, [9, 9, 8]))]);
    expect(s.status).toBe("HOLD");
    expect(weights(s)).toEqual([60, 60, 60]);
    expect(reps(s)).toEqual([9, 9, 8]);
    expect(s.reason).toBe("Lo hiciste más tarde, con más fatiga: repite 60 kg.");
  });

  it("the weight lowered for being tired goes back to the normal one", () => {
    // Even at the top with the lower weight.
    for (const r of [[9, 9, 8], [10, 10, 10]]) {
      const s = suggestProgression(R(), [tired(sess(55, r)), planned(sess(60, [9, 9, 8]))]);
      expect(s.status).toBe("HOLD");
      expect(weights(s)).toEqual([60, 60, 60]);
    }
  });

  it("tired after going up: the new weight is kept", () => {
    const s = suggestProgression(R(), [tired(sess(62.5, [7, 6, 5])), planned(sess(60, [10, 10, 10]))]);
    expect(s.status).toBe("HOLD");
    expect(weights(s)).toEqual([62.5, 62.5, 62.5]);
    expect(s.reason).toBe("Lo hiciste más tarde, con más fatiga: repite 62.5 kg.");
  });

  it("tired without a normal session to compare: repeats itself", () => {
    const s = suggestProgression(R(), [tired(sess(60, [7, 6, 5])), tired(sess(60, [7, 6, 5]))]);
    expect(s.status).toBe("HOLD");
    expect(weights(s)).toEqual([60, 60, 60]);
  });

  it("tired but at the top goes up as usual", () => {
    const s = suggestProgression(R(), [tired(sess(60, [10, 10, 10])), planned(sess(60, [10, 9, 9]))]);
    expect(s.status).toBe("UP_WEIGHT");
    expect(weights(s)).toEqual([62.5, 62.5, 62.5]);
  });

  it("tired without doing less progresses as usual", () => {
    const h = [tired(sess(60, [10, 9, 8])), planned(sess(60, [9, 9, 8]))];
    expect(suggestProgression(R(), h).status).toBe("ADD_REP");
  });

  it("tired never lowers the weight, however many times", () => {
    const bad = tired(sess(60, [7, 6, 5]));
    expect(suggestProgression(R(), [bad, bad, bad, planned(sess(60, [9, 9, 8]))]).status).toBe("HOLD");
  });

  it("skips the tired session between two failed ones", () => {
    const bad = planned(sess(60, [7, 6, 6]));
    const h = [bad, tired(sess(60, [6, 6, 5])), bad];
    expect(suggestProgression(R(), h).status).toBe("DELOAD_LOAD");
    // One failed session and a tired one are not two.
    expect(suggestProgression(R(), [bad, tired(sess(60, [6, 6, 5])), planned(sess(60, [9, 9, 9]))]).status).toBe(
      "HOLD",
    );
  });

  it("skips the fresh day of an exercise that alternates two positions", () => {
    const bad = planned(sess(60, [7, 6, 6]));
    const good = fresh(sess(65, [9, 9, 9]));
    const s = suggestProgression(R(), [good, bad, good, bad]);
    expect(s.status).toBe("DELOAD_LOAD");
    expect(weights(s)).toEqual([52.5, 52.5, 52.5]);
  });

  it("fresh at the top: one more session, then up", () => {
    const top = sess(60, [10, 10, 10]);
    const first = suggestProgression(R(), [fresh(top), planned(sess(60, [10, 9, 9]))]);
    expect(first.status).toBe("HOLD");
    expect(first.reason).toBe("Lo hiciste antes, con menos fatiga: repite 60 kg una sesión más antes de subir.");
    expect(suggestProgression(R(), [fresh(top), fresh(top)]).status).toBe("UP_WEIGHT");
    expect(suggestProgression(R(), [planned(top), fresh(top)]).status).toBe("UP_WEIGHT");
  });

  for (const speed of ["SLOW", "PROTECTED"] as const) {
    it(`${speed} still needs two sessions at the top, not three`, () => {
      const top = sess(60, [10, 10, 10]);
      const below = planned(sess(60, [10, 9, 9]));
      expect(suggestProgression(R({ speed }), [fresh(top), below]).status).toBe("HOLD");
      expect(suggestProgression(R({ speed }), [planned(top), below]).status).toBe("HOLD");
      expect(suggestProgression(R({ speed }), [fresh(top), planned(top), below]).status).toBe("UP_WEIGHT");
      // A tired session short of the top does not break the pair.
      const h = [planned(top), tired(sess(60, [8, 8, 8])), planned(top), below];
      expect(suggestProgression(R({ speed }), h).status).toBe("UP_WEIGHT");
    });
  }

  const flat = planned(sess(60, [9, 9, 8]));

  it("STALLED counts 5 comparable sessions and skips the tired ones", () => {
    const worse = tired(sess(60, [8, 8, 8]));
    expect(suggestProgression(R(), [flat, worse, flat, worse, flat, flat]).status).toBe("ADD_REP");
    expect(suggestProgression(R(), [flat, worse, flat, worse, flat, flat, flat]).status).toBe("STALLED");
  });

  it("a gain when tired clears the stall, a gain when fresh does not", () => {
    const better = sess(60, [10, 9, 9]);
    expect(suggestProgression(R(), [flat, tired(better), flat, flat, flat, flat]).status).toBe("ADD_REP");
    expect(suggestProgression(R(), [flat, fresh(better), flat, flat, flat, flat]).status).toBe("STALLED");
  });

  it("a return session in between still pauses the stall (F-21)", () => {
    const back = { ...tired(sess(50, [9, 9, 8])), returning: true };
    expect(suggestProgression(R(), [flat, flat, back, flat, flat, flat]).status).toBe("ADD_REP");
  });

  it("a return session is lighter on purpose: it is not a tired one", () => {
    const back = { ...tired(sess(55, [9, 9, 8])), returning: true };
    const s = suggestProgression(R(), [back, flat]);
    expect(s.status).toBe("ADD_REP");
    expect(weights(s)).toEqual([55, 55, 55]);
  });

  it("one session only never progresses, whatever its fatigue", () => {
    for (const mark of [planned, tired, fresh]) {
      const s = suggestProgression(R(), [mark(sess(60, [10, 10, 10]))]);
      expect(s.status).toBe("HOLD");
      expect(s.reason).toMatch(/^Primera sesión registrada/);
    }
  });

  it("PROTECTED with a RIR below the target keeps its own rule when tired", () => {
    const h = [tired(sess(55, [8, 8, 7], 1)), planned(sess(60, [9, 9, 8], 2))];
    expect(suggestProgression(R({ speed: "PROTECTED" }), h).reason).toMatch(/^Protegido: RIR 1/);
  });

  it("reads at most 10 sessions", () => {
    const t = tired(sess(60, [8, 8, 8]));
    const h = [flat, flat, flat, flat, t, t, t, t, t, t];
    expect(suggestProgression(R(), [...h.slice(0, 9), flat]).status).toBe("STALLED");
    expect(suggestProgression(R(), [...h, flat]).status).toBe("ADD_REP");
  });
});

// Leg extension: Legs A plans it after 4 sets, Legs B after 11.
describe("suggestProgression - one exercise on two routine days (F-02)", () => {
  const nextA = P({ repMax: 10, plannedFatigue: 4 });
  const nextB = P({ repMax: 10, plannedFatigue: 11 });
  const a = (weightKg: number, r: number[]): HistorySession => ({ ...sess(weightKg, r), fatigue: 4, dayPlan: 4 });
  const b = (weightKg: number, r: number[]): HistorySession => ({ ...sess(weightKg, r), fatigue: 11, dayPlan: 11 });

  it("the fresh day goes up although the tired day did less", () => {
    const s = suggestProgression(nextA, [b(45, [9, 9, 9]), a(45, [10, 10, 10]), b(45, [9, 9, 8]), a(45, [10, 9, 9])]);
    expect(s.status).toBe("UP_WEIGHT");
    expect(weights(s)).toEqual([47.5, 47.5, 47.5]);
  });

  it("the fresh day adds a rep to its own last session", () => {
    const s = suggestProgression(nextA, [b(45, [8, 8, 8]), a(45, [9, 9, 8]), b(45, [8, 8, 8]), a(45, [9, 8, 8])]);
    expect(s.status).toBe("ADD_REP");
    expect(reps(s)).toEqual([10, 10, 9]);
  });

  it("the tired day follows its own weight, not the fresh one", () => {
    const s = suggestProgression(nextB, [a(47.5, [10, 10, 10]), b(42.5, [9, 9, 8]), a(47.5, [9, 9, 9])]);
    expect(s.status).toBe("ADD_REP");
    expect(weights(s)).toEqual([42.5, 42.5, 42.5]);
  });

  it("a real change of order still repeats the weight", () => {
    const late = { ...sess(45, [8, 8, 8]), fatigue: 11, dayPlan: 4 };
    const s = suggestProgression(nextA, [late, b(45, [8, 8, 8]), a(45, [9, 9, 8])]);
    expect(s.status).toBe("HOLD");
    expect(s.reason).toBe("Lo hiciste más tarde, con más fatiga: repite 45 kg.");
  });

  it("the first time on a day starts from the other day's sessions", () => {
    const s = suggestProgression(nextB, [a(45, [9, 9, 8]), a(45, [9, 8, 8])]);
    expect(s.status).toBe("ADD_REP");
    expect(weights(s)).toEqual([45, 45, 45]);
  });

  it("one session per day is enough history to progress", () => {
    expect(suggestProgression(nextA, [b(45, [8, 8, 8]), a(45, [9, 9, 8])]).status).toBe("ADD_REP");
  });

  it("a return session on the other day still pauses the stall (F-21)", () => {
    const flat = a(45, [9, 9, 8]);
    const other = b(45, [8, 8, 8]);
    const h = [flat, other, flat, other, flat, other, flat, other, flat];
    expect(suggestProgression(nextA, h).status).toBe("STALLED");
    const back = h.map((s, i) => (i === 1 ? { ...s, returning: true } : s));
    expect(suggestProgression(nextA, back).status).toBe("ADD_REP");
  });
});

describe("suggestProgression - after lowering the weight (F-01)", () => {
  const R = P({ repMax: 10, plannedFatigue: 9 });
  const failed = [
    { ...sess(70, [7, 6, 6]), fatigue: 9 },
    { ...sess(70, [7, 6, 6]), fatigue: 9 },
  ];
  const at = (fatigue: number, r: number[], weightKg = 62.5): HistorySession => ({ ...sess(weightKg, r), fatigue });

  it("a tired session continues from the lowered weight", () => {
    const inRange = suggestProgression(R, [at(15, [9, 9, 8]), ...failed]);
    expect(inRange.status).toBe("ADD_REP");
    expect(weights(inRange)).toEqual([62.5, 62.5, 62.5]);

    const top = suggestProgression(R, [at(15, [10, 10, 10]), ...failed]);
    expect(top.status).toBe("UP_WEIGHT");
    expect(weights(top)).toEqual([65, 65, 65]);

    const short = suggestProgression(R, [at(15, [8, 7, 6]), ...failed]);
    expect(short.status).toBe("HOLD");
    expect(short.reason).toBe("Lo hiciste más tarde, con más fatiga: repite 62.5 kg.");
  });

  it("a fresh session does not lower it again", () => {
    const once = suggestProgression(R, [at(3, [10, 10, 10]), ...failed]);
    expect(once.status).toBe("HOLD");
    expect(weights(once)).toEqual([62.5, 62.5, 62.5]);
    const twice = suggestProgression(R, [at(3, [10, 10, 10]), at(3, [10, 10, 10]), ...failed]);
    expect(twice.status).toBe("UP_WEIGHT");
    expect(weights(twice)).toEqual([65, 65, 65]);
  });

  it("stays done after climbing back to the failed weight", () => {
    const h = [at(3, [9, 9, 8], 70), at(3, [10, 10, 10]), ...failed];
    expect(suggestProgression(R, h).status).toBe("ADD_REP");
  });

  it("is still suggested when the weight was not lowered", () => {
    expect(suggestProgression(R, [at(3, [9, 9, 8], 70), ...failed]).status).toBe("DELOAD_LOAD");
  });
});

// 8-10 at 60 kg with 3 sets in the routine.
describe("suggestProgression - number of sets (55b)", () => {
  // Newest first; `adjust` is the one each session was done with.
  const s = (reps: number[], adjust: SetAdjust = 0, over: Partial<HistorySession> = {}, kg = 60): HistorySession => ({
    ...sess(kg, reps),
    setAdjust: adjust,
    ...over,
  });
  const params = (active: SetAdjust, change: SetAdjust, over: Partial<ProgressionParams> = {}): ProgressionParams =>
    P({
      repMax: 10,
      plannedSets: 3 + active + change,
      setPlan: { active, change, count: 3 + active + change, canDrop: active !== -1 },
      ...over,
    });
  // What the history asks for, and what the next session shows once allowed.
  const next = (history: HistorySession[], active: SetAdjust = 0, over: Partial<ProgressionParams> = {}) => {
    const wanted = wantedSetChange(params(active, 0, over), history);
    return { wanted, ...suggestProgression(params(active, wanted, over), history) };
  };
  const drop = s([10, 8, 4]);

  it("removes a set after two sessions that fall at the end, not after one", () => {
    const out = next([drop, drop]);
    expect(out).toMatchObject({ wanted: -1, status: "HOLD" });
    expect(out.sets).toEqual([
      { weightKg: 60, reps: 10 },
      { weightKg: 60, reps: 8 },
    ]);
    expect(out.reason).toBe("Las últimas series caen mucho: haz 2 series con 60 kg.");
    expect(next([drop, s([9, 9, 8])]).wanted).toBe(0);
  });

  it("tolerates a last set 1 or 2 reps short", () => {
    expect(next([s([10, 9, 7]), s([10, 9, 6])]).wanted).toBe(0);
  });

  it("lowers the weight when the first set also fails, or when no set may be removed", () => {
    for (const history of [
      [s([7, 6, 5]), drop],
      [drop, s([7, 6, 5])],
    ]) {
      expect(next(history)).toMatchObject({ wanted: 0, status: "DELOAD_LOAD" });
    }
    const blocked = suggestProgression(params(0, 0), [drop, drop]);
    expect(blocked.status).toBe("DELOAD_LOAD");
    expect(blocked.sets).toHaveLength(3);
    // Already one less: the active number stays.
    const less = next([s([10, 4], -1), s([10, 4], -1)], -1);
    expect(less).toMatchObject({ wanted: 0, status: "DELOAD_LOAD" });
    expect(less.sets).toHaveLength(2);
  });

  it("says nothing about the weight for bodyweight", () => {
    const pc = s([10, 8, 4], 0, {}, 0);
    expect(next([pc, pc], 0, { loadStep: null }).reason).toBe("Las últimas series caen mucho: haz 2 series.");
  });

  it("gives the set back after two good sessions", () => {
    const out = next([s([9, 9], -1), s([9, 9], -1), drop, drop], -1);
    expect(out).toMatchObject({ wanted: 1, status: "HOLD" });
    expect(weights(out)).toEqual([60, 60, 60]);
    expect(out.reason).toBe("Dos sesiones en rango: vuelve a 3 series con 60 kg.");
  });

  it("not with the last set at repMin, nor with sessions from before removing it", () => {
    expect(next([s([9, 8], -1), s([9, 8], -1)], -1).wanted).toBe(0);
    expect(next([s([9, 9], -1), s([9, 9, 9]), s([9, 9, 9])], -1).wanted).toBe(0);
  });

  it("raises the weight first and gives the set back in the next session", () => {
    const climb = [s([10, 10], -1), s([9, 9], -1), s([8, 8], -1), drop, drop];
    const up = next(climb, -1);
    expect(up).toMatchObject({ wanted: 0, status: "UP_WEIGHT" });
    expect(up.sets).toHaveLength(2);

    const after = next([s([8, 8], -1, {}, 62.5), ...climb], -1);
    expect(after).toMatchObject({ wanted: 1, reason: "Dos sesiones en rango: vuelve a 3 series con 62.5 kg." });
    expect(weights(after)).toEqual([62.5, 62.5, 62.5]);
    expect(next([s([8, 7], -1, {}, 62.5), ...climb], -1).wanted).toBe(0);
  });

  it("gives the set back while the top still needs another session", () => {
    const out = next([s([10, 10], -1), s([9, 9], -1)], -1, { speed: "SLOW" });
    expect(out).toMatchObject({ wanted: 1, status: "HOLD" });
  });

  describe("adding one", () => {
    const flat = (n: number, rir: number | null, adjust: SetAdjust = 0) =>
      Array.from({ length: n }, () => ({ ...sess(60, [9, 9, 9], rir), setAdjust: adjust }));

    it("when stalled with the target RIR or more", () => {
      for (const rir of [2, 3]) {
        const out = next(flat(5, rir));
        expect(out).toMatchObject({ wanted: 1, status: "STALLED" });
        expect(out.sets).toHaveLength(4);
        expect(out.reason).toBe("Estancado: añade una serie y haz 4 series con 60 kg.");
      }
      expect(next(flat(4, 2)).wanted).toBe(0);
    });

    it("not with less RIR, without it, or below the range", () => {
      for (const rir of [1, null]) {
        const out = next(flat(5, rir));
        expect(out).toMatchObject({ wanted: 0, status: "STALLED" });
        expect(out.sets).toHaveLength(3);
      }
      expect(next([{ ...sess(60, [9, 9, 7], 2), setAdjust: 0 }, ...flat(4, 2)]).wanted).toBe(0);
    });

    it("the extra one leaves when the sets fall, and does not come back at once", () => {
      const extra = s([10, 9, 8, 4], 1);
      const out = next([extra, extra, ...flat(5, 2)], 1);
      expect(out).toMatchObject({ wanted: -1, reason: "Las últimas series caen mucho: haz 3 series con 60 kg." });
      expect(next([...flat(3, 2), extra, extra, ...flat(5, 2)]).wanted).toBe(0);
      expect(next([...flat(5, 2), extra, extra, ...flat(3, 2)]).wanted).toBe(1);
    });

    it("only one, and two good sessions do not remove it", () => {
      expect(next(flat(5, 2, 1), 1)).toMatchObject({ wanted: 0, status: "STALLED" });
    });
  });

  describe("sessions that do not count", () => {
    const at = (level: number) => ({ fatigue: level, dayPlan: 6 });
    const planned = { plannedFatigue: 6 };

    it("tired and fresh ones are skipped", () => {
      const bad = { ...drop, ...at(6) };
      for (const other of [12, 0]) {
        expect(next([{ ...drop, ...at(other) }, bad], 0, planned).wanted).toBe(0);
      }
      expect(next([{ ...s([9, 9, 9]), ...at(0) }, bad, bad], 0, planned).wanted).toBe(-1);
      const good = { ...s([9, 9], -1), ...at(6) };
      expect(next([good, { ...s([9, 9], -1), ...at(0) }, { ...drop, ...at(6) }], -1, planned).wanted).toBe(0);
    });

    it("return ones neither remove a set nor give it back", () => {
      const back = { returning: true };
      expect(next([{ ...drop, ...back }, drop]).wanted).toBe(0);
      expect(next([s([9, 9], -1), s([9, 9], -1, back)], -1).wanted).toBe(0);
    });

    it("a set already removed does not also lower the weight for the same two sessions", () => {
      const bad = { ...drop, ...at(6) };
      // The session after removing it was fresher, so it is not comparable.
      const out = next([{ ...s([8, 8], -1), ...at(0) }, bad, bad], -1, planned);
      expect(out).toMatchObject({ wanted: 0, status: "ADD_REP" });
      expect(weights(out)).toEqual([60, 60]);
    });
  });

  // Push and Upper with the same prior sets. Each one is judged by its own last
  // two; the sessions of the other day come without an adjustment.
  describe("one exercise on two routine days (F-01, F-02)", () => {
    type Done = { day: string; adjust: SetAdjust; reps: number[]; kg: number };
    const seenFrom = (day: string, list: Done[]) =>
      list.map((x) => ({ ...sess(x.kg, x.reps, 2), ...(x.day === day && { setAdjust: x.adjust }) }));
    // Trains the days in turn, doing what is suggested; `room`: whether it may lose a set.
    function train(start: Done[], days: string[], perform: (kg: number, day: string) => number[], room = true) {
      const list = [...start];
      return days.map((day) => {
        const active = list.find((x) => x.day === day)?.adjust ?? 0;
        const history = seenFrom(day, list);
        const plan = (change: SetAdjust, count = 3 + active + change) =>
          params(active, change, { setPlan: { active, change, count, canDrop: active === 1 || (active === 0 && room) } });
        const asked = wantedSetChange(plan(0), history);
        const change = asked === -1 && active === 0 && !room ? 0 : asked;
        const out = suggestProgression(plan(change), history);
        const kg = out.sets[0].weightKg!;
        const n = out.sets.length;
        list.unshift({ day, adjust: (active + change) as SetAdjust, reps: perform(kg, day).slice(0, n), kg });
        return `${day} ${n}x${kg} ${out.status}`;
      });
    }
    const start = (reps: number[]): Done[] => ["Upper", "Push"].map((day) => ({ day, adjust: 0, reps, kg: 60 }));
    const days = ["Push", "Upper", "Push", "Upper"];

    it("both days lose the set that falls, each after its own two", () => {
      expect(train(start([9, 9, 4]), days, () => [9, 9, 4])).toEqual([
        "Push 3x60 HOLD", // one of each day: wait
        "Upper 3x60 HOLD",
        "Push 2x60 HOLD",
        "Upper 2x60 HOLD",
      ]);
    });

    it("a good session on the other day does not hide it", () => {
      const out = train(
        [
          { day: "Upper", adjust: 0, reps: [9, 9, 8], kg: 60 },
          { day: "Push", adjust: 0, reps: [9, 9, 4], kg: 60 },
        ],
        days,
        (_kg, day) => (day === "Push" ? [9, 9, 4] : [9, 9, 8]),
      );
      expect(out[2]).toBe("Push 2x60 HOLD");
      expect(out[1]).toMatch(/^Upper 3x60/);
      expect(out[3]).toMatch(/^Upper [34]x60/); // stalled: it may even gain one
    });

    it("lowers the weight at once when no set may be removed", () => {
      expect(train(start([9, 9, 4]), ["Push"], () => [9, 9, 4], false)).toEqual(["Push 3x52.5 DELOAD_LOAD"]);
    });

    it("also when only this day keeps falling and has no set to lose", () => {
      const push: Done = { day: "Push", adjust: 0, reps: [9, 9, 4], kg: 60 };
      const upper: Done = { day: "Upper", adjust: 0, reps: [9, 9, 8], kg: 60 };
      expect(train([upper, push, upper, push], ["Push"], () => [9, 9, 4], false)).toEqual(["Push 3x52.5 DELOAD_LOAD"]);
      const less: Done = { day: "Push", adjust: -1, reps: [9, 4], kg: 60 };
      expect(train([upper, less, upper, less], ["Push"], () => [9, 4])).toEqual(["Push 2x52.5 DELOAD_LOAD"]);
      // Already lowered on the other day: not again for the same two.
      const lowered: Done = { day: "Upper", adjust: 0, reps: [9, 9, 9], kg: 52.5 };
      expect(train([lowered, push, upper, push], ["Push"], () => [9, 9, 4], false)[0]).toMatch(/^Push 3x52.5 ADD_REP/);
    });

    it("the extra set of one day leaves although the other day goes well", () => {
      const push: Done = { day: "Push", adjust: 1, reps: [9, 9, 9, 4], kg: 60 };
      const upper: Done = { day: "Upper", adjust: 0, reps: [9, 9, 9], kg: 60 };
      expect(train([upper, push, upper, push], ["Push"], () => [9, 9, 9])).toEqual(["Push 3x60 HOLD"]);
    });

    it("the set comes back although the other day keeps falling", () => {
      const push: Done = { day: "Push", adjust: -1, reps: [9, 9], kg: 60 };
      const upper: Done = { day: "Upper", adjust: 0, reps: [9, 9, 4], kg: 60 };
      const [out] = [suggestProgression(params(-1, 1), seenFrom("Push", [upper, push, upper, push]))];
      expect(reps(out)).toEqual([9, 9, 9]);
      expect(out.reason).toBe("Dos sesiones en rango: vuelve a 3 series con 60 kg.");
    });

    it("the same two sessions neither lower the weight again nor remove a set after climbing back (F-05)", () => {
      const fell: Done = { day: "Push", adjust: 0, reps: [9, 9, 4], kg: 60 };
      // The other day lowered the weight and climbed back; Push was not trained.
      const climbed: Done[] = [
        { day: "Upper", adjust: 0, reps: [9, 9, 9], kg: 60 },
        { day: "Upper", adjust: 0, reps: [10, 10, 10], kg: 50 },
      ];
      for (const room of [true, false]) {
        expect(train([...climbed, fell, fell], ["Push"], () => [9, 9, 9], room)).toEqual(["Push 3x60 ADD_REP"]);
      }

      // This day did, always fresher than planned, so those sessions are not comparable.
      const own = (reps: number[], kg: number, fatigue: number) => ({ ...sess(kg, reps, 2), fatigue, setAdjust: 0 as const });
      const history = [own([9, 9, 8], 60, 0), own([10, 10, 10], 50, 0), own([10, 10, 10], 50, 0), own([9, 9, 4], 60, 6), own([9, 9, 4], 60, 6)];
      for (const canDrop of [true, false]) {
        const p = params(0, 0, { plannedFatigue: 6, setPlan: { active: 0, change: 0, count: 3, canDrop } });
        expect(wantedSetChange(p, history)).toBe(0);
        expect(suggestProgression(p, history).status).toBe("ADD_REP");
      }
    });

    it("loses its set although the other day is always done more tired (F-06)", () => {
      const push = { ...sess(60, [9, 9, 4], 2), fatigue: 6, setAdjust: 0 as const };
      const upper = (reps: number[]) => ({ ...sess(60, reps, 2), fatigue: 12 });
      const asked = (history: HistorySession[]) => wantedSetChange(params(0, 0, { plannedFatigue: 6 }), history);
      expect(asked([upper([9, 9, 9]), push, upper([9, 9, 9]), push])).toBe(-1);
      // Rule 4 (55a) goes first: more tired and did less repeats the weight.
      expect(asked([upper([8, 8, 4]), push, upper([9, 9, 9]), push])).toBe(0);
      // Nor when the tired one is this day's own.
      expect(asked([{ ...push, fatigue: 12, sets: upper([9, 9, 9]).sets }, push, push])).toBe(0);
    });

    it("falling with two different weights does not remove a set", () => {
      const push: Done = { day: "Push", adjust: 0, reps: [9, 9, 4], kg: 60 };
      expect(train([push, { ...push, kg: 57.5 }], ["Push"], () => [9, 9, 4])).toEqual(["Push 3x60 HOLD"]);
    });

    it("no set changes while the other day has just changed the weight", () => {
      const push: Done = { day: "Push", adjust: -1, reps: [9, 9], kg: 60 };
      const raised: Done = { day: "Upper", adjust: 0, reps: [8, 8, 8], kg: 62.5 };
      expect(wantedSetChange(params(-1, 0), seenFrom("Push", [raised, push, push]))).toBe(0);
    });

    it("does not add a set to a day that falls because the other one goes well", () => {
      const upper: Done = { day: "Upper", adjust: 0, reps: [9, 9, 9], kg: 60 };
      const push: Done = { day: "Push", adjust: 0, reps: [9, 9, 4], kg: 60 };
      expect(wantedSetChange(params(0, 0), seenFrom("Push", [upper, push, upper, upper, upper]))).toBe(0);
      expect(wantedSetChange(params(0, 0), seenFrom("Push", [upper, upper, upper, upper, upper]))).toBe(1);
    });
  });

  it("two sessions with a different number of sets are not two in a row", () => {
    // The extra set has just left; one more session is needed to go below the routine.
    expect(next([drop, s([10, 9, 8, 4], 1)]).wanted).toBe(0);
    expect(next([drop, drop, s([10, 9, 8, 4], 1)]).wanted).toBe(-1);
  });

  it("without the new data nothing changes", () => {
    expect(suggestProgression(P({ repMax: 10 }), [sess(60, [10, 8, 4]), sess(60, [10, 8, 4])]).status).toBe(
      "DELOAD_LOAD",
    );
  });
});

describe("progressionInputs", () => {
  const exercise = { repMin: 6, repMax: 10, targetRir: 1, progressionSpeed: "SLOW" as const };

  it("maps rows to engine inputs", () => {
    const out = progressionInputs({
      session: { repMin: 8, repMax: 12, targetRir: 2 },
      exercise,
      loadStep: 2.5,
      plannedSets: 4,
      history: [
        {
          sets: [
            { weightKg: null, reps: 10, completed: true, rir: 2 },
            { weightKg: 60, reps: 0, completed: true, rir: null },
            { weightKg: 60, reps: 9, completed: false, rir: null },
            { weightKg: 60, reps: null, completed: true, rir: null },
            { weightKg: 60, reps: 8, completed: true, rir: null },
          ],
        },
      ],
    });
    expect(out.params).toEqual({
      repMin: 8,
      repMax: 12,
      targetRir: 2,
      loadStep: 2.5,
      speed: "SLOW",
      plannedSets: 4,
    });
    expect(out.history).toEqual([
      {
        sets: [
          { weightKg: 0, reps: 10, rir: 2 },
          { weightKg: 60, reps: 8, rir: null },
        ],
      },
    ]);
  });

  it("keeps the return mark, only on the sessions that have it", () => {
    const sets = [{ weightKg: 60, reps: 8, completed: true, rir: null }];
    const out = progressionInputs({
      session: exercise,
      exercise,
      loadStep: 2.5,
      plannedSets: 1,
      history: [{ returning: true, sets }, { returning: false, sets }, { sets }],
    });
    expect(out.history.map((h) => h.returning)).toEqual([true, undefined, undefined]);
  });

  it("passes the planned and real fatigue and each day's own range", () => {
    const out = progressionInputs({
      session: exercise,
      exercise,
      loadStep: 2.5,
      plannedSets: 3,
      plannedFatigue: 9,
      history: [{ fatigue: 15, dayPlan: 12, repMin: 8, targetRir: 2, sets: [] }],
    });
    expect(out.params.plannedFatigue).toBe(9);
    expect(out.history[0]).toMatchObject({ fatigue: 15, dayPlan: 12, repMin: 8, targetRir: 2 });
  });

  it("takes the adjustment only from sessions of the same routine day", () => {
    const out = progressionInputs({
      session: exercise,
      exercise,
      loadStep: 2.5,
      plannedSets: 2,
      routineDayId: 1,
      history: [
        { routineDayId: 1, setAdjust: -1, sets: [] },
        { routineDayId: 2, setAdjust: 1, sets: [] },
      ],
    });
    expect(out.history.map((h) => h.setAdjust)).toEqual([-1, undefined]);
  });

  it("the extra set only counts for the day that has it now (F-02)", () => {
    const row = {
      routineDayId: 1,
      setAdjust: 1 as const,
      setsBeforeExtra: 3,
      sets: [9, 9, 9, 4].map((r) => ({ weightKg: 60, reps: r, completed: true, rir: null })),
    };
    const seen = (routineDayId: number, active: SetAdjust) =>
      progressionInputs({
        session: exercise,
        exercise,
        loadStep: 2.5,
        plannedSets: 3,
        routineDayId,
        setPlan: { active, change: 0, count: 3 + active, canDrop: true },
        history: [row],
      }).history[0].sets.map((x) => x.reps);
    expect(seen(1, 1)).toEqual([9, 9, 9, 4]);
    expect(seen(1, 0)).toEqual([9, 9, 9]);
    expect(seen(2, 0)).toEqual([9, 9, 9]);
    expect(seen(2, 1)).toEqual([9, 9, 9]);
  });

  it("falls back per field to the exercise defaults", () => {
    const out = progressionInputs({
      session: { repMin: null, repMax: 15, targetRir: null },
      exercise,
      loadStep: null,
      plannedSets: 3,
      history: [],
    });
    expect([out.params.repMin, out.params.repMax, out.params.targetRir]).toEqual([6, 15, 1]);
    expect(out.params.plannedSets).toBe(3);
  });
});
