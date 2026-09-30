import type { DebriefContext, DebriefMemory } from "./types";
import { describe, expect, it } from "@effect/vitest";
import { Array } from "effect";
import { prepareCallDebrief } from "./prepare";
import { vendorSummary } from "./testFixtures";

const NOW = new Date("2026-09-29T16:00:00.000Z");

const memory = (overrides: Partial<DebriefMemory> = {}): DebriefMemory => ({
  id: "memory1",
  group: "fact",
  text: "Northwind quoted $15 per seat per month.",
  dueAt: null,
  source: {
    callId: "earliercall",
    label: "Call · Northwind intro",
    observedAt: new Date("2026-09-02T15:00:00.000Z"),
  },
  replacedBy: null,
  company: "Northwind",
  ...overrides,
});

const context = (overrides: Partial<DebriefContext> = {}): DebriefContext => ({
  circleName: "Sales",
  callTitle: "Northwind pricing",
  heldAt: new Date("2026-09-29T14:00:00.000Z"),
  timeZone: "UTC",
  now: NOW,
  consistencyEnabled: false,
  summary: vendorSummary(),
  participants: [
    { handle: "m1", name: "Bruno St John", kind: "member" },
    { handle: "g1", name: "Alex Kim", kind: "guest" },
  ],
  segments: [{ seq: 2, speaker: "Alex Kim", startMs: 5000, text: "It is $18 now." }],
  conversation: { title: "Northwind pricing", body: "Budget is fixed.", replies: [] },
  counterparts: [{ name: "Northwind", contacts: ["Alex Kim"] }],
  memories: [],
  ...overrides,
});

const promise = memory({
  id: "soc2",
  group: "promise",
  text: "Alex sends the SOC 2 report.",
  dueAt: new Date("2026-09-20T00:00:00.000Z"),
});

const ours = memory({
  id: "sso",
  group: "commitment",
  text: "Bruno: Send Northwind the SSO timeline.",
  source: { callId: null, label: "Conversation", observedAt: new Date("2026-09-15T10:00:00Z") },
});

const candidatesOf = (overrides: Partial<DebriefContext>) =>
  prepareCallDebrief(context(overrides)).candidates;

const carriedOf = (memories: readonly DebriefMemory[]) =>
  prepareCallDebrief(context({ memories })).carried;

describe("prepareCallDebrief candidates", () => {
  it("labels memory by group, newest first, and keeps one entry per memory", () => {
    const candidates = candidatesOf({
      memories: [
        memory({ id: "continuity1", group: "continuity", text: "Pricing is reviewed monthly." }),
        ours,
        memory({ id: "sso", group: "continuity" }),
        promise,
        memory(),
        memory({ id: "not-a-cuid", text: "Skipped because the id cannot be cited." }),
      ],
    });

    expect(
      Array.map(candidates, ({ alias, group, memoryId }) => [alias, group, memoryId]),
    ).toStrictEqual([
      ["mem_1", "fact", "memory1"],
      ["mem_2", "promise", "soc2"],
      ["mem_3", "commitment", "sso"],
      ["mem_4", "continuity", "continuity1"],
    ]);
    expect(candidates[1]).toMatchObject({ dueOn: "2026-09-20", overdue: true });
    expect(candidates[0]).toMatchObject({
      observedOn: "2026-09-02",
      sourceLabel: "Call · Northwind intro",
    });
  });

  it("leaves out what we told other companies while the checks are off", () => {
    const told = memory({ id: "toldaccel", group: "consistency", company: "Accel" });

    expect(candidatesOf({ memories: [told], consistencyEnabled: false })).toStrictEqual([]);
    expect(candidatesOf({ memories: [told], consistencyEnabled: true })).toHaveLength(1);
  });

  it("dates memory in the call's time zone", () => {
    const [late] = candidatesOf({
      timeZone: "America/Los_Angeles",
      memories: [
        memory({
          source: { callId: null, label: "Call", observedAt: new Date("2026-09-03T02:00:00Z") },
        }),
      ],
    });

    expect(late?.observedOn).toBe("2026-09-02");
  });
});

describe("prepareCallDebrief carried ledger", () => {
  it("carries open promises and our commitments, overdue first", () => {
    expect(carriedOf([ours, promise, memory()])).toStrictEqual([
      {
        memoryId: "soc2",
        side: "them",
        text: "Alex sends the SOC 2 report.",
        due: "2026-09-20",
        overdue: true,
        source: { callId: "earliercall", at: new Date("2026-09-02T15:00:00.000Z") },
      },
      {
        memoryId: "sso",
        side: "us",
        text: "Bruno: Send Northwind the SSO timeline.",
        due: null,
        overdue: false,
        source: { callId: null, at: new Date("2026-09-15T10:00:00Z") },
      },
    ]);
  });

  it("is not overdue on the day it is due", () => {
    const [today] = carriedOf([
      memory({ ...promise, dueAt: new Date("2026-09-29T00:00:00.000Z") }),
    ]);

    expect(today?.overdue).toBe(false);
  });

  it("leaves out an open item this call already restated as a next step", () => {
    const restated = memory({
      id: "pilot",
      group: "commitment",
      text: "Bruno: Share the pilot scope with Northwind.",
    });

    expect(carriedOf([restated])).toStrictEqual([]);
  });

  it("keeps at most ten items and clips long text", () => {
    const carried = carriedOf(
      Array.makeBy(12, (index) =>
        memory({ id: `promise${index}`, group: "promise", text: `${"x".repeat(420)} ${index}` }),
      ),
    );

    expect(carried).toHaveLength(10);
    expect(carried[0]?.text).toHaveLength(400);
    expect(carried[0]?.text.endsWith("…")).toBe(true);
  });
});

describe("prepareCallDebrief prompt", () => {
  it("has nothing to say when memory holds nothing", () => {
    const prepared = prepareCallDebrief(context());

    expect(prepared.candidates).toStrictEqual([]);
    expect(prepared.carried).toStrictEqual([]);
  });

  it("hands the model its candidates by alias and keeps the carried ledger out of its hands", () => {
    const prepared = prepareCallDebrief(context({ memories: [memory(), promise] }));

    expect(prepared.prompt.prompt).toContain(
      "mem_1 (fact about Northwind; from Call · Northwind intro on 2026-09-02)",
    );
    expect(prepared.prompt.prompt).toContain("Held on: 2026-09-29");
    expect(prepared.carried).toHaveLength(1);
    expect(prepared.prompt.segmentSeqs).toStrictEqual([2]);
  });
});
