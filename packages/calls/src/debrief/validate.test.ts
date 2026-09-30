import type { CallDebriefCarried } from "#schema/debrief";
import type { CallSummary } from "#schema/summary";
import type { CallDebriefCandidate, CallDebriefDropReason } from "./types";
import type { CallDebriefAnnotationWireGeneration, CallDebriefWireGeneration } from "./wire";
import { describe, expect, it } from "@effect/vitest";
import { Array, Option } from "effect";
import { CALL_SUMMARY_SCHEMA_VERSION } from "#versions";
import { validateCallDebrief } from "./validate";

const SUMMARY: CallSummary = {
  schemaVersion: CALL_SUMMARY_SCHEMA_VERSION,
  headline: "Northwind pricing and security review",
  overview: { text: "Northwind walked through pricing and the SOC 2 timeline.", cites: ["s1"] },
  purposes: ["assess"],
  counterpart: { name: "Northwind" },
  nextSteps: [
    { text: "Send the SOC 2 report.", owner: "g1", due: "2026-10-03", cites: ["s4"] },
    { text: "Share the pilot scope.", owner: "m1", due: null, cites: ["s5"] },
  ],
  topics: [
    {
      title: "Pricing",
      purpose: "assess",
      items: [
        {
          _tag: "figure",
          label: "Seat price",
          value: "$18 per seat per month",
          statedBy: "g1",
          cites: ["s2"],
        },
        {
          _tag: "claim",
          text: "Northwind is SOC 2 Type II certified.",
          statedBy: "g1",
          cites: ["s3"],
        },
      ],
    },
    {
      title: "Our numbers",
      purpose: "pitched",
      items: [
        { _tag: "figure", label: "Monthly churn", value: "2%", statedBy: "m1", cites: ["s6"] },
      ],
    },
  ],
};

const candidate = (overrides: Partial<CallDebriefCandidate> = {}): CallDebriefCandidate => ({
  alias: "mem_1",
  memoryId: "pricefact1",
  group: "fact",
  text: "Northwind quoted $15 per seat per month.",
  sourceLabel: "Call · Northwind intro",
  observedOn: "2026-09-02",
  dueOn: null,
  overdue: false,
  replacedBy: { text: "Northwind quoted $18 per seat per month.", onThisCall: true },
  company: "Northwind",
  ...overrides,
});

const CANDIDATES = [
  candidate(),
  candidate({
    alias: "mem_2",
    memoryId: "soc2promise",
    group: "promise",
    text: "Alex sends the SOC 2 report.",
    dueOn: "2026-09-20",
    overdue: true,
    replacedBy: null,
  }),
  candidate({
    alias: "mem_3",
    memoryId: "toldaccel",
    group: "consistency",
    text: "We told Accel monthly churn is 3%.",
    replacedBy: null,
    company: "Accel",
  }),
];

const CARRIED: CallDebriefCarried = {
  memoryId: "soc2promise",
  side: "them",
  text: "Alex sends the SOC 2 report.",
  due: "2026-09-20",
  overdue: true,
  source: { callId: "call_earlier", at: new Date("2026-09-02T15:00:00.000Z") },
};

const annotation = (
  overrides: Partial<CallDebriefAnnotationWireGeneration> = {},
): CallDebriefAnnotationWireGeneration => ({
  ref: "t0.i0",
  kind: "changed",
  text: "Up from $15 per seat quoted on Sep 2.",
  cites: ["s2", "mem_1"],
  ...overrides,
});

const wire = (overrides: Partial<CallDebriefWireGeneration> = {}): CallDebriefWireGeneration => ({
  lede: null,
  annotations: [],
  ...overrides,
});

interface ValidateOptions {
  readonly consistencyEnabled?: boolean;
  readonly carried?: readonly CallDebriefCarried[];
}

const validate = (
  value: CallDebriefWireGeneration,
  { consistencyEnabled = false, carried = [] }: ValidateOptions = {},
) =>
  validateCallDebrief({
    wire: value,
    summary: SUMMARY,
    segmentSeqs: [1, 2, 3, 4, 5, 6],
    candidates: CANDIDATES,
    consistencyEnabled,
    carried,
  });

interface CiteCase {
  readonly label: string;
  readonly cites: readonly string[];
  readonly reason: CallDebriefDropReason;
}

interface TextCase {
  readonly label: string;
  readonly text: string;
  readonly reason: CallDebriefDropReason;
}

const annotationsOf = (value: CallDebriefWireGeneration, options?: ValidateOptions) =>
  Option.match(validate(value, options).debrief, {
    onNone: () => [],
    onSome: ({ annotations }) => annotations,
  });

describe("validateCallDebrief", () => {
  it("keeps a cited annotation and stores memory cites as mem_<memoryId>, memory first", () => {
    const result = validate(
      wire({ annotations: [annotation({ text: "  Up from $15 per seat quoted on Sep 2. " })] }),
    );

    expect(result.drops).toStrictEqual([]);
    expect(Option.getOrThrow(result.debrief)).toStrictEqual({
      schemaVersion: 1,
      lede: null,
      annotations: [
        {
          target: { _tag: "item", topic: 0, item: 0 },
          kind: "changed",
          text: "Up from $15 per seat quoted on Sep 2.",
          cites: ["mem_pricefact1", "s2"],
        },
      ],
      carried: [],
    });
  });

  it("targets next steps by index", () => {
    const [kept] = annotationsOf(
      wire({
        annotations: [
          annotation({
            ref: "n0",
            kind: "history",
            text: "First promised on Sep 2, due Sep 20.",
            cites: ["mem_2", "s4"],
          }),
        ],
      }),
    );

    expect(kept?.target).toStrictEqual({ _tag: "nextStep", index: 0 });
  });

  it.each<CiteCase>([
    { label: "an unknown memory alias", cites: ["mem_9"], reason: "unknown_cite" },
    { label: "a segment that was not shown", cites: ["mem_1", "s42"], reason: "unknown_cite" },
    { label: "a raw memory id", cites: ["mem_pricefact1"], reason: "unknown_cite" },
    { label: "only transcript segments", cites: ["s2"], reason: "no_memory_cite" },
    { label: "nothing", cites: [], reason: "missing_cite" },
  ])("drops a line citing $label", ({ cites, reason }) => {
    const result = validate(wire({ annotations: [annotation({ cites })] }));

    expect(result.debrief).toStrictEqual(Option.none());
    expect(result.drops).toStrictEqual([{ line: "annotation", index: 0, reason }]);
  });

  it.each(["t2.i0", "t0.i5", "n2", "topic 0", ""])("drops the invalid target %j", (ref) => {
    expect(validate(wire({ annotations: [annotation({ ref })] })).drops).toStrictEqual([
      { line: "annotation", index: 0, reason: "invalid_target" },
    ]);
  });

  it("drops a consistency line when the workspace has not turned the checks on", () => {
    const line = annotation({
      ref: "t1.i0",
      kind: "consistency",
      text: "Accel heard 3% monthly churn on Sep 10.",
      cites: ["s6", "mem_3"],
    });

    expect(validate(wire({ annotations: [line] })).drops).toStrictEqual([
      { line: "annotation", index: 0, reason: "consistency_unsupported" },
    ]);
    expect(annotationsOf(wire({ annotations: [line] }), { consistencyEnabled: true })).toHaveLength(
      1,
    );
  });

  it("drops a consistency line that cites no told-counterpart memory", () => {
    const line = annotation({ kind: "consistency", cites: ["s2", "mem_1"] });

    expect(
      validate(wire({ annotations: [line] }), { consistencyEnabled: true }).drops,
    ).toStrictEqual([{ line: "annotation", index: 0, reason: "consistency_unsupported" }]);
  });

  it.each<TextCase>([
    { label: "too long", text: "x".repeat(201), reason: "too_long" },
    { label: "empty once ids are removed", text: "[s2] (mem_1)", reason: "empty_text" },
    { label: "a judgment", text: "They seem worried about the price.", reason: "judgment" },
    { label: "a read of a mood", text: "Alex was frustrated by the delay.", reason: "judgment" },
  ])("drops an annotation whose text is $label", ({ text, reason }) => {
    expect(validate(wire({ annotations: [annotation({ text })] })).drops).toStrictEqual([
      { line: "annotation", index: 0, reason },
    ]);
  });

  it("keeps observations that count what was said", () => {
    const text = "They asked about the seat price three times, as on Sep 2.";

    expect(annotationsOf(wire({ annotations: [annotation({ text })] }))[0]?.text).toBe(text);
  });

  it("strips stray ids and em dashes from text", () => {
    const [kept] = annotationsOf(
      wire({
        annotations: [annotation({ text: "Up from $15 [s2, mem_1] — quoted on Sep 2 mem_1" })],
      }),
    );

    expect(kept?.text).toBe("Up from $15, quoted on Sep 2");
  });

  it("keeps the first line for a target and caps the list", () => {
    const repeated = validate(
      wire({ annotations: [annotation(), annotation({ kind: "history", text: "Raised twice." })] }),
    );

    expect(repeated.drops).toStrictEqual([
      { line: "annotation", index: 1, reason: "duplicate_target" },
    ]);
  });

  describe("one line per memory", () => {
    const onClaim = annotation({
      ref: "t0.i1",
      kind: "history",
      text: "Alex promised the SOC 2 report on Sep 2, due Sep 20.",
      cites: ["s3", "mem_2"],
    });
    const onStep = annotation({
      ref: "n0",
      kind: "history",
      text: "First promised on Sep 2 for Sep 20.",
      cites: ["mem_2", "s4"],
    });

    it("keeps the next step's line when an item line cites the same memory", () => {
      const result = validate(wire({ annotations: [onClaim, onStep] }));

      expect(
        Array.map(annotationsOf(wire({ annotations: [onClaim, onStep] })), ({ target }) => target),
      ).toStrictEqual([{ _tag: "nextStep", index: 0 }]);
      expect(result.drops).toStrictEqual([
        { line: "annotation", index: 0, reason: "duplicate_memory" },
      ]);
    });

    it("keeps the next step's line whichever comes first", () => {
      const result = validate(wire({ annotations: [onStep, onClaim] }));

      expect(Option.getOrThrow(result.debrief).annotations).toMatchObject([
        { target: { _tag: "nextStep", index: 0 }, cites: ["mem_soc2promise", "s4"] },
      ]);
      expect(result.drops).toStrictEqual([
        { line: "annotation", index: 1, reason: "duplicate_memory" },
      ]);
    });

    it("keeps the first of two item lines that cite the same memory", () => {
      const onFigure = annotation({ ref: "t0.i0", kind: "history", cites: ["s2", "mem_2"] });

      expect(validate(wire({ annotations: [onClaim, onFigure] })).drops).toStrictEqual([
        { line: "annotation", index: 1, reason: "duplicate_memory" },
      ]);
    });

    it("keeps lines whose memory cites differ even when they share segments", () => {
      const both = annotationsOf(
        wire({ annotations: [onClaim, { ...onStep, cites: ["s3", "mem_1", "mem_2"] }] }),
      );

      expect(both).toHaveLength(2);
    });
  });

  it("truncates extra valid cites without losing the memory cite", () => {
    const [kept] = annotationsOf(
      wire({ annotations: [annotation({ cites: ["s1", "s2", "s3", "s4", "s5", "mem_1"] })] }),
    );

    expect(kept?.cites).toStrictEqual(["mem_pricefact1", "s1", "s2", "s3"]);
  });

  it("keeps a cited lede of up to three sentences", () => {
    const text =
      "Northwind raised the seat price to $18. It was $15 on Sep 2. The SOC 2 report is late.";
    const result = validate(wire({ lede: { text, cites: ["mem_1", "mem_2", "s2"] } }));

    expect(Option.getOrThrow(result.debrief).lede).toStrictEqual({
      text,
      cites: ["mem_pricefact1", "mem_soc2promise", "s2"],
    });
  });

  it.each<TextCase & CiteCase>([
    {
      label: "four sentences",
      text: "One. Two. Three. Four.",
      cites: ["mem_1"],
      reason: "too_many_sentences",
    },
    {
      label: "no memory cite",
      text: "Northwind raised the price.",
      cites: ["s2"],
      reason: "no_memory_cite",
    },
    {
      label: "over 400 characters",
      text: `${"a".repeat(401)}.`,
      cites: ["mem_1"],
      reason: "too_long",
    },
  ])("drops a lede with $label", ({ text, cites, reason }) => {
    const result = validate(wire({ lede: { text, cites } }));

    expect(result.debrief).toStrictEqual(Option.none());
    expect(result.drops).toStrictEqual([{ line: "lede", index: 0, reason }]);
  });

  it("stores nothing when memory added no line and nothing is carried", () => {
    expect(validate(wire()).debrief).toStrictEqual(Option.none());
  });

  it("stores the carried ledger even when the model wrote nothing", () => {
    const debrief = Option.getOrThrow(validate(wire(), { carried: [CARRIED] }).debrief);

    expect(debrief).toStrictEqual({
      schemaVersion: 1,
      lede: null,
      annotations: [],
      carried: [CARRIED],
    });
  });

  it("caps the annotations at twenty", () => {
    const summary: CallSummary = {
      ...SUMMARY,
      topics: [
        {
          title: "Many",
          purpose: "decide",
          items: Array.makeBy(12, (index) => ({
            _tag: "agreement" as const,
            text: `Agreed ${index}`,
            cites: ["s1"],
          })),
        },
        {
          title: "More",
          purpose: "decide",
          items: Array.makeBy(12, (index) => ({
            _tag: "agreement" as const,
            text: `Agreed ${index + 12}`,
            cites: ["s1"],
          })),
        },
      ],
    };
    const result = validateCallDebrief({
      wire: wire({
        annotations: Array.makeBy(22, (index) =>
          annotation({
            ref: `t${Math.floor(index / 12)}.i${index % 12}`,
            kind: "history",
            cites: ["s2", `mem_${index + 1}`],
          }),
        ),
      }),
      summary,
      segmentSeqs: [1, 2],
      candidates: Array.makeBy(22, (index) =>
        candidate({ alias: `mem_${index + 1}`, memoryId: `memory${index}`, replacedBy: null }),
      ),
      consistencyEnabled: false,
      carried: [],
    });

    expect(Option.getOrThrow(result.debrief).annotations).toHaveLength(20);
    expect(Array.map(result.drops, ({ reason }) => reason)).toStrictEqual([
      "over_capacity",
      "over_capacity",
    ]);
  });
});
