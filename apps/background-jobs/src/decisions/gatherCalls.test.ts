import type { DecisionCallRow, DecisionCallSegment } from "./callTypes";
import { describe, expect, it } from "@effect/vitest";
import { CALL_SUMMARY_SCHEMA_VERSION, type CallSummary } from "@reintersect/calls";
import { PrismaService } from "@reintersect/database";
import { DecisionCallReferenceSchema } from "@reintersect/decisions";
import { Effect, Layer, Schema } from "effect";
import { vi } from "vitest";
import { loadDecisionCallReferences } from "./gatherCalls";

const REFERENCE_TIME = "2026-09-30T18:00:00.000Z";

const SUMMARY: CallSummary = {
  schemaVersion: CALL_SUMMARY_SCHEMA_VERSION,
  headline: "Review the launch date",
  overview: { text: "The team discussed Friday.", cites: ["s0"] },
  purposes: ["decide"],
  counterpart: null,
  nextSteps: [],
  topics: [
    {
      title: "Launch",
      purpose: "decide",
      items: [{ _tag: "agreement", text: "Friday was proposed.", cites: ["s0"] }],
    },
  ],
};

const OPTIONS = {
  connectedCircle: false,
  organizationId: "organization-1",
  postId: "post-1",
  teamId: "team-1",
  requestedByMemberId: "resolver-1",
  referenceTime: REFERENCE_TIME,
};

const call = (overrides: Partial<DecisionCallRow> = {}): DecisionCallRow => ({
  id: "call-1",
  postId: OPTIONS.postId,
  title: "Launch discussion",
  createdAt: new Date("2026-09-30T15:00:00.000Z"),
  startedAt: new Date("2026-09-30T16:00:00.000Z"),
  endedAt: new Date("2026-09-30T17:00:00.000Z"),
  timelineOriginMs: BigInt(Date.parse("2026-09-30T16:00:00.000Z")),
  transcriptVersion: 2,
  summaryTranscriptVersion: 2,
  summary: SUMMARY,
  processingStatus: "ready",
  processingFailure: null,
  degraded: false,
  degradedGapMinutes: null,
  team: { slug: "product" },
  _count: { offRecordPeriods: 0 },
  ...overrides,
});

const segment = (seq: number): DecisionCallSegment => ({
  id: `segment-${seq}`,
  seq,
  participantId: "participant-1",
  startMs: seq * 10_000,
  endMs: seq * 10_000 + 1000,
  text: `We discussed option ${seq}.`,
  participant: {
    kind: "member",
    guestName: null,
    memberId: "member-mira",
    personId: null,
    voiceIndex: null,
    voiceResolution: null,
    actor: null,
    person: null,
    member: { user: { name: "Mira Holt", firstName: "Mira", lastName: "Holt" } },
  },
});

interface SegmentRead {
  readonly where: {
    readonly callId: string;
    readonly transcriptVersion: number;
    readonly OR?: readonly { readonly seq: { readonly gte: number; readonly lte: number } }[];
  };
  readonly orderBy: readonly { readonly startMs?: "asc" | "desc"; readonly seq?: "asc" | "desc" }[];
  readonly take: number;
}

interface FixtureOptions {
  readonly calls?: readonly DecisionCallRow[];
  readonly segments?: readonly DecisionCallSegment[];
  readonly resolver?: { readonly userId: string } | null;
}

const fixture = ({
  calls = [call()],
  segments = [segment(0)],
  resolver = { userId: "user-1" },
}: FixtureOptions = {}) => {
  const findResolver = vi.fn(() => Effect.succeed(resolver));
  const findCalls = vi.fn(() => Effect.succeed(calls));
  const findSegments = vi.fn(({ where, orderBy, take }: SegmentRead) => {
    const eligible = segments.filter(
      ({ seq }) =>
        where.OR === undefined ||
        where.OR.some(({ seq: window }) => seq >= window.gte && seq <= window.lte),
    );
    const ordered = orderBy[0]?.startMs === "desc" ? [...eligible].reverse() : eligible;

    return Effect.succeed(ordered.slice(0, take));
  });

  return {
    findResolver,
    findCalls,
    findSegments,
    layer: Layer.succeed(PrismaService, {
      member: { findFirst: findResolver },
      call: { findMany: findCalls },
      callTranscriptSegment: { findMany: findSegments },
    } as never),
  };
};

describe("loadDecisionCallReferences", () => {
  it.effect(
    "scopes completed calls to the post, organization and active resolver, probing one beyond the cap",
    () => {
      const test = fixture({
        calls: [call({ id: "call-4" }), call({ id: "call-3" }), call({ id: "call-2" }), call()],
      });

      return Effect.gen(function* () {
        const gathered = yield* loadDecisionCallReferences(OPTIONS);

        expect(gathered.references.map(({ callId }) => callId)).toEqual([
          "call-4",
          "call-3",
          "call-2",
        ]);
        expect(gathered.omitted).toBe(true);
        expect(test.findResolver).toHaveBeenCalledWith({
          where: { id: "resolver-1", organizationId: "organization-1", deactivated: false },
          select: { userId: true },
        });
        expect(test.findCalls).toHaveBeenCalledWith(
          expect.objectContaining({
            where: {
              organizationId: "organization-1",
              postId: "post-1",
              teamId: "team-1",
              status: "ended",
              endedAt: { lte: new Date(REFERENCE_TIME) },
              recapDeletedAt: null,
              team: {
                orgId: "organization-1",
                teamMembers: {
                  some: {
                    disabled: false,
                    memberId: "resolver-1",
                    member: {
                      deactivated: false,
                      organizationId: "organization-1",
                      userId: "user-1",
                    },
                  },
                },
              },
            },
            orderBy: [{ endedAt: "desc" }, { id: "desc" }],
            take: 4,
          }),
        );
        expect(test.findSegments).toHaveBeenCalledTimes(3);
        expect(gathered.references[0]).toMatchObject({
          referenceId: "reintersect:call:call-4",
          identifier: "call:call-4",
          provider: "reintersect",
          objectKind: "call",
          transcriptVersion: 2,
          summaryContext: expect.stringContaining("Friday was proposed."),
          coverage: "complete",
          unavailableReason: null,
        });
        expect(gathered.references[0]?.parts[0]?.text).toBe(segment(0).text);
        expect(gathered.references[0]?.parts[0]?.text).not.toContain("Friday was proposed.");
      }).pipe(Effect.provide(test.layer));
    },
  );

  it.effect("reads only the summary, never the transcript, for a connected circle", () => {
    const test = fixture();

    return Effect.gen(function* () {
      const { references } = yield* loadDecisionCallReferences({
        ...OPTIONS,
        connectedCircle: true,
      });

      expect(test.findSegments).not.toHaveBeenCalled();
      expect(references[0]).toMatchObject({
        summaryContext: expect.stringContaining("Friday was proposed."),
        parts: [],
        coverage: "partial",
        omittedKinds: ["transcript"],
        unavailableReason: null,
      });
      expect(JSON.stringify(references)).not.toContain(segment(0).text);
    }).pipe(Effect.provide(test.layer));
  });

  it.effect("reads nothing when the resolver is absent or inactive", () => {
    const test = fixture({ resolver: null });

    return Effect.gen(function* () {
      expect(yield* loadDecisionCallReferences(OPTIONS)).toEqual({
        references: [],
        omitted: false,
      });
      expect(test.findCalls).not.toHaveBeenCalled();
      expect(test.findSegments).not.toHaveBeenCalled();
    }).pipe(Effect.provide(test.layer));
  });

  it.effect(
    "keeps processing and missing-transcript states explicit without reading unfinished transcripts",
    () =>
      Effect.forEach(
        [
          { processingStatus: "pending", processingFailure: null, reason: "pending" },
          { processingStatus: "transcribing", processingFailure: null, reason: "pending" },
          { processingStatus: "skipped", processingFailure: null, reason: "empty" },
          { processingStatus: "failed", processingFailure: "listener", reason: "provider_error" },
        ] as const,
        (state) => {
          const test = fixture({ calls: [call({ ...state, summary: null })] });

          return Effect.gen(function* () {
            const { references } = yield* loadDecisionCallReferences(OPTIONS);

            expect(references[0]).toMatchObject({
              parts: [],
              unavailableReason: state.reason,
              summaryContext: null,
            });
            expect(test.findSegments).not.toHaveBeenCalled();
          }).pipe(Effect.provide(test.layer));
        },
      ),
  );

  it.effect(
    "reads originals during summarizing or a failed summary and discards invalid or mismatched summaries",
    () =>
      Effect.forEach(
        [
          call({ processingStatus: "summarizing", summary: null }),
          call({ processingStatus: "failed", processingFailure: "summary", summary: null }),
          call({ summaryTranscriptVersion: 1 }),
          call({ summary: { invalid: true } as never }),
        ],
        (row) => {
          const test = fixture({ calls: [row] });

          return Effect.gen(function* () {
            const { references } = yield* loadDecisionCallReferences(OPTIONS);

            expect(references[0]).toMatchObject({
              summaryContext: null,
              unavailableReason: null,
              transcriptVersion: 2,
            });
            expect(references[0]?.parts).toHaveLength(1);
            expect(test.findSegments).toHaveBeenCalledWith(
              expect.objectContaining({ where: { callId: "call-1", transcriptVersion: 2 } }),
            );
          }).pipe(Effect.provide(test.layer));
        },
      ),
  );

  it.effect("bounds summary context separately from original transcript evidence", () => {
    const summary: CallSummary = {
      ...SUMMARY,
      topics: [
        {
          title: "Details",
          purpose: "review",
          items: Array.from({ length: 12 }, (_, index) => ({
            _tag: "point",
            text: `${index}: ${"a".repeat(390)}`,
            details: [],
            cites: ["s0"],
          })),
        },
      ],
    };
    const test = fixture({ calls: [call({ summary })] });

    return Effect.gen(function* () {
      const { references } = yield* loadDecisionCallReferences(OPTIONS);

      expect(references[0]?.summaryContext).toHaveLength(2000);
      expect(references[0]?.parts.map(({ text }) => text)).toEqual([segment(0).text]);
    }).pipe(Effect.provide(test.layer));
  });

  it.effect("keeps malformed stored transcript timing from failing the call reference decode", () =>
    Effect.forEach([true, false], (hasValidSegment) => {
      const malformed = { ...segment(0), startMs: 1000, endMs: 999 };
      const test = fixture({
        segments: hasValidSegment ? [malformed, segment(1)] : [malformed],
      });

      return Effect.gen(function* () {
        const { references } = yield* loadDecisionCallReferences(OPTIONS);
        const reference = yield* Schema.decodeUnknown(DecisionCallReferenceSchema)(references[0]);

        expect(reference.parts.map(({ partId }) => partId)).toEqual(
          hasValidSegment ? ["segment-1"] : [],
        );
        expect(reference.coverage).toBe("partial");
        expect(reference.omittedKinds).toEqual(["transcript"]);
        expect(reference.unavailableReason).toBe(hasValidSegment ? null : "provider_error");
      }).pipe(Effect.provide(test.layer));
    }),
  );

  it.effect("reports missing, degraded and off-record coverage", () =>
    Effect.forEach(
      [
        {
          row: call(),
          segments: [],
          expected: { unavailableReason: "empty", coverage: "complete", omittedKinds: [] },
        },
        {
          row: call({ degraded: true }),
          segments: [segment(0)],
          expected: { unavailableReason: null, coverage: "partial", omittedKinds: ["transcript"] },
        },
        {
          row: call({ degradedGapMinutes: 2 }),
          segments: [segment(0)],
          expected: { unavailableReason: null, coverage: "partial", omittedKinds: ["transcript"] },
        },
        {
          row: call({ _count: { offRecordPeriods: 1 } }),
          segments: [segment(0)],
          expected: { unavailableReason: null, coverage: "partial", omittedKinds: ["transcript"] },
        },
      ],
      ({ row, segments, expected }) => {
        const test = fixture({ calls: [row], segments });

        return Effect.gen(function* () {
          const { references } = yield* loadDecisionCallReferences(OPTIONS);

          expect(references[0]).toMatchObject(expected);
        }).pipe(Effect.provide(test.layer));
      },
    ),
  );

  it.effect("keeps a late correction outside the cited window with bounded database reads", () => {
    const segments = Array.from({ length: 1500 }, (_, seq) => ({
      ...segment(seq),
      text:
        seq === 1499 ? "Correction: Friday is off; revisit the date next week." : segment(seq).text,
    }));
    const summary: CallSummary = {
      ...SUMMARY,
      overview: {
        text: "The early proposal was Friday.",
        cites: Array.from({ length: 8 }, (_, index) => `s${500 + index * 20}`),
      },
    };
    const test = fixture({ calls: [call({ summary })], segments });

    return Effect.gen(function* () {
      const { references } = yield* loadDecisionCallReferences(OPTIONS);
      const [reference] = references;

      expect(reference).toMatchObject({ coverage: "partial", omittedKinds: ["transcript"] });
      expect(reference?.parts.at(-1)?.text).toBe(
        "Correction: Friday is off; revisit the date next week.",
      );
      expect(reference?.parts.length).toBeLessThanOrEqual(250);
      expect(test.findSegments).toHaveBeenCalledTimes(3);
      expect(
        test.findSegments.mock.calls.every(
          ([query]) =>
            query.take <= 1000 &&
            query.where.callId === "call-1" &&
            query.where.transcriptVersion === 2,
        ),
      ).toBe(true);
      const citedRead = test.findSegments.mock.calls.find(
        ([query]) => query.where.OR !== undefined,
      )?.[0];

      expect(citedRead?.where.OR).toHaveLength(8);
      expect(citedRead?.where.OR?.every(({ seq }) => seq.lte - seq.gte === 32)).toBe(true);
    }).pipe(Effect.provide(test.layer));
  });
});
