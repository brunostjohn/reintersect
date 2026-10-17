import type { RetrievedMemory } from "@reintersect/agent-memory";
import type { CallHit } from "@reintersect/effect/services";
import type { EchoCitation, EchoGateReads, PastCallDetails } from "./echoReads";
import type { KeptMatch } from "./kept";
import type { RoomRelationship } from "./relationshipReads";
import type { LiveTranscriptSegment, OnLiveSegmentOptions } from "./types";
import { describe, expect, it } from "@effect/vitest";
import { callLiveTopicsKey } from "@reintersect/effect/calls";
import { getCallRecapPermalink } from "@reintersect/effect/schema";
import { RedisClientService } from "@reintersect/effect/services/redis";
import { appUrl } from "@reintersect/effect/utils";
import { Effect, Fiber, HashSet, Layer, Option, TestClock } from "effect";
import { decideEcho } from "./echoGate";

const CALL_ID = "call_live_1";
const PAST_CALL_ID = "call_past_1";
const ORGANIZATION_ID = "org_1";
const TEAM_ID = "team_1";
const DECIDED_AT = new Date("2026-09-03T15:02:00.000Z");

const CITATION: EchoCitation = {
  observedAt: DECIDED_AT,
  permalink: "https://app.example/circles/all-hands/conversation/post_1/call/call_old/summary",
  quote: "Let's move billing over in October.",
  sourceLabel: "Call · Kickoff · 1:05",
};

const liveSegment = (overrides: Partial<LiveTranscriptSegment> = {}): LiveTranscriptSegment => ({
  id: "segment_9",
  seq: 9,
  participantIdentity: "member:mem_fabia",
  name: "Fabia",
  startMs: 60_000,
  endMs: 64_000,
  text: "So billing moves to the platform circle, right, we said October for that?",
  final: true,
  participantId: "participant_fabia",
  listenSessionId: "listen_session_1",
  trackSid: "TR_fabia",
  transcriptVersion: 1,
  ...overrides,
});

const eventFor = (segment: LiveTranscriptSegment) =>
  ({
    callId: CALL_ID,
    organizationId: ORGANIZATION_ID,
    teamId: TEAM_ID,
    postId: "post_live_1",
    teamSlug: "all-hands",
    transcriptVersion: 1,
    createdByMemberId: "mem_bruno",
    createdByUserId: "user_bruno",
    segment,
    window: [segment],
  }) satisfies OnLiveSegmentOptions;

const memory = (overrides: Partial<RetrievedMemory>): RetrievedMemory => ({
  id: "mem_decision",
  text: "Billing moves to the platform circle in October.",
  kind: "decision",
  salience: "useful",
  entities: ["billing", "platform"],
  scope: { kind: "circle", organizationId: ORGANIZATION_ID, teamId: TEAM_ID },
  aboutMemberId: null,
  createdAt: DECIDED_AT,
  validUntil: null,
  dueAt: null,
  tag: null,
  score: 1,
  hop: 0,
  sources: [],
  ...overrides,
});

const PAST_CALL_HIT: CallHit = {
  callId: PAST_CALL_ID,
  date: 1_756_911_600_000,
  documentId: `callturn_${PAST_CALL_ID}_4`,
  kind: "turn",
  messageId: null,
  postId: "post_past_1",
  score: 0.8,
  segmentSeq: 4,
  snippet: "the billing migration needs the platform circle",
  speakerName: "Bruno",
  summaryKind: null,
  teamSlug: "all-hands",
  title: "Kickoff",
};

const PAST_CALL: PastCallDetails = {
  callId: PAST_CALL_ID,
  minutes: 4,
  postId: "post_past_1",
  startedAt: new Date("2026-09-03T15:00:00.000Z"),
  teamSlug: "all-hands",
  timeZone: "UTC",
  title: "Kickoff",
  aiGeneratedTitle: null,
};

const PROMISE: KeptMatch = {
  commitment: { id: "mem_promise", text: "Bruno: Send the vendor contract to legal." },
  speakerMemberId: "mem_bruno",
};

const BRUNO_SEGMENT = liveSegment({
  participantIdentity: "member:mem_bruno",
  name: "Bruno",
  text: "I've sent the vendor contract to legal already.",
});

interface ReadCalls {
  memories: number;
}

const readsWith = (overrides: Partial<EchoGateReads>, calls?: ReadCalls): EchoGateReads => ({
  memoryReach: () => Effect.succeed({ connected: false, publicScopes: [] }),
  confirmEntities: () => Effect.succeed(["billing", "platform"]),
  retrieveMemories: () =>
    Effect.sync(() => {
      if (calls !== undefined) calls.memories += 1;

      return [];
    }),
  searchPastCalls: () => Effect.succeed([]),
  openCommitmentsFor: () => Effect.succeed([]),
  newestProvenance: () => Effect.succeed(Option.some(CITATION)),
  pastCallMinutes: () => Effect.succeed(Option.none()),
  ...overrides,
});

const storedTopics = (stored: string | undefined) =>
  Layer.succeed(RedisClientService, {
    get: (key: string) =>
      Effect.succeed(key === callLiveTopicsKey(CALL_ID) ? (stored ?? null) : null),
  } as never);

interface DecideOptions {
  readonly alreadyEchoed?: HashSet.HashSet<string>;
  readonly kept?: KeptMatch;
  readonly segment?: LiveTranscriptSegment;
  readonly room?: RoomRelationship;
  readonly topics?: string;
}

const decide = (
  reads: EchoGateReads,
  {
    alreadyEchoed = HashSet.empty(),
    kept,
    segment = liveSegment(),
    room,
    topics,
  }: DecideOptions = {},
) =>
  decideEcho({
    alreadyEchoed,
    event: eventFor(segment),
    kept: Effect.succeed(Option.fromNullable(kept)),
    reads,
    room: Effect.succeed(Option.fromNullable(room)),
  }).pipe(Effect.provide(storedTopics(topics)));

const PLATFORM_FEE_ROOM: RoomRelationship = {
  consistency: false,
  told: [],
  figures: [
    {
      memoryId: "mem_platform_fee",
      text: "Northwind said platform fee is $400 per month",
      company: "Northwind",
      person: "Alex Kim",
      label: "Platform fee",
      citation: CITATION,
    },
  ],
};

describe("decideEcho", () => {
  it.effect("echoes the decision memory has on what the room is saying", () =>
    Effect.gen(function* () {
      const decided = yield* decide(
        readsWith({ retrieveMemories: () => Effect.succeed([memory({})]) }),
      );
      expect(Option.getOrThrow(decided)).toStrictEqual({
        id: `${CALL_ID}_decision_mem_decision`,
        kind: "decision",
        text: "Billing moves to the platform circle in October.",
        observedAt: DECIDED_AT,
        permalink: CITATION.permalink,
        quote: CITATION.quote,
        sourceLabel: CITATION.sourceLabel,
        memberId: null,
        action: null,
        atMs: null,
      });
    }),
  );

  it.effect("brings back what a company in the room quoted before a decision memory", () =>
    Effect.gen(function* () {
      const decided = yield* decide(
        readsWith({ retrieveMemories: () => Effect.succeed([memory({})]) }),
        { room: PLATFORM_FEE_ROOM },
      );

      expect(Option.getOrThrow(decided)).toMatchObject({
        id: `${CALL_ID}_figure_mem_platform_fee`,
        kind: "figure",
        text: "Alex quoted $400 per month",
        observedAt: DECIDED_AT,
      });
    }),
  );

  it.effect("never echoes a note left for someone in a call", () =>
    Effect.gen(function* () {
      const decided = yield* decide(
        readsWith({
          retrieveMemories: () =>
            Effect.succeed([
              memory({
                id: "mem_call_note",
                kind: "work_state",
                tag: "call_note",
                aboutMemberId: "mem_fabia",
                text: "Note for Fabia from Bruno: billing moves to the platform circle in October.",
              }),
            ]),
        }),
      );

      expect(decided).toStrictEqual(Option.none());
    }),
  );

  it.effect("echoes an open commitment without its owner prefix and never twice", () =>
    Effect.gen(function* () {
      const reads = readsWith({
        retrieveMemories: () =>
          Effect.succeed([
            memory({
              id: "mem_commitment",
              kind: "commitment",
              text: "Fabia: Draft the billing plan for the platform circle.",
            }),
          ]),
      });

      const decided = yield* decide(reads);
      const repeated = yield* decide(reads, {
        alreadyEchoed: HashSet.make(`${CALL_ID}_commitment_mem_commitment`),
      });

      expect(Option.map(decided, ({ kind, text }) => [kind, text])).toStrictEqual(
        Option.some(["commitment", "Draft the billing plan for the platform circle."]),
      );
      expect(repeated).toStrictEqual(Option.none());
    }),
  );

  it.effect("echoes an earlier call with the minutes spent and its date", () =>
    Effect.gen(function* () {
      const asked: Array<ReadonlyArray<string>> = [];
      const decided = yield* decide(
        readsWith({
          searchPastCalls: () => Effect.succeed([PAST_CALL_HIT]),
          pastCallMinutes: ({ entities }) =>
            Effect.sync(() => {
              asked.push(entities);

              return Option.some(PAST_CALL);
            }),
        }),
      );
      expect(asked).toStrictEqual([["billing", "platform"]]);
      expect(Option.getOrThrow(decided)).toStrictEqual({
        id: `${CALL_ID}_pastCall_${PAST_CALL_ID}`,
        kind: "pastCall",
        text: "You spent 4 minutes on this on Sep 3's call",
        quote: "the billing migration needs the platform circle",
        permalink: getCallRecapPermalink({
          origin: appUrl,
          callId: PAST_CALL_ID,
          postId: "post_past_1",
          teamSlug: "all-hands",
          pane: "transcript",
          segment: 4,
          source: "citation",
        }),
        observedAt: PAST_CALL.startedAt,
        sourceLabel: "Call · Kickoff",
        memberId: null,
        action: null,
        atMs: null,
      });
    }),
  );

  it.effect("ranks a kept promise above everything else", () =>
    Effect.gen(function* () {
      const decided = yield* decide(
        readsWith({
          retrieveMemories: () => Effect.succeed([memory({})]),
          searchPastCalls: () => Effect.succeed([PAST_CALL_HIT]),
        }),
        { kept: PROMISE, segment: BRUNO_SEGMENT },
      );

      expect(Option.getOrThrow(decided)).toStrictEqual({
        id: `${CALL_ID}_kept_mem_promise`,
        kind: "kept",
        text: "Send the vendor contract to legal.",
        observedAt: DECIDED_AT,
        permalink: CITATION.permalink,
        quote: CITATION.quote,
        sourceLabel: CITATION.sourceLabel,
        memberId: null,
        action: null,
        atMs: null,
      });
    }),
  );

  it.effect("shows nothing for a kept promise it cannot cite", () =>
    Effect.gen(function* () {
      const decided = yield* decide(
        readsWith({
          retrieveMemories: () => Effect.succeed([memory({})]),
          newestProvenance: ({ memoryId }) =>
            Effect.succeed(memoryId === "mem_promise" ? Option.none() : Option.some(CITATION)),
        }),
        { kept: PROMISE, segment: BRUNO_SEGMENT },
      );

      expect(decided).toStrictEqual(Option.none());
    }),
  );

  it.effect("falls back to memory when the kept promise was already echoed", () =>
    Effect.gen(function* () {
      const decided = yield* decide(
        readsWith({ retrieveMemories: () => Effect.succeed([memory({})]) }),
        { alreadyEchoed: HashSet.make(`${CALL_ID}_kept_mem_promise`), kept: PROMISE },
      );

      expect(Option.map(decided, ({ id }) => id)).toStrictEqual(
        Option.some(`${CALL_ID}_decision_mem_decision`),
      );
    }),
  );

  it.effect("stays quiet when the overlap is weak", () =>
    Effect.gen(function* () {
      const decided = yield* decide(
        readsWith({
          confirmEntities: () => Effect.succeed(["billing", "platform", "october", "stripe"]),
          retrieveMemories: () =>
            Effect.succeed([
              memory({ entities: ["billing"], text: "Billing invoices go out on the first." }),
            ]),
          searchPastCalls: () => Effect.succeed([{ ...PAST_CALL_HIT, score: 0.3 }]),
          pastCallMinutes: () => Effect.succeed(Option.some(PAST_CALL)),
        }),
      );

      expect(decided).toStrictEqual(Option.none());
    }),
  );

  it.effect("stays quiet without a confirmed entity and never searches memory", () =>
    Effect.gen(function* () {
      const calls: ReadCalls = { memories: 0 };
      const decided = yield* decide(
        readsWith({ confirmEntities: () => Effect.succeed([]) }, calls),
      );

      expect(decided).toStrictEqual(Option.none());
      expect(calls.memories).toBe(0);
    }),
  );

  it.effect("echoes a memory the room covers however many other names it says", () =>
    Effect.gen(function* () {
      const decided = yield* decide(
        readsWith({
          confirmEntities: () =>
            Effect.succeed([
              "billing",
              "platform",
              "bruno",
              "bruno st john",
              "fabia",
              "stripe",
              "october",
              "launch",
            ]),
          retrieveMemories: () => Effect.succeed([memory({})]),
        }),
      );

      expect(Option.map(decided, ({ id }) => id)).toStrictEqual(
        Option.some(`${CALL_ID}_decision_mem_decision`),
      );
    }),
  );

  it.effect("stays quiet when only the names match and the memory says something else", () =>
    Effect.gen(function* () {
      const decided = yield* decide(
        readsWith({
          retrieveMemories: () =>
            Effect.succeed([memory({ text: "Platform billing invoices go out on the first." })]),
        }),
        {
          segment: liveSegment({ text: "Billing and platform are both on the agenda next week." }),
        },
      );

      expect(decided).toStrictEqual(Option.none());
    }),
  );

  it.effect("stays quiet when a person's name and filler words are all the room shares", () =>
    Effect.gen(function* () {
      const decided = yield* decide(
        readsWith({
          confirmEntities: () => Effect.succeed(["austin", "austin powers"]),
          retrieveMemories: () =>
            Effect.succeed([
              memory({
                entities: ["austin powers"],
                text: "Austin Powers said the native context menu should be shown while editing posts.",
              }),
            ]),
        }),
        {
          segment: liveSegment({ text: "We should leave a note for Austin. Read the whole post." }),
        },
      );

      expect(decided).toStrictEqual(Option.none());
    }),
  );

  it.effect("leaves out an earlier call the room spent under two minutes on", () =>
    Effect.gen(function* () {
      const decided = yield* decide(
        readsWith({
          searchPastCalls: () => Effect.succeed([PAST_CALL_HIT]),
          pastCallMinutes: () => Effect.succeed(Option.some({ ...PAST_CALL, minutes: 1 })),
        }),
      );

      expect(decided).toStrictEqual(Option.none());
    }),
  );

  it.effect("searches on the first ten distinct words of the names and topics it heard", () =>
    Effect.gen(function* () {
      const queries: Array<string> = [];
      const topics = JSON.stringify({
        revision: 1,
        topics: ["Platform billing migration plan", "Q4 hiring plan for the platform team"],
        atMs: 58_000,
      });

      yield* decide(
        readsWith({
          confirmEntities: () => Effect.succeed(["billing", "platform circle"]),
          retrieveMemories: ({ query }) =>
            Effect.sync(() => {
              queries.push(query);

              return [];
            }),
        }),
        { topics },
      );

      expect(queries).toStrictEqual([
        "billing platform circle migration plan q4 hiring for the team",
      ]);
    }),
  );

  it.effect("confirms only the names the room and its topics said, then searches on them", () =>
    Effect.gen(function* () {
      const confirmedTexts: Array<string> = [];
      const queries: Array<string> = [];
      const topics = JSON.stringify({
        revision: 3,
        topics: ["R&D grant sign-off", "Q4 hiring plan"],
        atMs: 58_000,
      });

      yield* decide(
        readsWith({
          confirmEntities: ({ nameForms, text }) =>
            Effect.sync(() => {
              confirmedTexts.push(`${nameForms}:${text}`);

              return ["R&D grant"];
            }),
          retrieveMemories: ({ query }) =>
            Effect.sync(() => {
              queries.push(query);

              return [];
            }),
          searchPastCalls: ({ query }) =>
            Effect.sync(() => {
              queries.push(query);

              return [];
            }),
        }),
        { topics },
      );

      const heard = `${liveSegment().text}. R&D grant sign-off. Q4 hiring plan`;
      const searched = "r&d grant sign-off q4 hiring plan";

      expect(confirmedTexts).toStrictEqual([`people:${heard}`]);
      expect(queries).toStrictEqual([searched, searched]);
    }),
  );

  it.effect("listens to the room alone when no readable topics are stored", () =>
    Effect.gen(function* () {
      const confirmedTexts: Array<string> = [];
      const reads = readsWith({
        confirmEntities: ({ text }) =>
          Effect.sync(() => {
            confirmedTexts.push(text);

            return [];
          }),
      });

      yield* decide(reads);
      yield* decide(reads, { topics: "not json" });
      yield* decide(reads, { topics: JSON.stringify({ topics: ["R&D grant sign-off"] }) });

      const spoken = liveSegment().text;

      expect(confirmedTexts).toStrictEqual([spoken, spoken, spoken]);
    }),
  );

  it.effect("gives up when the reads outlast the budget", () =>
    Effect.gen(function* () {
      const fiber = yield* Effect.fork(decide(readsWith({ retrieveMemories: () => Effect.never })));

      yield* TestClock.adjust("401 millis");

      expect(yield* Fiber.join(fiber)).toStrictEqual(Option.none());
    }),
  );

  it.effect("gives up when hearing a kept promise outlasts the budget", () =>
    Effect.gen(function* () {
      const fiber = yield* Effect.fork(
        decideEcho({
          alreadyEchoed: HashSet.empty(),
          event: eventFor(BRUNO_SEGMENT),
          kept: Effect.never,
          reads: readsWith({ retrieveMemories: () => Effect.succeed([memory({})]) }),
        }).pipe(Effect.provide(storedTopics(undefined))),
      );

      yield* TestClock.adjust("401 millis");

      expect(yield* Fiber.join(fiber)).toStrictEqual(Option.none());
    }),
  );
});
