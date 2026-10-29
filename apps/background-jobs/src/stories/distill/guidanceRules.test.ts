import type { StoryGuidanceDistill } from "./schema.ts";
import type { DistillLine, DistillSteer } from "./types.ts";
import { describe, expect, it } from "@effect/vitest";
import { Array, DateTime, Option } from "effect";
import { guidanceProblems } from "./guidanceChecks.ts";
import { planGuidance } from "./guidanceRules.ts";

const at = (iso: string) => DateTime.unsafeMake(iso);

const isoOf = (value: Option.Option<DateTime.Utc>) => Option.map(value, DateTime.formatIso);

const UPDATED_AT = new Date("2026-10-01T00:00:00.000Z");

const line = (key: string, overrides: Partial<DistillLine> = {}): DistillLine => ({
  id: `line-${key}`,
  key,
  kind: "instruction",
  text: `Keep line ${key}.`,
  byPerson: false,
  assertedAt: Option.none(),
  createdAt: at("2026-10-01T00:00:00.000Z"),
  updatedAt: UPDATED_AT,
  steerIds: [],
  ...overrides,
});

const steer = (key: string, overrides: Partial<DistillSteer> = {}): DistillSteer => ({
  id: `steer-${key}`,
  key,
  kind: "edit",
  name: "Ana",
  region: Option.some("now"),
  instruction: Option.none(),
  before: Option.some("The codename shipped."),
  after: Option.some("Acme shipped."),
  at: at("2026-10-20T00:00:00.000Z"),
  ...overrides,
});

const written = (overrides: Partial<StoryGuidanceDistill>): StoryGuidanceDistill => ({
  keep: [],
  update: [],
  add: [],
  retire: [],
  memoryFacts: [],
  ...overrides,
});

const STEERS = [steer("s1"), steer("s2", { at: at("2026-10-21T00:00:00.000Z") })];

describe("planGuidance", () => {
  it("never rewrites or retires a line a person wrote", () => {
    const options = { lines: [line("g1", { byPerson: true }), line("g2")], steers: STEERS };
    const output = written({
      update: [
        { id: "g1", text: "Call the customer Acme.", steerIds: ["s1"] },
        { id: "g2", text: "Name the customer Acme.", steerIds: ["s1"] },
      ],
      retire: [{ id: "g1", reason: "superseded" }],
    });
    const plan = planGuidance(options, output);

    expect(Array.map(plan.updates, ({ id }) => id)).toStrictEqual(["line-g2"]);
    expect(plan.retires).toStrictEqual([]);
    expect(guidanceProblems(options)(output)).toStrictEqual([
      "g1 was written by a person, so leave it as it is.",
      "g1 was written by a person, so leave it as it is.",
      "g1 is both updated and retired; pick one.",
    ]);
  });

  it("drops an added line that cites no steer from the input", () => {
    const options = { lines: [], steers: STEERS };
    const output = written({
      add: [
        { kind: "instruction", text: "Call the customer Acme.", steerIds: [] },
        { kind: "preference", text: "Lead with the launch date.", steerIds: ["s9"] },
        { kind: "fact", text: "Ana leads the rollout.", steerIds: ["s1", "s2"] },
      ],
    });
    const plan = planGuidance(options, output);

    expect(
      Array.map(plan.adds, (add) => ({ ...add, assertedAt: isoOf(add.assertedAt) })),
    ).toStrictEqual([
      {
        kind: "fact",
        text: "Ana leads the rollout.",
        steerIds: ["steer-s1", "steer-s2"],
        assertedAt: Option.some("2026-10-21T00:00:00.000Z"),
      },
    ]);
    expect(guidanceProblems(options)(output)).toStrictEqual([
      '"Call the customer Acme." cites no steer from <steers>. Cite the steers it comes from, or leave it out.',
      "s9 isn't in <steers>.",
      '"Lead with the launch date." cites no steer from <steers>. Cite the steers it comes from, or leave it out.',
    ]);
  });

  it("keeps the sheet within 12 lines and 1200 characters", () => {
    const full = Array.makeBy(11, (index) => line(`g${index + 1}`, { byPerson: index > 0 }));
    const options = { lines: full, steers: STEERS };
    const output = written({
      add: [
        { kind: "instruction", text: "Call the customer Acme.", steerIds: ["s1"] },
        { kind: "instruction", text: "Keep pricing out of Now.", steerIds: ["s2"] },
      ],
    });

    expect(Array.map(planGuidance(options, output).adds, ({ text }) => text)).toStrictEqual([
      "Call the customer Acme.",
    ]);
    expect(guidanceProblems(options)(output)).toStrictEqual([
      expect.stringContaining("The sheet would hold 13 lines"),
    ]);

    const sized = (key: string, length: number) => line(key, { text: "x".repeat(length) });
    const crowded = {
      lines: [sized("g1", 400), sized("g2", 400), sized("g3", 300), sized("g4", 100)],
      steers: STEERS,
    };
    const crowdedPlan = planGuidance(
      crowded,
      written({
        update: [
          { id: "g4", text: "z".repeat(150), steerIds: [] },
          { id: "g3", text: "w".repeat(250), steerIds: [] },
        ],
        add: [
          { kind: "instruction", text: "Call the customer Acme.", steerIds: ["s1"] },
          { kind: "instruction", text: "y".repeat(40), steerIds: ["s1"] },
        ],
      }),
    );

    expect(Array.map(crowdedPlan.updates, ({ id }) => id)).toStrictEqual(["line-g3"]);
    expect(Array.map(crowdedPlan.adds, ({ text }) => text)).toStrictEqual([
      "Call the customer Acme.",
    ]);
  });

  it("retires a fact only when a newer steer replaces it, and never expires an instruction", () => {
    const options = {
      lines: [
        line("g1", { kind: "fact", assertedAt: Option.some(at("2026-10-22T00:00:00.000Z")) }),
        line("g2", { kind: "fact", assertedAt: Option.some(at("2026-10-10T00:00:00.000Z")) }),
        line("g3"),
        line("g4", { kind: "preference" }),
        line("g5", { kind: "fact", assertedAt: Option.some(at("2026-10-10T00:00:00.000Z")) }),
      ],
      steers: STEERS,
    };
    const output = written({
      retire: [
        { id: "g1", reason: "contradicted_by_evidence" },
        { id: "g2", reason: "superseded" },
        { id: "g3", reason: "contradicted_by_evidence" },
        { id: "g4", reason: "no_longer_relevant" },
        { id: "g5", reason: "no_longer_relevant" },
      ],
    });

    expect(planGuidance(options, output).retires).toStrictEqual([
      { id: "line-g2", reason: "superseded", expectedUpdatedAt: UPDATED_AT },
      { id: "line-g4", reason: "no_longer_relevant", expectedUpdatedAt: UPDATED_AT },
    ]);
  });

  it("carries a fact update's date from its newest steer and keeps the steers behind it", () => {
    const options = {
      lines: [line("g1", { kind: "fact", steerIds: ["steer-old"] })],
      steers: STEERS,
    };
    const output = written({
      update: [{ id: "g1", text: "Acme is the customer's name.", steerIds: ["s1", "s2"] }],
    });

    expect(
      Array.map(planGuidance(options, output).updates, (update) => ({
        ...update,
        assertedAt: isoOf(update.assertedAt),
      })),
    ).toStrictEqual([
      {
        id: "line-g1",
        text: "Acme is the customer's name.",
        steerIds: ["steer-old", "steer-s1", "steer-s2"],
        assertedAt: Option.some("2026-10-21T00:00:00.000Z"),
        expectedUpdatedAt: UPDATED_AT,
        contradictedBy: Option.some("steer-s2"),
      },
    ]);
  });

  it("marks only fact updates backed by a newer steer as contradicting the old fact", () => {
    const options = {
      lines: [
        line("g1"),
        line("g2", { kind: "fact", assertedAt: Option.some(at("2026-10-25T00:00:00.000Z")) }),
        line("g3", { kind: "fact" }),
      ],
      steers: STEERS,
    };
    const output = written({
      update: [
        { id: "g1", text: "Call the customer Acme.", steerIds: ["s2"] },
        { id: "g2", text: "Acme is the customer's name.", steerIds: ["s2"] },
        { id: "g3", text: "Fabia owns the rollout.", steerIds: [] },
      ],
    });

    expect(
      Array.map(planGuidance(options, output).updates, ({ id, contradictedBy }) => ({
        id,
        contradictedBy,
      })),
    ).toStrictEqual([
      { id: "line-g1", contradictedBy: Option.none() },
      { id: "line-g2", contradictedBy: Option.none() },
      { id: "line-g3", contradictedBy: Option.none() },
    ]);
  });

  it("asks for memories only from steers in the input, keeping each fact's text", () => {
    const output = written({
      memoryFacts: [
        { steerId: "s1", text: " Ana leads the mobile rollout at Acme. " },
        { steerId: "s7", text: "Ben owns pricing." },
        { steerId: "s1", text: "Ana leads it." },
      ],
    });

    expect(planGuidance({ lines: [], steers: STEERS }, output).memoryFacts).toStrictEqual([
      { steerId: "steer-s1", text: "Ana leads the mobile rollout at Acme." },
    ]);
  });
});
