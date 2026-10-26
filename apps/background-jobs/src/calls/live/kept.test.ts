import type { MarkKeptOptions } from "@reintersect/agent-memory";
import type { EchoGateReads, OpenCommitmentsForOptions } from "./echoReads";
import type { LiveTranscriptSegment, OnLiveSegmentOptions } from "./types";
import { describe, expect, it } from "@effect/vitest";
import { AgentMemory } from "@reintersect/agent-memory";
import { PrismaService } from "@reintersect/database";
import { AnalyticsTestLayer, PosthogTest } from "@reintersect/effect/test";
import { Effect, Layer, Option, TestClock } from "effect";
import { vi } from "vitest";
import { SearchSyncScheduler } from "#services/searchSync";
import {
  detectCounterpartKept,
  detectKept,
  findKept,
  hasCounterpartKeptPhrase,
  hasKeptPhrase,
  recordKept,
} from "./kept";
import { contentWords, counterpartKeptOverlap, promiseDeed, stemWord } from "./keptWords";

const { settleCounterpartNudges } = vi.hoisted(() => ({ settleCounterpartNudges: vi.fn() }));

vi.mock("#activity/counterpartNudges", () => ({ settleCounterpartNudges }));

const PROMISE = { id: "mem_promise", text: "Bruno: Send the vendor contract to legal." };
const THEIR_PROMISE = {
  id: "mem_their_promise",
  text: "Alex (Northwind) will send the SOC 2 Type II report",
};
const REFERENCES_PROMISE = {
  id: "mem_references",
  text: "Alex Chen (Northwind) will send two reference customers, ideally European teams of a similar size",
};
const ORIGIN_MS = Date.parse("2026-09-24T10:00:00.000Z");
const NOW_MS = Date.parse("2026-09-24T10:05:00.000Z");

describe("hasKeptPhrase", () => {
  it("hears the fulfilment phrases as whole words, curly apostrophes included", () => {
    expect(hasKeptPhrase("I’ve sent it over")).toBe(true);
    expect(hasKeptPhrase("That's done now.")).toBe(true);
    expect(hasKeptPhrase("We merged it last night")).toBe(true);
    expect(hasKeptPhrase("It was reposted twice")).toBe(false);
    expect(hasKeptPhrase("I'll send it tomorrow")).toBe(false);
  });
});

describe("hasCounterpartKeptPhrase", () => {
  it("also hears a company speaking for itself, but never a promise restated", () => {
    expect(hasCounterpartKeptPhrase("We sent the SOC 2 report on Friday")).toBe(true);
    expect(hasCounterpartKeptPhrase("we’ve shared the pricing sheet")).toBe(true);
    expect(hasCounterpartKeptPhrase("I sent it this morning")).toBe(true);
    expect(hasCounterpartKeptPhrase("We'll send the SOC 2 report")).toBe(false);
    expect(hasKeptPhrase("We sent the SOC 2 report on Friday")).toBe(false);
  });
});

describe("promiseDeed", () => {
  it("drops the promiser from either promise shape", () => {
    expect(promiseDeed(THEIR_PROMISE.text)).toBe("send the SOC 2 Type II report");
    expect(promiseDeed("Alex (Northwind): Northwind legal to review the MSA")).toBe(
      "Northwind legal to review the MSA",
    );
    expect(promiseDeed("A guest will book the follow-up")).toBe("book the follow-up");
  });
});

describe("contentWords", () => {
  it("keeps the words that carry meaning, stemmed, without the kept verb", () => {
    expect(["send", "sent", "sending", "sends"].map(stemWord)).toStrictEqual([
      "send",
      "send",
      "send",
      "send",
    ]);
    expect(
      ["share", "shared", "sharing", "shipped", "customers", "references"].map(stemWord),
    ).toStrictEqual(["shar", "shar", "shar", "ship", "customer", "referenc"]);
    expect(
      [...contentWords("We sent you two reference customers yesterday.")].sort(),
    ).toStrictEqual(["customer", "referenc", "two"]);
  });
});

describe("counterpartKeptOverlap", () => {
  it("scores shared content words over the smaller side, never counting the promiser", () => {
    expect(
      counterpartKeptOverlap(REFERENCES_PROMISE.text, "We sent you two reference customers."),
    ).toStrictEqual({ coefficient: 1, shared: 3 });
    expect(
      counterpartKeptOverlap(REFERENCES_PROMISE.text, "Alex Chen from Northwind sent the invoice."),
    ).toStrictEqual({ coefficient: 0, shared: 0 });
  });
});

describe("detectKept", () => {
  it("matches the open commitment the speaker just closed", () => {
    expect(
      detectKept({
        commitments: [{ id: "mem_other", text: "Bruno: Book the offsite venue." }, PROMISE],
        text: "I've sent the vendor contract to legal already.",
      }),
    ).toStrictEqual(Option.some(PROMISE));
  });

  it("ignores a fulfilment phrase about something else and a promise restated", () => {
    expect(
      detectKept({ commitments: [PROMISE], text: "I've sent the invoices to finance." }),
    ).toStrictEqual(Option.none());
    expect(
      detectKept({ commitments: [PROMISE], text: "I'll send the vendor contract to legal." }),
    ).toStrictEqual(Option.none());
  });
});

describe("detectCounterpartKept", () => {
  it("matches their promise by the content words both sides share, without the promiser", () => {
    expect(
      detectCounterpartKept({
        commitments: [
          { id: "mem_their_other", text: "Alex (Northwind) will share pricing" },
          THEIR_PROMISE,
        ],
        text: "We sent the SOC 2 Type II report on Friday.",
      }),
    ).toStrictEqual(Option.some(THEIR_PROMISE));
    expect(
      detectCounterpartKept({
        commitments: [THEIR_PROMISE],
        text: "We sent the invoice to your finance team.",
      }),
    ).toStrictEqual(Option.none());
  });

  it("keeps a long promise when the guest names what they sent", () => {
    expect(
      detectCounterpartKept({
        commitments: [REFERENCES_PROMISE],
        text: "We sent you two reference customers.",
      }),
    ).toStrictEqual(Option.some(REFERENCES_PROMISE));
  });

  it("never keeps it for something else sent, or for only part of it", () => {
    expect(
      detectCounterpartKept({ commitments: [REFERENCES_PROMISE], text: "We sent the invoice." }),
    ).toStrictEqual(Option.none());
    expect(
      detectCounterpartKept({ commitments: [REFERENCES_PROMISE], text: "We sent one reference." }),
    ).toStrictEqual(Option.none());
  });
});

const SEGMENT: LiveTranscriptSegment = {
  id: "segment_9",
  seq: 9,
  participantIdentity: "member:mem_bruno",
  name: "Bruno",
  startMs: 65_000,
  endMs: 68_000,
  text: "I've sent the vendor contract to legal already.",
  final: true,
  participantId: "participant_bruno",
  listenSessionId: "listen_session_1",
  trackSid: "TR_bruno",
  transcriptVersion: 1,
};

const GUEST_SEGMENT: LiveTranscriptSegment = {
  ...SEGMENT,
  participantIdentity: "guest:participant_alex",
  participantId: "participant_alex",
  name: "Alex",
  text: "We sent the SOC 2 Type II report on Friday.",
};

const EXTERNAL_SEGMENT: LiveTranscriptSegment = {
  ...GUEST_SEGMENT,
  participantIdentity: "external:actor_dana",
  participantId: "participant_dana",
  name: "Dana Lee",
};

const AGENT_SEGMENT: LiveTranscriptSegment = {
  ...GUEST_SEGMENT,
  participantIdentity: "agent:agent_circle",
  participantId: "participant_agent",
  name: "Reintersect",
};

const eventFor = (segment: LiveTranscriptSegment) =>
  ({
    callId: "call_live_1",
    organizationId: "org_1",
    teamId: "team_1",
    postId: "post_live_1",
    teamSlug: "all-hands",
    transcriptVersion: 1,
    createdByMemberId: "mem_fabia",
    createdByUserId: "user_fabia",
    segment,
    window: [segment],
  }) satisfies OnLiveSegmentOptions;

const readsFor = (asked: Array<OpenCommitmentsForOptions>): EchoGateReads => ({
  memoryReach: () => Effect.dieMessage("unused"),
  confirmEntities: () => Effect.dieMessage("unused"),
  retrieveMemories: () => Effect.dieMessage("unused"),
  searchPastCalls: () => Effect.dieMessage("unused"),
  openCommitmentsFor: (options) =>
    Effect.sync(() => {
      asked.push(options);

      return [{ id: "mem_other", text: "Bruno: Book the offsite venue." }, PROMISE];
    }),
  newestProvenance: () => Effect.dieMessage("unused"),
  pastCallMinutes: () => Effect.dieMessage("unused"),
});

interface CounterpartReadsLog {
  readonly promiseReads: Array<unknown>;
  readonly registryReads?: Array<unknown>;
}

const GUEST_SPEAKER = {
  kind: "guest",
  guestName: "Alex Chen",
  guestEmail: null,
  invite: { email: "alex@northwind.com" },
  actor: null,
};

const EXTERNAL_SPEAKER = {
  kind: "external",
  guestName: "Dana Lee",
  guestEmail: null,
  invite: null,
  actor: {
    id: "actor_dana",
    displayName: "Dana Lee",
    externalWorkspaceName: "Rocicorp",
    externalUserId: "mem_dana",
    private: null,
    sourcePeer: { kind: "reintersect" },
  },
};

const DANA_MEMBER = { id: "mem_dana", user: { email: "Dana@Rocicorp.com" } };

const counterpartPrisma = (
  log: CounterpartReadsLog,
  speaker: object = GUEST_SPEAKER,
  members: ReadonlyArray<typeof DANA_MEMBER> = [],
) =>
  Layer.succeed(PrismaService, {
    callParticipant: {
      findUnique: () => Effect.succeed(speaker),
    },
    member: {
      findMany: () => Effect.succeed(members),
    },
    callCounterpart: {
      findMany: (args: unknown) =>
        Effect.sync(() => {
          log.registryReads?.push(args);

          return [{ normalizedName: "northwind" }];
        }),
    },
    agentMemory: {
      findMany: (args: unknown) =>
        Effect.sync(() => {
          log.promiseReads.push(args);

          return [THEIR_PROMISE];
        }),
    },
  } as never);

describe("findKept", () => {
  it.effect("hears the speaker close one of their own open commitments", () =>
    Effect.gen(function* () {
      const asked: Array<OpenCommitmentsForOptions> = [];
      const heard = yield* findKept({ event: eventFor(SEGMENT), reads: readsFor(asked) }).pipe(
        Effect.provide(counterpartPrisma({ promiseReads: [] })),
      );

      expect(heard).toStrictEqual(
        Option.some({ commitment: PROMISE, speakerMemberId: "mem_bruno" }),
      );
      expect(asked).toStrictEqual([
        { memberId: "mem_bruno", organizationId: "org_1", teamId: "team_1" },
      ]);
    }),
  );

  it.effect("never reads commitments without a kept phrase", () =>
    Effect.gen(function* () {
      const asked: Array<OpenCommitmentsForOptions> = [];
      const log = { promiseReads: [] };
      const promised = yield* findKept({
        event: eventFor({ ...SEGMENT, text: "I'll send the vendor contract to legal." }),
        reads: readsFor(asked),
      }).pipe(Effect.provide(counterpartPrisma(log)));
      const guestPromised = yield* findKept({
        event: eventFor({ ...GUEST_SEGMENT, text: "We'll send the SOC 2 report." }),
        reads: readsFor(asked),
      }).pipe(Effect.provide(counterpartPrisma(log)));

      expect(promised).toStrictEqual(Option.none());
      expect(guestPromised).toStrictEqual(Option.none());
      expect(asked).toStrictEqual([]);
      expect(log.promiseReads).toStrictEqual([]);
    }),
  );

  it.effect("never reads promises for the circle agent speaking", () =>
    Effect.gen(function* () {
      const asked: Array<OpenCommitmentsForOptions> = [];
      const log = { promiseReads: [] };
      const heard = yield* findKept({
        event: eventFor(AGENT_SEGMENT),
        reads: readsFor(asked),
      }).pipe(Effect.provide(counterpartPrisma(log)));

      expect(heard).toStrictEqual(Option.none());
      expect(asked).toStrictEqual([]);
      expect(log.promiseReads).toStrictEqual([]);
    }),
  );

  it.effect("hears a guest keep their company's open promise in this circle", () =>
    Effect.gen(function* () {
      const asked: Array<OpenCommitmentsForOptions> = [];
      const log = { promiseReads: [] as Array<unknown> };
      const heard = yield* findKept({
        event: eventFor(GUEST_SEGMENT),
        reads: readsFor(asked),
      }).pipe(Effect.provide(counterpartPrisma(log)));

      expect(heard).toStrictEqual(
        Option.some({ commitment: THEIR_PROMISE, speakerMemberId: null }),
      );
      expect(asked).toStrictEqual([]);
      expect(log.promiseReads).toStrictEqual([
        expect.objectContaining({
          where: expect.objectContaining({
            teamId: "team_1",
            tag: "counterpart_promise",
            keptAt: null,
            entities: { some: { normalizedName: { in: ["northwind", "alex chen"] } } },
            provenance: { none: { callId: "call_live_1" } },
          }),
        }),
      ]);
    }),
  );

  it.effect("hears a connected workspace's person keep their open promise in this circle", () =>
    Effect.gen(function* () {
      const asked: Array<OpenCommitmentsForOptions> = [];
      const log = { promiseReads: [] as Array<unknown>, registryReads: [] as Array<unknown> };
      const heard = yield* findKept({
        event: eventFor(EXTERNAL_SEGMENT),
        reads: readsFor(asked),
      }).pipe(Effect.provide(counterpartPrisma(log, EXTERNAL_SPEAKER)));

      expect(heard).toStrictEqual(
        Option.some({ commitment: THEIR_PROMISE, speakerMemberId: null }),
      );
      expect(asked).toStrictEqual([]);
      expect(log.registryReads).toStrictEqual([]);
      expect(log.promiseReads).toStrictEqual([
        expect.objectContaining({
          where: expect.objectContaining({
            organizationId: "org_1",
            scopeKind: "circle",
            teamId: "team_1",
            tag: "counterpart_promise",
            keptAt: null,
            entities: { some: { normalizedName: { in: ["rocicorp", "dana lee"] } } },
            provenance: { none: { callId: "call_live_1" } },
          }),
        }),
      ]);
    }),
  );

  it.effect("finds a connected workspace's person's company by their own email", () =>
    Effect.gen(function* () {
      const log = { promiseReads: [] as Array<unknown>, registryReads: [] as Array<unknown> };
      const heard = yield* findKept({
        event: eventFor(EXTERNAL_SEGMENT),
        reads: readsFor([]),
      }).pipe(Effect.provide(counterpartPrisma(log, EXTERNAL_SPEAKER, [DANA_MEMBER])));

      expect(heard).toStrictEqual(
        Option.some({ commitment: THEIR_PROMISE, speakerMemberId: null }),
      );
      expect(log.registryReads).toStrictEqual([
        {
          where: {
            teamId: "team_1",
            OR: [
              { contacts: { some: { email: "dana@rocicorp.com" } } },
              { domain: "rocicorp.com" },
            ],
          },
          select: { normalizedName: true },
        },
      ]);
      expect(log.promiseReads).toStrictEqual([
        expect.objectContaining({
          where: expect.objectContaining({
            entities: {
              some: { normalizedName: { in: ["northwind", "rocicorp", "dana lee"] } },
            },
          }),
        }),
      ]);
    }),
  );
});

interface RecordKeptLayerOptions {
  readonly marked: Array<MarkKeptOptions>;
  readonly synced: Array<string>;
  readonly tag: string | null;
}

const recordKeptLayer = ({ marked, synced, tag }: RecordKeptLayerOptions) =>
  Layer.mergeAll(
    Layer.succeed(PrismaService, {
      call: {
        findUniqueOrThrow: () =>
          Effect.succeed({
            createdAt: new Date(ORIGIN_MS - 60_000),
            startedAt: new Date(ORIGIN_MS),
            timelineOriginMs: BigInt(ORIGIN_MS),
            teamId: "team_1",
            createdBy: { id: "mem_fabia", userId: "user_fabia" },
          }),
      },
      agentMemory: { findUnique: () => Effect.succeed({ tag }) },
    } as never),
    Layer.succeed(AgentMemory, {
      markKept: (options: MarkKeptOptions) =>
        Effect.sync(() => {
          marked.push(options);

          return { memoryId: options.memoryId };
        }),
    } as never),
    Layer.succeed(SearchSyncScheduler, {
      scheduleMemorySync: (memoryId: string) =>
        Effect.sync(() => {
          synced.push(memoryId);
        }),
    } as never),
    AnalyticsTestLayer,
  );

describe("recordKept", () => {
  it.effect("marks the commitment kept with the spoken quote and resyncs it", () =>
    Effect.gen(function* () {
      const marked: Array<MarkKeptOptions> = [];
      const synced: Array<string> = [];

      yield* TestClock.setTime(NOW_MS);
      yield* Effect.gen(function* () {
        const posthog = yield* PosthogTest;

        yield* recordKept({
          callId: "call_live_1",
          memoryId: PROMISE.id,
          organizationId: "org_1",
          postId: "post_live_1",
          segment: {
            id: "segment_9",
            seq: 9,
            participantIdentity: "member:mem_bruno",
            name: "Bruno",
            startMs: 65_000,
            endMs: 68_000,
            text: "  I've sent the vendor contract to legal already.  ",
            final: true,
          },
          speakerMemberId: "mem_bruno",
          transcriptVersion: 1,
        });

        expect(yield* posthog.getCapturedEvents).toStrictEqual([]);
      }).pipe(Effect.provide(recordKeptLayer({ marked, synced, tag: null })));

      expect(marked).toStrictEqual([
        {
          keptAt: new Date(NOW_MS),
          memoryId: PROMISE.id,
          organizationId: "org_1",
          provenance: {
            source: {
              sourceKind: "call",
              callId: "call_live_1",
              postId: "post_live_1",
              transcriptVersion: 1,
              segment: { id: "segment_9", seq: 9, startMs: 65_000 },
            },
            authorMemberId: "mem_bruno",
            observedAt: new Date(ORIGIN_MS + 65_000),
            quote: "I've sent the vendor contract to legal already.",
          },
        },
      ]);
      expect(synced).toStrictEqual([PROMISE.id]);
    }),
  );

  it.effect("keeps a counterpart promise for the guest and captures it once, via the call", () =>
    Effect.gen(function* () {
      const marked: Array<MarkKeptOptions> = [];
      const synced: Array<string> = [];

      settleCounterpartNudges.mockReturnValue(Effect.void);
      yield* TestClock.setTime(NOW_MS);

      const events = yield* Effect.gen(function* () {
        const posthog = yield* PosthogTest;

        yield* recordKept({
          callId: "call_live_1",
          memoryId: THEIR_PROMISE.id,
          organizationId: "org_1",
          postId: "post_live_1",
          segment: {
            id: "segment_12",
            seq: 12,
            participantIdentity: "guest:participant_alex",
            name: "Alex",
            startMs: 90_000,
            endMs: 93_000,
            text: "We sent the SOC 2 Type II report on Friday.",
            final: true,
          },
          speakerMemberId: null,
          transcriptVersion: 1,
        });

        return yield* posthog.getCapturedEvents;
      }).pipe(Effect.provide(recordKeptLayer({ marked, synced, tag: "counterpart_promise" })));

      expect(marked).toStrictEqual([
        expect.objectContaining({
          memoryId: THEIR_PROMISE.id,
          provenance: expect.objectContaining({
            authorMemberId: null,
            quote: "We sent the SOC 2 Type II report on Friday.",
          }),
        }),
      ]);
      expect(synced).toStrictEqual([THEIR_PROMISE.id]);
      expect(settleCounterpartNudges).toHaveBeenCalledWith(
        expect.objectContaining({ memoryId: THEIR_PROMISE.id }),
      );
      expect(events.map(({ event, properties }) => ({ event, properties }))).toStrictEqual([
        {
          event: "counterpart_promise_kept",
          properties: expect.objectContaining({
            $insert_id: `counterpart-promise-kept-${THEIR_PROMISE.id}`,
            call_id: "call_live_1",
            via: "call",
          }),
        },
      ]);
    }),
  );
});
