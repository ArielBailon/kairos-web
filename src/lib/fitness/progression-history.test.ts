import { beforeEach, describe, expect, it, vi } from "vitest";

// The open session, the summary and the routine status must give the engine the
// same data. A small database with a routine, its sessions and their sets.
type SetRow = { weightKg: number; reps: number; min: number };
type SlotRow = { id: number; exerciseId: number; order: number; from: number | null; sets: SetRow[] };
type SessionRow = {
  id: number;
  date: string;
  status: "COMPLETED" | "IN_PROGRESS";
  routineDayId: number;
  exercises: SlotRow[];
};
type RoutineRow = { routineDayId: number; exerciseId: number; order: number; sets: number };

const db = vi.hoisted(() => ({
  sessions: [] as unknown[], // newest first
  routine: [] as unknown[],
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
    rir: null,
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
  supersetGroup: null,
  replacedFromExerciseId: slot.from,
  isPR: false,
  bestWeight: null,
  bestReps: null,
  session: { id: session.id, date: new Date(`${session.date}T00:00:00Z`), returnSession: null, routineDayId: session.routineDayId },
  exercise: exercise(slot.exerciseId),
  sets: setRows(slot),
});
const completedEntries = (exerciseIds: number[]) =>
  sessions()
    .filter((s) => s.status === "COMPLETED")
    .flatMap((s) => s.exercises.filter((x) => exerciseIds.includes(x.exerciseId)).map((x) => slotRow(x, s)));

vi.mock("@/lib/prisma", () => {
  const read = <T>(result: T) => {
    db.reads += 1;
    return result;
  };
  return {
    prisma: {
      fitnessSettings: { findUnique: async () => read(null) },
      deloadWeek: { findMany: async () => read([]) },
      exercise: {
        findMany: async ({ where, select }: { where?: { id: { in: number[] } }; select: { sessionExercises?: { take: number } } }) =>
          read(
            where && select.sessionExercises
              ? where.id.in.map((id) => ({
                  id,
                  sessionExercises: completedEntries([id]).slice(0, select.sessionExercises!.take),
                }))
              : []
          ),
      },
      routineExercise: {
        findMany: async () =>
          read(routine().map((x) => ({ ...x, reps: "8", rir: 2, supersetGroup: null, exercise: exercise(x.exerciseId) }))),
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
              returnSession: null,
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
        findFirst: async () => read(null),
        findMany: async () => read([]),
      },
    },
  };
});

import { loadRoutineStatus } from "./routine-status";
import { loadSessionSummary } from "./session-summary";
import { loadSessionDto } from "./sessions";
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
