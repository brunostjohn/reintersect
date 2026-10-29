import type { DistillLine, GuidancePlan, GuidanceUpdate } from "./types.ts";
import { describe, expect, it } from "@effect/vitest";
import { DateTime, Option } from "effect";
import { lineMemoryChanges } from "./memories.ts";

const UPDATED_AT = new Date("2026-10-01T00:00:00.000Z");

const line = (id: string, overrides: Partial<DistillLine> = {}): DistillLine => ({
  id,
  key: id,
  kind: "fact",
  text: `Line ${id}.`,
  byPerson: false,
  assertedAt: Option.none(),
  createdAt: DateTime.unsafeMake("2026-10-01T00:00:00.000Z"),
  updatedAt: UPDATED_AT,
  steerIds: [`steer-of-${id}`],
  ...overrides,
});

const update = (id: string, overrides: Partial<GuidanceUpdate> = {}): GuidanceUpdate => ({
  id,
  text: `New ${id}.`,
  steerIds: [],
  assertedAt: Option.none(),
  expectedUpdatedAt: UPDATED_AT,
  contradictedBy: Option.some(`steer-new-${id}`),
  ...overrides,
});

const plan = (overrides: Partial<GuidancePlan> = {}): GuidancePlan => ({
  adds: [],
  updates: [],
  retires: [],
  memoryFacts: [],
  ...overrides,
});

describe("lineMemoryChanges", () => {
  it("retracts the memories of a retired fact line", () => {
    expect(
      lineMemoryChanges({
        lines: [line("fact"), line("rule", { kind: "instruction" })],
        plan: plan(),
        written: { updatedIds: [], retiredIds: ["fact", "rule"] },
      }),
    ).toStrictEqual({ retractSteerIds: ["steer-of-fact"], requests: [] });
  });

  it("replaces the memories of a fact line a newer steer rewrote with its new text", () => {
    expect(
      lineMemoryChanges({
        lines: [line("fact", { steerIds: ["steer-a", "steer-b"] })],
        plan: plan({
          updates: [update("fact")],
          memoryFacts: [{ steerId: "steer-x", text: "Acme is the customer." }],
        }),
        written: { updatedIds: ["fact"], retiredIds: [] },
      }),
    ).toStrictEqual({
      retractSteerIds: ["steer-a", "steer-b"],
      requests: [
        { steerId: "steer-x", text: "Acme is the customer." },
        { steerId: "steer-new-fact", text: "New fact." },
      ],
    });
  });

  it("keeps memories when the update didn't apply, isn't a fact or has no newer steer", () => {
    expect(
      lineMemoryChanges({
        lines: [line("skipped"), line("rule", { kind: "preference" }), line("reworded")],
        plan: plan({
          updates: [
            update("skipped"),
            update("rule"),
            update("reworded", { contradictedBy: Option.none() }),
          ],
        }),
        written: { updatedIds: ["rule", "reworded"], retiredIds: [] },
      }),
    ).toStrictEqual({ retractSteerIds: [], requests: [] });
  });
});
