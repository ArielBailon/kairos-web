import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";

// The open session, the summary and the routine status must give the engine the
// same data. A small database with a routine, its sessions and their sets.
type SetRow = { weightKg: number; reps: number; min: number };
type SlotRow = { id: number; exerciseId: number; order: number; from: number | null; sets: SetRow[]; target?: string };
type SessionRow = {
  id: number;
  date: string;
  status: "COMPLETED" | "IN_PROGRESS" | "DISCARDED";
  routineDayId: number;
  returnSession?: number;
  exercises: SlotRow[];
};
type RoutineRow = { routineDayId: number; exerciseId: number; order: number; sets: number; muscle?: string };
type NewSession = {
  routineDayId: number;
  date: Date;
  returnSession: number | null;
  exercises: { create: { exerciseId: number; order: number; target: string; sets: { create: unknown[] } }[] };
};

const db = vi.hoisted(() => ({
  sessions: [] as unknown[], // newest first
  routine: [] as unknown[],
  weeks: [] as Date[], // Mondays of the deload weeks
  rir: null as number | null, // of every set
  reads: 0,
}));
const sessions = () => db.sessions as SessionRow[];
const routine = () => db.routine as RoutineRow[];

const exercise = (id: number) => ({
  id,
  slug: `ex-${id}`,
  name: `Ejercicio ${id}`,
  muscles: { cuads: 1 },
  equipment: "MACHINE",
  category: null,
  progressionSpeed: "NORMAL",
  loadStep: null,
  restSec: null,
  notes: null,
  repMin: 8,
  repMax: 10,
  targetRir: 2,
  active: true,
  substituteIds: [],
});
const setRows = (slot: SlotRow) =>
  slot.sets.map((s, i) => ({
    setNumber: i + 1,
    weightKg: { toNumber: () => s.weightKg },
    reps: s.reps,
    completed: true,
    completedAt: new Date(Date.UTC(2026, 11, 1, 12, s.min)),
    rir: db.rir,
    restSecActual: null,
  }));
const slotRow = (slot: SlotRow, session: SessionRow) => ({
  id: slot.id,
  sessionId: session.id,
  exerciseId: slot.exerciseId,
  order: slot.order,
  repMin: 8,
  repMax: 10,
  targetRir: 2,
  target: slot.target ?? "3 × 8 · RIR 2",
  supersetGroup: null,
  replacedFromExerciseId: slot.from,
  isPR: false,
  bestWeight: null,
  bestReps: null,
  session: { id: session.id, date: new Date(`${session.date}T00:00:00Z`), returnSession: session.returnSession ?? null, routineDayId: session.routineDayId },
  exercise: exercise(slot.exerciseId),
  sets: setRows(slot),
});
const completedEntries = (exerciseIds: number[]) =>
  sessions()
    .filter((s) => s.status === "COMPLETED")
    .flatMap((s) => s.exercises.filter((x) => exerciseIds.includes(x.exerciseId)).map((x) => slotRow(x, s)));

const inWeek = (date: string) =>
  db.weeks.some((w) => {
    const days = (Date.parse(date) - w.getTime()) / 86_400_000;
    return days >= 0 && days < 7;
  });

vi.mock("@/lib/prisma", () => {
  const read = <T>(result: T) => {
    db.reads += 1;
    return result;
  };
  return {
    prisma: {
      fitnessSettings: { findUnique: async () => read(null) },
      deloadWeek: {
        findMany: async () => read(db.weeks.map((startDate) => ({ startDate }))),
      },
      routineDay: {
        findUnique: async () =>
          read({
            id: 1,
            label: "Push",
            exercises: routine()
              .filter((x) => x.routineDayId === 1)
              .map((x) => ({ ...x, reps: "8", rir: 2, note: null, supersetGroup: null })),
          }),
      },
      exercise: {
        findMany: async ({ where, select }: { where?: { id: { in: number[] } }; select: { sessionExercises?: { take: number } } }) =>
          read(
            where && select.sessionExercises
              ? where.id.in.map((id) => ({
                  id,
                  sessionExercises: completedEntries([id])
                    .filter((e) => !inWeek(e.session.date.toISOString().slice(0, 10)))
                    .slice(0, select.sessionExercises!.take),
                }))
              : []
          ),
      },
      routineExercise: {
        findMany: async () =>
          read(
            routine().map((x) => ({
              ...x,
              reps: "8",
              rir: 2,
              supersetGroup: null,
              exercise: { ...exercise(x.exerciseId), muscles: { [x.muscle ?? "cuads"]: 1 } },
            }))
          ),
      },
      sessionExercise: {
        findMany: async ({ where }: { where: { sessionId?: { in: number[] }; exerciseId?: { in: number[] } } }) =>
          read(
            where.sessionId
              ? sessions()
                  .filter((s) => where.sessionId!.in.includes(s.id))
                  .flatMap((s) => s.exercises.map((x) => slotRow(x, s)))
              : completedEntries(where.exerciseId!.in)
          ),
      },
      workoutSession: {
        findUnique: async ({ where }: { where: { id: number } }) => {
          const s = sessions().find((x) => x.id === where.id);
          return read(
            s && {
              id: s.id,
              name: "Push",
              date: new Date(`${s.date}T00:00:00Z`),
              startedAt: new Date(`${s.date}T12:00:00Z`),
              finishedAt: null,
              durationMin: null,
              status: s.status,
              returnSession: s.returnSession ?? null,
              routineDayId: s.routineDayId,
              routineDay: { key: "push" },
              entryChecked: [],
              exitChecked: [],
              cardioDone: false,
              walkDurationMin: null,
              restTimerEndsAt: null,
              readinessSleep: null,
              readinessEnergy: null,
              readinessPain: null,
              exercises: s.exercises.map((x) => slotRow(x, s)),
            }
          );
        },
        // createSession asks for the open session, the newest completed one and
        // the newest walk; the summary, for the one before.
        findFirst: async ({ where }: { where: { status: string; cardioDone?: boolean } }) => {
          const s = sessions().find((x) => x.status === where.status);
          return read(
            s && !where.cardioDone
              ? { id: s.id, date: new Date(`${s.date}T00:00:00Z`), returnSession: s.returnSession ?? null, exercises: [] }
              : null
          );
        },
        findMany: async () => read([]),
        create: async ({ data }: { data: NewSession }) => {
          const created: SessionRow = {
            id: 99,
            date: data.date.toISOString().slice(0, 10),
            status: "IN_PROGRESS",
            routineDayId: data.routineDayId,
            ...(data.returnSession !== null && { returnSession: data.returnSession }),
            exercises: data.exercises.create.map((x, i) => ({
              id: 990 + i,
              exerciseId: x.exerciseId,
              order: x.order,
              from: null,
              target: x.target,
              sets: x.sets.create.map(() => ({ weightKg: 0, reps: 0, min: 0 })),
            })),
          };
          db.sessions = [created, ...db.sessions];
          return { id: 99 };
        },
      },
    },
  };
});

import { loadRoutineStatus } from "./routine-status";
import { loadSessionSummary } from "./session-summary";
import { createSession, loadSessionDto } from "./sessions";
import { formatSuggested } from "./summary";

const A = 100; // 3 sets, first
const B = 200; // 3 sets, second
const C = 300; // 3 sets, third: planned after 6 sets
const D = 400; // 3 sets, last: planned after 9 sets

const three = (start: number, weightKg: number, reps: number[]): SetRow[] =>
  reps.map((r, i) => ({ weightKg, reps: r, min: start + i }));

// The four exercises in the order they were really done; `reps` are C's or D's.
function done(id: number, date: string, order: number[], work: Record<number, number[]>, weightKg = 60): SessionRow {
  return {
    id,
    date,
    status: "COMPLETED",
    routineDayId: 1,
    exercises: [A, B, C, D].map((exerciseId, i) => ({
      id: id * 10 + i,
      exerciseId,
      order: i + 1,
      from: null,
      sets: three(order.indexOf(exerciseId) * 10, weightKg, work[exerciseId] ?? [9, 9, 9]),
    })),
  };
}
const open = (exercises: SlotRow[]): SessionRow => ({ id: 99, date: "2026-12-20", status: "IN_PROGRESS", routineDayId: 1, exercises });
const planned = [A, B, C, D].map((exerciseId, i) => ({ id: 990 + i, exerciseId, order: i + 1, from: null, sets: [] }));
// The DTO takes the number of sets from the rows.
const emptySets = (slots: SlotRow[]) => slots.map((x) => ({ ...x, sets: three(0, 0, [0, 0, 0]) }));

beforeEach(() => {
  db.reads = 0;
  db.weeks = [];
  db.rir = null;
  db.routine = [
    ...[A, B, C, D].map((exerciseId, i) => ({ routineDayId: 1, exerciseId, order: i + 1, sets: 3 })),
    // Another day with the exercises the other way round.
    ...[D, C, B, A].map((exerciseId, i) => ({ routineDayId: 2, exerciseId, order: i + 1, sets: 3 })),
  ];
});

// The same exercise as each reader sees it.
async function threeReaders(exerciseId: number) {
  const dto = (await loadSessionDto(99))!.exercises.find((e) => e.exerciseId === exerciseId)!.suggestion;
  const status = (await loadRoutineStatus()).find((e) => e.exerciseId === exerciseId)!.suggestion;
  const result = await loadSessionSummary(sessions().find((s) => s.status === "COMPLETED")!.id);
  const next = result?.kind === "ok" ? result.summary.next.find((x) => x.name === `Ejercicio ${exerciseId}`)! : null;
  return { dto, status, next };
}

describe("the three readers of the engine", () => {
  const before = done(1, "2026-12-07", [A, B, C, D], { [A]: [10, 9, 9], [D]: [10, 9, 9] });

  it.each([
    ["planned order", D, [A, B, C, D], [10, 9, 8], "ADD_REP", "Suma una rep por serie con 60 kg (hasta 10)."],
    ["more tired", A, [B, C, A, D], [8, 8, 8], "HOLD", "Lo hiciste más tarde, con más fatiga: repite 60 kg."],
    [
      "fresher",
      D,
      [D, A, B, C],
      [10, 10, 10],
      "HOLD",
      "Lo hiciste antes, con menos fatiga: repite 60 kg una sesión más antes de subir.",
    ],
  ])("agree when the exercise was done in: %s", async (_name, exerciseId, order, reps, status, reason) => {
    db.sessions = [open(emptySets(planned)), done(2, "2026-12-14", order, { [exerciseId]: reps }), before];
    const readers = await threeReaders(exerciseId);
    expect(readers.dto).toMatchObject({ status, reason });
    expect(readers.status).toEqual({ status, reason, sets: readers.dto.sets });
    expect(readers.next).toMatchObject({ status, reason, sets: formatSuggested(readers.dto.sets) });
  });

  it("agree in ignoring a session that followed the plan of another day", async () => {
    // Day 2 plans A last, after 9 sets, and that is where it was done.
    const otherDay = { ...done(2, "2026-12-14", [D, C, B, A], { [A]: [8, 8, 8] }), routineDayId: 2 };
    db.sessions = [open(emptySets(planned)), otherDay, before];
    const expected = { status: "ADD_REP", reason: "Suma una rep por serie con 60 kg (hasta 10)." };
    const dto = (await loadSessionDto(99))!.exercises[0].suggestion;
    expect(dto).toMatchObject(expected);
    expect(dto.sets.map((s) => s.reps)).toEqual([10, 10, 10]); // from 10, 9, 9 on day 1
    const status = (await loadRoutineStatus()).find((e) => e.exerciseId === A)!.suggestion;
    expect(status).toEqual({ ...expected, sets: dto.sets });
    // The summary of that session announces the next day 2, from day 2's own.
    const result = await loadSessionSummary(2);
    expect(result?.kind === "ok" && result.summary.next[0]).toMatchObject({ status: "ADD_REP", sets: "60×9 · 9 · 9" });
  });

  it("give a replaced exercise the position of the original", async () => {
    const X = 777; // done in A's slot: planned with nothing before it
    const withX = (s: SessionRow): SessionRow => ({
      ...s,
      exercises: s.exercises.map((x) => (x.exerciseId === A ? { ...x, exerciseId: X, from: A } : x)),
    });
    db.sessions = [
      open(emptySets(withX(open(planned)).exercises)),
      withX(done(2, "2026-12-14", [B, C, A, D], { [A]: [8, 8, 8] })),
      withX(before),
    ];
    const reason = "Lo hiciste más tarde, con más fatiga: repite 60 kg.";
    expect((await loadSessionDto(99))!.exercises[0].suggestion.reason).toBe(reason);
    const result = await loadSessionSummary(2);
    expect(result?.kind === "ok" && result.summary.next[0].reason).toBe(reason);
  });

  it("do not compare the fatigue of an exercise added outside the routine", async () => {
    db.routine = routine().filter((x) => x.exerciseId !== A);
    db.sessions = [
      open(emptySets(planned)),
      done(2, "2026-12-14", [B, C, D, A], { [A]: [8, 8, 8] }),
      before,
    ];
    expect((await loadSessionDto(99))!.exercises[0].suggestion.status).toBe("ADD_REP");
  });

  it("do not read more when there are more exercises", async () => {
    const reads = async (load: () => Promise<unknown>) => {
      db.reads = 0;
      await load();
      return db.reads;
    };
    const loaders = [() => loadSessionDto(99), () => loadSessionSummary(2), () => loadRoutineStatus()];
    const last = done(2, "2026-12-14", [A, B, C, D], {});
    const all = routine();

    const only = (s: SessionRow) => ({ ...s, exercises: s.exercises.slice(0, 1) });
    db.sessions = [only(open(emptySets(planned))), only(last), only(before)];
    db.routine = all.filter((x) => x.exerciseId === A);
    const one = [];
    for (const load of loaders) one.push(await reads(load));

    db.sessions = [open(emptySets(planned)), last, before];
    db.routine = all;
    const four = [];
    for (const load of loaders) four.push(await reads(load));
    expect(four).toEqual(one);
  });
});

// The number of sets (55b): decided when the session is created, announced by
// the summary and the routine status, and read back by the open session.
describe("the number of sets", () => {
  // A alone in cuads (12 to 18 a week); day 2 completes its volume.
  const week = (total: number, sets = 3) => {
    db.routine = [
      { routineDayId: 1, exerciseId: A, order: 1, sets },
      { routineDayId: 1, exerciseId: B, order: 2, sets: 3, muscle: "pecho" },
      { routineDayId: 2, exerciseId: C, order: 1, sets: total - sets },
    ];
  };
  const LESS = " · 1 serie menos";
  const MORE = " · 1 serie más";
  // Newest first; the adjustment of each session goes with it.
  const past = (...list: [reps: number[], suffix?: string, over?: Partial<SessionRow>][]) =>
    list.map(([reps, suffix = "", over = {}], i): SessionRow => {
      const s = done(50 - i, `2026-12-${String(18 - 2 * i).padStart(2, "0")}`, [A, B], { [A]: reps });
      const exercises = s.exercises.slice(0, 2);
      exercises[0] = { ...exercises[0], target: `${reps.length} × 8 · RIR 2${suffix}` };
      return { ...s, exercises, ...over };
    });
  const seen = async () => {
    expect(await createSession("push")).toEqual({ ok: true, id: 99 });
    const slot = sessions()[0].exercises[0];
    const { suggestion, target } = (await loadSessionDto(99))!.exercises[0];
    expect(suggestion.sets).toHaveLength(slot.sets.length);
    return { target, rows: slot.sets.length, suggestion };
  };

  beforeEach(() => {
    vi.useFakeTimers({ now: new Date("2026-12-20T17:00:00Z"), toFake: ["Date"] });
    week(15);
  });
  afterEach(() => {
    vi.useRealTimers();
  });

  const flat: [number[]] = [[9, 9, 9]];
  it.each([
    [
      "removes one",
      past([[10, 8, 4]], [[10, 8, 4]]),
      null,
      `2 × 8 · RIR 2${LESS}`,
      "HOLD",
      "Las últimas series caen mucho: haz 2 series con 60 kg.",
    ],
    [
      "gives it back",
      past([[9, 9], LESS], [[9, 9], LESS]),
      null,
      "3 × 8 · RIR 2",
      "HOLD",
      "Dos sesiones en rango: vuelve a 3 series con 60 kg.",
    ],
    [
      "adds one",
      past(flat, flat, flat, flat, flat),
      2,
      `4 × 8 · RIR 2${MORE}`,
      "STALLED",
      "Estancado: añade una serie y haz 4 series con 60 kg.",
    ],
  ])("%s: rows, target, suggestion, summary and status agree", async (_name, history, rir, target, status, reason) => {
    db.sessions = history;
    db.rir = rir;
    const announced = (await loadRoutineStatus()).find((e) => e.exerciseId === A)!;
    const summary = await loadSessionSummary(50);
    const created = await seen();
    expect(created).toMatchObject({ target, rows: Number(target[0]), suggestion: { status, reason } });
    expect(announced.suggestion).toEqual({ status, reason, sets: created.suggestion.sets });
    expect(announced.params.plannedSets).toBe(3); // the routine's
    expect(summary?.kind === "ok" && summary.summary.next[0]).toEqual({
      name: "Ejercicio 100",
      status,
      reason,
      sets: formatSuggested(created.suggestion.sets),
    });
  });

  it("lowers the weight when the week would fall below mavLow", async () => {
    week(12);
    db.sessions = past([[10, 8, 4]], [[10, 8, 4]]);
    expect(await seen()).toMatchObject({ target: "3 × 8 · RIR 2", rows: 3, suggestion: { status: "DELOAD_LOAD" } });
  });

  it("does not let two exercises of a day pass the limit together", async () => {
    // 13 sets: only one of the two may lose one.
    db.routine = [
      { routineDayId: 1, exerciseId: A, order: 1, sets: 3 },
      { routineDayId: 1, exerciseId: B, order: 2, sets: 3 },
      { routineDayId: 2, exerciseId: C, order: 1, sets: 7 },
    ];
    const both = (id: number, date: string) => {
      const s = done(id, date, [A, B], { [A]: [10, 8, 4], [B]: [10, 8, 4] });
      return { ...s, exercises: s.exercises.slice(0, 2) };
    };
    db.sessions = [both(50, "2026-12-18"), both(49, "2026-12-16")];
    await createSession("push");
    expect(sessions()[0].exercises.map((x) => x.target)).toEqual([`2 × 8 · RIR 2${LESS}`, "3 × 8 · RIR 2"]);
    const { exercises } = (await loadSessionDto(99))!;
    expect(exercises.map((e) => e.suggestion.status)).toEqual(["HOLD", "DELOAD_LOAD"]);
  });

  it("the extra set of another day does not take one from this day (F-02)", async () => {
    // A on both days, first; day 2 had an extra set that fell twice in a row.
    db.routine = [...routine(), { routineDayId: 2, exerciseId: A, order: 1, sets: 3 }].map((x) =>
      x.exerciseId === C ? { ...x, order: 2, sets: 9 } : x
    );
    db.sessions = past(
      [[9, 9, 9, 4], MORE, { routineDayId: 2 }],
      [[9, 9, 9, 4], MORE, { routineDayId: 2 }],
      [[9, 9, 8]]
    );
    expect(await seen()).toMatchObject({ target: "3 × 8 · RIR 2", rows: 3, suggestion: { status: "ADD_REP" } });
  });

  it("two days that fall in turn: wait, then remove (F-01)", async () => {
    db.routine = [...routine(), { routineDayId: 2, exerciseId: A, order: 1, sets: 3 }].map((x) =>
      x.exerciseId === C ? { ...x, order: 2, sets: 9 } : x
    );
    const other = { routineDayId: 2 };
    db.sessions = past([[9, 9, 4], "", other], [[9, 9, 4]]);
    const waiting = await seen();
    expect(waiting).toMatchObject({ target: "3 × 8 · RIR 2", rows: 3 });
    expect(waiting.suggestion.reason).toBe("Por debajo de 8 reps: repite 60 kg y completa el rango.");
    db.sessions = past([[9, 9, 9], "", other], [[9, 9, 4]], [[9, 9, 9], "", other], [[9, 9, 4]]);
    expect(await seen()).toMatchObject({ target: `2 × 8 · RIR 2${LESS}`, rows: 2 });
  });

  it("a deload week does half the routine and the adjustment comes back after it", async () => {
    week(16, 4);
    db.sessions = past([[9, 8, 8], LESS], [[8, 8, 8], LESS]);
    db.weeks = [new Date("2026-12-14T00:00:00Z")];
    expect(await seen()).toMatchObject({ target: "2 × 8 · RIR 2 · descarga", rows: 2 });

    db.sessions = past(
      [[8, 8], " · descarga", { date: "2026-12-12" }],
      [[9, 8, 8], LESS, { date: "2026-12-05" }],
      [[8, 8, 8], LESS, { date: "2026-12-03" }]
    );
    db.weeks = [new Date("2026-12-07T00:00:00Z")];
    expect(await seen()).toMatchObject({ target: `3 × 8 · RIR 2${LESS}`, rows: 3 });
  });

  it("the summary of a deload session, or with rows added by hand, announces the decided number", async () => {
    db.sessions = past([[9, 9, 8, 8]], [[9, 8, 8]]);
    const added = await loadSessionSummary(50);
    expect(added?.kind === "ok" && added.summary.next[0].sets).toBe("60×10 · 10 · 9");
    db.sessions = past([[8, 8], " · descarga"], [[9, 9, 9]], [[9, 8, 8]]);
    db.weeks = [new Date("2026-12-17T00:00:00Z")];
    const deload = await loadSessionSummary(50);
    expect(deload?.kind === "ok" && deload.summary.next[0].sets).toBe("60×10 · 10 · 10");
  });

  it("a return keeps the active number without changing it", async () => {
    vi.setSystemTime(new Date("2026-12-31T17:00:00Z"));
    db.sessions = past([[9, 9], LESS], [[9, 9], LESS]);
    const { target, rows, suggestion } = await seen();
    expect({ target, rows, mode: suggestion.mode }).toEqual({ target: `2 × 8 · RIR 2${LESS}`, rows: 2, mode: "RETURN" });
    db.sessions = past([[10, 8, 4]], [[10, 8, 4]]);
    expect(await seen()).toMatchObject({ target: "3 × 8 · RIR 2", rows: 3 });
  });

  it("rows changed by hand are kept, and do not change the adjustment", async () => {
    db.sessions = past([[10, 8, 4]], [[10, 8, 4]]);
    await createSession("push");
    const slot = sessions()[0].exercises[0];
    slot.sets = [...slot.sets, ...slot.sets.slice(0, 1)];
    const { suggestion } = (await loadSessionDto(99))!.exercises[0];
    expect(suggestion.sets).toHaveLength(3);
    expect(suggestion.reason).toBe("Las últimas series caen mucho: haz 2 series con 60 kg.");
    // Three sets done with a target of 2: still one less.
    db.sessions = past([[9, 8, 8], LESS], [[10, 8, 4]], [[10, 8, 4]]);
    expect((await seen()).target).toBe(`2 × 8 · RIR 2${LESS}`);
  });

  it("a substitute takes neither the reason nor the adjustment of the original", async () => {
    const X = 777;
    db.sessions = past([[10, 8, 4]], [[10, 8, 4]]);
    await createSession("push");
    Object.assign(sessions()[0].exercises[0], { exerciseId: X, from: A });
    expect((await loadSessionDto(99))!.exercises[0].suggestion.reason).toMatch(/^Primera vez/);
    // A done as the substitute of another exercise says nothing about its own slot.
    db.sessions = past([[9, 9], LESS], [[9, 8, 8]]);
    Object.assign(sessions()[0].exercises[0], { from: X });
    expect((await seen()).target).toBe("3 × 8 · RIR 2");
  });

  it("nor when the substitute has its own slot in the routine that day", async () => {
    week(15);
    db.sessions = past([[10, 8, 4]], [[10, 8, 4]]).map((s) => ({
      ...s,
      exercises: s.exercises.map((x) => ({ ...x, sets: three(0, 60, [10, 8, 4]) })),
    }));
    await createSession("push");
    const [first] = sessions()[0].exercises;
    expect(first.target).toBe(`2 × 8 · RIR 2${LESS}`);
    sessions()[0].exercises = [{ ...first, exerciseId: B, from: A }];
    expect((await loadSessionDto(99))!.exercises[0].suggestion.status).toBe("DELOAD_LOAD");
  });

  it("a discarded session does not count", async () => {
    db.sessions = past([[9, 9], LESS, { status: "DISCARDED" }], [[9, 9, 9]], [[9, 8, 8]]);
    expect((await seen()).target).toBe("3 × 8 · RIR 2");
  });

  it("creating it does not read more when there are more exercises", async () => {
    const reads = async () => {
      db.reads = 0;
      db.sessions = past([[9, 9, 9]], [[9, 8, 8]]);
      await createSession("push");
      return db.reads;
    };
    const three = await reads();
    db.routine = routine().filter((x) => x.exerciseId === A);
    expect(await reads()).toBe(three);
  });
});
