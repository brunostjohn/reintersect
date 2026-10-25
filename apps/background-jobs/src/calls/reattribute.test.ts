import type { CallSummary } from "@reintersect/calls";
import { describe, expect, it } from "@effect/vitest";
import { AgentMemory } from "@reintersect/agent-memory";
import { CALL_SUMMARY_SCHEMA_VERSION } from "@reintersect/calls";
import {
  ALL_HANDS_TEAM_ID,
  BRUNO_MEMBER_ID,
  FABIA_MEMBER_ID,
  PrismaService,
  REINTERSECT_ORG_ID,
} from "@reintersect/database";
import { MeilisearchTestLayer } from "@reintersect/effect/test";
import { Duration, Effect, Layer } from "effect";
import { CallTestLayer, seedCall, seedListenSession, seedSegments } from "#calls/callTestFixtures";
import { SUMMARY_REFRESH_QUIET } from "#calls/summaryRefresh";
import { StructuringSchedulingLive } from "#circleChat/jobs/scheduler";
import { DmExtrasSchedulingLive } from "#dmExtras/schedulingLive";
import { BackgroundJobsTest, BackgroundJobsTestLayer } from "#testFixtures/backgroundJobs";
import { CallSchedulingTest } from "#testFixtures/callScheduling";
import { reattributeCall } from "./reattribute.ts";

const TestLayer = Layer.mergeAll(
  AgentMemory.DefaultWithoutDependencies,
  StructuringSchedulingLive,
  DmExtrasSchedulingLive,
).pipe(
  Layer.provideMerge(Layer.mergeAll(CallTestLayer, MeilisearchTestLayer, BackgroundJobsTestLayer)),
);

const PERSONS = ["dana", "erin", "fiona"] as const;

type PersonName = (typeof PERSONS)[number];

const personId = (name: PersonName) => `person-${name}`;

const seedRelabeledRoom = Effect.fn("test.seedRelabeledRoom")(function* (callId: string) {
  const db = yield* PrismaService;

  yield* seedCall({ callId, transcriptVersion: 1 });
  yield* db.call.update({
    where: { id: callId },
    data: { summaryTranscriptVersion: 1, speakerRevision: 1 },
  });
  yield* Effect.forEach(
    PERSONS,
    (name) =>
      db.person.create({
        data: {
          id: personId(name),
          organizationId: REINTERSECT_ORG_ID,
          kind: "external",
          name,
          normalizedName: name,
        },
      }),
    { discard: true },
  );

  const voices = yield* Effect.forEach(["erin", "dana"] as const, (name, voiceIndex) =>
    db.callParticipant.create({
      data: {
        callId,
        kind: "voice",
        identity: `voice:${callId}-member:${voiceIndex}`,
        deviceParticipantId: `${callId}-member`,
        voiceIndex,
        voiceResolution: "labeled",
        personId: personId(name),
      },
      select: { id: true },
    }),
  );
  const session = yield* seedListenSession({
    callId,
    startedAt: new Date("2026-09-22T10:00:00.000Z"),
  });

  yield* Effect.forEach(
    voices,
    ({ id }, index) =>
      seedSegments({
        callId,
        listenSessionId: session.id,
        transcriptVersion: 1,
        participantId: id,
        trackSid: "TR_room",
        lines: [{ startMs: index * 5000, endMs: index * 5000 + 4000, text: "I'll send it over." }],
      }),
    { discard: true },
  );
});

const OUTSIDERS = ["sam", "priya", "quinn"] as const;

type Outsider = (typeof OUTSIDERS)[number];

const outsider = (name: Outsider) => `person-${name}`;

const ASKED_SINCE = new Date("2026-09-22T10:00:00.000Z");

const ASK_WHY = "Send the quote by Friday";

const seedAskedVoice = Effect.fn("test.seedAskedVoice")(function* (callId: string) {
  const db = yield* PrismaService;

  yield* seedCall({ callId, transcriptVersion: 1 });
  yield* db.call.update({
    where: { id: callId },
    data: { summaryTranscriptVersion: 1, speakerRevision: 1 },
  });
  yield* Effect.forEach(
    OUTSIDERS,
    (name) =>
      db.person.create({
        data: {
          id: outsider(name),
          organizationId: REINTERSECT_ORG_ID,
          kind: "external",
          name,
          normalizedName: name,
        },
      }),
    { discard: true },
  );

  const voice = yield* db.callParticipant.create({
    data: {
      callId,
      kind: "voice",
      identity: `voice:${callId}-member:0`,
      deviceParticipantId: `${callId}-member`,
      voiceIndex: 0,
      voiceResolution: "labeled",
      personId: outsider("sam"),
    },
    select: { id: true },
  });
  const session = yield* seedListenSession({ callId, startedAt: ASKED_SINCE });

  yield* seedSegments({
    callId,
    listenSessionId: session.id,
    transcriptVersion: 1,
    participantId: `${callId}-fabia`,
    trackSid: "TR_fabia",
    lines: [{ startMs: 0, endMs: 4000, text: "Sam, can you send the quote by Friday?" }],
  });
  yield* db.callLiveItem.create({
    data: {
      id: `${callId}_ask_0_${outsider("sam")}`,
      callId,
      kind: "ask",
      text: ASK_WHY,
      quote: "Sam, can you send the quote by Friday?",
      speakerParticipantId: `${callId}-fabia`,
      addresseePersonId: outsider("sam"),
      addresseeParticipantId: voice.id,
      transcriptVersion: 1,
      segmentSeq: 0,
      atMs: 0,
    },
  });
  yield* db.conversationCard.create({
    data: { id: `${callId}-post`, teamId: ALL_HANDS_TEAM_ID, titleText: "Acme quote" },
  });

  const wait = yield* db.conversationExternalWait.create({
    data: {
      organizationId: REINTERSECT_ORG_ID,
      teamId: ALL_HANDS_TEAM_ID,
      postId: `${callId}-post`,
      personId: outsider("sam"),
      since: ASKED_SINCE,
      why: ASK_WHY,
      source: "call",
      sourceRef: `${callId}:0`,
    },
    select: { id: true },
  });

  return { voiceId: voice.id, waitId: wait.id };
});

interface RelabelOptions {
  readonly callId: string;
  readonly voiceId: string;
  readonly personId: string;
  readonly memberId?: string;
  readonly voiceResolution?: "auto" | "confirmed" | "labeled";
  readonly speakerRevision: number;
}

const relabelAndReattribute = Effect.fn("test.relabelAndReattribute")(function* ({
  callId,
  voiceId,
  personId: labeled,
  memberId,
  voiceResolution = "labeled",
  speakerRevision,
}: RelabelOptions) {
  const db = yield* PrismaService;

  yield* db.callParticipant.update({
    where: { id: voiceId },
    data: { personId: labeled, memberId: memberId ?? null, voiceResolution },
  });
  yield* db.call.update({ where: { id: callId }, data: { speakerRevision } });
  yield* reattributeCall({ callId, speakerRevision });
});

const waitsOn = (sourceRef: string) =>
  Effect.flatMap(PrismaService, (db) =>
    db.conversationExternalWait.findMany({
      where: { sourceRef },
      orderBy: { createdAt: "asc" },
      select: {
        id: true,
        personId: true,
        postId: true,
        since: true,
        why: true,
        sourceRef: true,
        resolvedAt: true,
      },
    }),
  );

const TOPIC_SUMMARY: CallSummary = {
  schemaVersion: CALL_SUMMARY_SCHEMA_VERSION,
  headline: "Acme quote",
  overview: { text: "The quote is owed by Friday.", cites: ["s0"] },
  purposes: ["sync"],
  counterpart: { name: "Acme" },
  nextSteps: [],
  topics: [
    {
      title: "Acme quote",
      purpose: "sync",
      items: [{ _tag: "point", text: "The quote is owed by Friday.", details: [], cites: ["s0"] }],
    },
  ],
};

const fileTopics = Effect.fn("test.fileTopics")(function* (callId: string) {
  const db = yield* PrismaService;

  yield* db.call.update({ where: { id: callId }, data: { summary: TOPIC_SUMMARY } });
  yield* db.teamMessageBoardPostEvent.create({
    data: {
      id: `${callId}-topic-0`,
      rootPostId: `${callId}-post`,
      sortPath: `${callId}-topic-0`,
      kind: "callTopic",
      callId,
      callTopicIndex: 0,
    },
  });
});

const memberPerson = Effect.flatMap(PrismaService, (db) =>
  db.person.create({
    data: {
      organizationId: REINTERSECT_ORG_ID,
      kind: "member",
      memberId: BRUNO_MEMBER_ID,
      name: "Bruno St John",
      normalizedName: "bruno st john",
    },
    select: { id: true },
  }),
);

const fabiaPerson = Effect.flatMap(PrismaService, (db) =>
  db.person.create({
    data: {
      organizationId: REINTERSECT_ORG_ID,
      kind: "member",
      memberId: FABIA_MEMBER_ID,
      name: "Fabia Becaus",
      normalizedName: "fabia becaus",
    },
    select: { id: true },
  }),
);

const seedGuessedBruno = Effect.fn("test.seedGuessedBruno")(function* (callId: string) {
  const db = yield* PrismaService;

  yield* seedCall({ callId, processingStatus: "ready", transcriptVersion: 1 });

  const bruno = yield* memberPerson;
  const voice = yield* db.callParticipant.create({
    data: {
      callId,
      kind: "voice",
      identity: `voice:${callId}-member:0`,
      deviceParticipantId: `${callId}-member`,
      voiceIndex: 0,
      voiceResolution: "auto",
      personId: bruno.id,
      memberId: BRUNO_MEMBER_ID,
    },
    select: { id: true },
  });

  yield* db.call.update({
    where: { id: callId },
    data: {
      summaryTranscriptVersion: 1,
      speakerRevision: 1,
      recapShareToken: callId.padEnd(43, "x"),
      summary: {
        ...TOPIC_SUMMARY,
        handles: {
          m1: [`${callId}-member`, voice.id],
          m2: [`${callId}-fabia`],
          g1: [`${callId}-guest`],
        },
        handleCredits: {
          m1: [BRUNO_MEMBER_ID],
          m2: [FABIA_MEMBER_ID],
          g1: [`${callId}-guest`],
        },
      },
    },
  });

  return { voiceId: voice.id, brunoPersonId: bruno.id };
});

const RERUN_JOBS = ["mirror-call-memory", "extract-call-memories", "extract-call-promises"];

const QUIET_MS = Duration.toMillis(SUMMARY_REFRESH_QUIET);

const debouncedRefresh = (callId: string) => ({
  jobId: "summarize-call",
  payload: { callId, mode: "refresh" },
  idempotencyKey: undefined,
  options: expect.objectContaining({
    delay: QUIET_MS,
    deduplication: { id: `refresh:${callId}`, ttl: QUIET_MS - 1000, extend: true, replace: true },
  }),
});

const outsidePerson = (name: string) =>
  Effect.flatMap(PrismaService, (db) =>
    db.person.create({
      data: {
        organizationId: REINTERSECT_ORG_ID,
        kind: "external",
        name,
        normalizedName: name.toLowerCase(),
      },
      select: { id: true },
    }),
  );

const summaryJobs = Effect.flatMap(
  BackgroundJobsTest,
  ({ getScheduledJobs }) => getScheduledJobs,
).pipe(
  Effect.map((jobs) =>
    jobs.filter(({ jobId }) => jobId === "summarize-call" || RERUN_JOBS.includes(jobId)),
  ),
);

const askAddressee = (callId: string) =>
  Effect.flatMap(PrismaService, (db) =>
    db.callLiveItem.findFirstOrThrow({
      where: { callId, kind: "ask" },
      select: { addresseeMemberId: true, addresseePersonId: true, addresseeParticipantId: true },
    }),
  );

describe("reattributeCall", () => {
  it.effect("withdraws an open person promise whose cited line is now someone else's", () =>
    Effect.gen(function* () {
      const db = yield* PrismaService;

      yield* seedRelabeledRoom("reattr-promise");

      const promise = (seq: number) =>
        db.personPromise.create({
          data: {
            organizationId: REINTERSECT_ORG_ID,
            personId: personId("dana"),
            text: "Send the security questionnaire",
            source: "call",
            sourceKey: `call:reattr-promise:${seq}`,
            callId: "reattr-promise",
          },
          select: { id: true },
        });
      const relabeled = yield* promise(0);
      const kept = yield* promise(1);

      yield* reattributeCall({ callId: "reattr-promise", speakerRevision: 1 });

      expect(yield* db.personPromise.count({ where: { id: relabeled.id } })).toBe(0);
      expect(yield* db.personPromise.count({ where: { id: kept.id } })).toBe(1);
    }).pipe(Effect.provide(TestLayer)),
  );

  it.effect("withdraws an open wait on someone no longer on the call or asking themself", () =>
    Effect.gen(function* () {
      const db = yield* PrismaService;

      yield* seedRelabeledRoom("reattr-wait");
      yield* db.conversationCard.create({
        data: { id: "reattr-wait-post", teamId: ALL_HANDS_TEAM_ID, titleText: "Security review" },
      });

      const wait = (name: PersonName) =>
        db.conversationExternalWait.create({
          data: {
            organizationId: REINTERSECT_ORG_ID,
            teamId: ALL_HANDS_TEAM_ID,
            postId: "reattr-wait-post",
            personId: personId(name),
            since: new Date("2026-09-22T10:00:00.000Z"),
            why: "Send the security questionnaire",
            source: "call",
            sourceRef: "reattr-wait:0",
          },
          select: { id: true },
        });
      const asked = yield* wait("dana");
      const selfAsked = yield* wait("erin");
      const gone = yield* wait("fiona");

      yield* reattributeCall({ callId: "reattr-wait", speakerRevision: 1 });

      expect(yield* db.conversationExternalWait.count({ where: { id: asked.id } })).toBe(1);
      expect(yield* db.conversationExternalWait.count({ where: { id: selfAsked.id } })).toBe(0);
      expect(yield* db.conversationExternalWait.count({ where: { id: gone.id } })).toBe(0);
    }).pipe(Effect.provide(TestLayer)),
  );

  it.effect("moves an open wait to the person a relabeled voice turns out to be", () =>
    Effect.gen(function* () {
      const callId = "reattr-move";
      const { voiceId, waitId } = yield* seedAskedVoice(callId);

      yield* relabelAndReattribute({
        callId,
        voiceId,
        personId: outsider("priya"),
        speakerRevision: 1,
      });

      expect(yield* waitsOn(`${callId}:0`)).toStrictEqual([
        {
          id: waitId,
          personId: outsider("priya"),
          postId: `${callId}-post`,
          since: ASKED_SINCE,
          why: ASK_WHY,
          sourceRef: `${callId}:0`,
          resolvedAt: null,
        },
      ]);
      expect(yield* askAddressee(callId)).toStrictEqual({
        addresseeMemberId: null,
        addresseePersonId: outsider("priya"),
        addresseeParticipantId: voiceId,
      });
    }).pipe(Effect.provide(TestLayer)),
  );

  it.effect("retracts the wait when the relabeled voice is a workspace member", () =>
    Effect.gen(function* () {
      const callId = "reattr-member";
      const { voiceId } = yield* seedAskedVoice(callId);
      const bruno = yield* memberPerson;

      yield* relabelAndReattribute({
        callId,
        voiceId,
        personId: bruno.id,
        memberId: BRUNO_MEMBER_ID,
        speakerRevision: 1,
      });

      expect(yield* waitsOn(`${callId}:0`)).toStrictEqual([]);
      expect(yield* askAddressee(callId)).toStrictEqual({
        addresseeMemberId: BRUNO_MEMBER_ID,
        addresseePersonId: null,
        addresseeParticipantId: voiceId,
      });
    }).pipe(Effect.provide(TestLayer)),
  );

  it.effect("ends the wait on the last person after two relabels in a row", () =>
    Effect.gen(function* () {
      const callId = "reattr-twice";
      const { voiceId, waitId } = yield* seedAskedVoice(callId);

      yield* relabelAndReattribute({
        callId,
        voiceId,
        personId: outsider("priya"),
        speakerRevision: 1,
      });
      yield* relabelAndReattribute({
        callId,
        voiceId,
        personId: outsider("quinn"),
        speakerRevision: 2,
      });

      expect(yield* waitsOn(`${callId}:0`)).toMatchObject([
        { id: waitId, personId: outsider("quinn"), why: ASK_WHY },
      ]);
    }).pipe(Effect.provide(TestLayer)),
  );

  it.effect("never duplicates a wait the corrected person already has for that line", () =>
    Effect.gen(function* () {
      const db = yield* PrismaService;

      const callId = "reattr-dedupe";
      const { voiceId, waitId } = yield* seedAskedVoice(callId);
      const answered = yield* db.conversationExternalWait.create({
        data: {
          organizationId: REINTERSECT_ORG_ID,
          teamId: ALL_HANDS_TEAM_ID,
          postId: `${callId}-post`,
          personId: outsider("priya"),
          since: ASKED_SINCE,
          why: ASK_WHY,
          source: "call",
          sourceRef: `${callId}:0`,
          resolvedAt: new Date("2026-09-23T09:00:00.000Z"),
          resolution: "answered",
        },
        select: { id: true },
      });

      yield* relabelAndReattribute({
        callId,
        voiceId,
        personId: outsider("priya"),
        speakerRevision: 1,
      });

      const left = yield* waitsOn(`${callId}:0`);

      expect(left.map((row) => ({ id: row.id, personId: row.personId }))).toStrictEqual([
        { id: answered.id, personId: outsider("priya") },
      ]);
      expect(left.some(({ id }) => id === waitId)).toBe(false);
    }).pipe(Effect.provide(TestLayer)),
  );

  it.effect("records a wait for an ask to a member voice relabeled as an outside person", () =>
    Effect.gen(function* () {
      const db = yield* PrismaService;

      const callId = "reattr-member-outside";
      const { voiceId, waitId } = yield* seedAskedVoice(callId);
      const bruno = yield* memberPerson;

      yield* fileTopics(callId);
      yield* db.callParticipant.update({
        where: { id: voiceId },
        data: { personId: bruno.id, memberId: BRUNO_MEMBER_ID },
      });
      yield* db.callLiveItem.updateMany({
        where: { callId, kind: "ask" },
        data: { addresseePersonId: null },
      });
      yield* db.conversationExternalWait.delete({ where: { id: waitId } });
      yield* relabelAndReattribute({
        callId,
        voiceId,
        personId: outsider("priya"),
        speakerRevision: 1,
      });

      expect(yield* waitsOn(`${callId}:0`)).toMatchObject([
        {
          personId: outsider("priya"),
          postId: `${callId}-post`,
          why: ASK_WHY,
          sourceRef: `${callId}:0`,
          resolvedAt: null,
        },
      ]);
    }).pipe(Effect.provide(TestLayer)),
  );

  it.effect("ends on the right person after Sam, then a member, then Priya", () =>
    Effect.gen(function* () {
      const callId = "reattr-sam-member-priya";
      const { voiceId } = yield* seedAskedVoice(callId);
      const bruno = yield* memberPerson;

      yield* fileTopics(callId);
      yield* relabelAndReattribute({
        callId,
        voiceId,
        personId: bruno.id,
        memberId: BRUNO_MEMBER_ID,
        speakerRevision: 1,
      });

      expect(yield* waitsOn(`${callId}:0`)).toStrictEqual([]);

      yield* relabelAndReattribute({
        callId,
        voiceId,
        personId: outsider("priya"),
        speakerRevision: 2,
      });

      expect(yield* waitsOn(`${callId}:0`)).toMatchObject([
        { personId: outsider("priya"), postId: `${callId}-post`, why: ASK_WHY },
      ]);
    }).pipe(Effect.provide(TestLayer)),
  );

  it.effect("marks a guessed voice's wait and promise probable and clears both on confirm", () =>
    Effect.gen(function* () {
      const db = yield* PrismaService;

      const callId = "reattr-probable";
      const { voiceId, waitId } = yield* seedAskedVoice(callId);
      const session = yield* seedListenSession({
        callId,
        startedAt: new Date("2026-09-22T10:01:00.000Z"),
      });

      yield* seedSegments({
        callId,
        listenSessionId: session.id,
        transcriptVersion: 1,
        participantId: voiceId,
        trackSid: "TR_room",
        lines: [{ startMs: 5000, endMs: 8000, text: "I'll send it by Friday." }],
      });

      const promise = yield* db.personPromise.create({
        data: {
          organizationId: REINTERSECT_ORG_ID,
          personId: outsider("sam"),
          text: ASK_WHY,
          source: "call",
          sourceKey: `call:${callId}:1`,
          callId,
        },
        select: { id: true },
      });
      const flags = Effect.all({
        wait: db.conversationExternalWait.findUniqueOrThrow({
          where: { id: waitId },
          select: { personId: true, probable: true },
        }),
        promise: db.personPromise.findUniqueOrThrow({
          where: { id: promise.id },
          select: { personId: true, probable: true },
        }),
      });

      yield* relabelAndReattribute({
        callId,
        voiceId,
        personId: outsider("sam"),
        voiceResolution: "auto",
        speakerRevision: 1,
      });

      expect(yield* flags).toStrictEqual({
        wait: { personId: outsider("sam"), probable: true },
        promise: { personId: outsider("sam"), probable: true },
      });

      yield* relabelAndReattribute({
        callId,
        voiceId,
        personId: outsider("sam"),
        speakerRevision: 2,
      });

      expect(yield* flags).toStrictEqual({
        wait: { personId: outsider("sam"), probable: false },
        promise: { personId: outsider("sam"), probable: false },
      });
    }).pipe(Effect.provide(TestLayer)),
  );

  it.effect("marks a member promise heard through a guessed voice probable", () =>
    Effect.gen(function* () {
      const db = yield* PrismaService;

      const callId = "reattr-member-probable";
      const { voiceId } = yield* seedAskedVoice(callId);
      const bruno = yield* memberPerson;
      const session = yield* seedListenSession({
        callId,
        startedAt: new Date("2026-09-22T10:01:00.000Z"),
      });

      yield* seedSegments({
        callId,
        listenSessionId: session.id,
        transcriptVersion: 1,
        participantId: voiceId,
        trackSid: "TR_room",
        lines: [{ startMs: 5000, endMs: 8000, text: "I'll write up the plan." }],
      });

      const promise = yield* db.memberPromise.create({
        data: {
          organizationId: REINTERSECT_ORG_ID,
          ownerMemberId: BRUNO_MEMBER_ID,
          text: "Write up the plan",
          source: "call",
          sourceKey: `call:${callId}:1:0`,
          callId,
          confidence: 0.9,
          extractorVersion: "test",
        },
        select: { id: true },
      });
      const probableNow = db.memberPromise
        .findUniqueOrThrow({ where: { id: promise.id }, select: { probable: true } })
        .pipe(Effect.map(({ probable }) => probable));

      yield* relabelAndReattribute({
        callId,
        voiceId,
        personId: bruno.id,
        memberId: BRUNO_MEMBER_ID,
        voiceResolution: "auto",
        speakerRevision: 1,
      });

      expect(yield* probableNow).toBe(true);

      yield* relabelAndReattribute({
        callId,
        voiceId,
        personId: bruno.id,
        memberId: BRUNO_MEMBER_ID,
        speakerRevision: 2,
      });

      expect(yield* probableNow).toBe(false);
    }).pipe(Effect.provide(TestLayer)),
  );

  it.effect("credits a member promise to a speaker named after the member's Person", () =>
    Effect.gen(function* () {
      const db = yield* PrismaService;

      const callId = "reattr-member-person";
      const { voiceId } = yield* seedAskedVoice(callId);
      const bruno = yield* memberPerson;
      const session = yield* seedListenSession({
        callId,
        startedAt: new Date("2026-09-22T10:01:00.000Z"),
      });

      yield* seedSegments({
        callId,
        listenSessionId: session.id,
        transcriptVersion: 1,
        participantId: voiceId,
        trackSid: "TR_room",
        lines: [{ startMs: 5000, endMs: 8000, text: "I'll write up the plan." }],
      });

      const promise = yield* db.memberPromise.create({
        data: {
          organizationId: REINTERSECT_ORG_ID,
          ownerMemberId: BRUNO_MEMBER_ID,
          text: "Write up the plan",
          source: "call",
          sourceKey: `call:${callId}:1:0`,
          callId,
          confidence: 0.9,
          extractorVersion: "test",
        },
        select: { id: true },
      });

      yield* relabelAndReattribute({
        callId,
        voiceId,
        personId: bruno.id,
        voiceResolution: "auto",
        speakerRevision: 1,
      });

      const { probable } = yield* db.memberPromise.findUniqueOrThrow({
        where: { id: promise.id },
        select: { probable: true },
      });

      expect(probable).toBe(true);
    }).pipe(Effect.provide(TestLayer)),
  );

  it.effect("never brings back a wait for an ask it cannot re-address", () =>
    Effect.gen(function* () {
      const db = yield* PrismaService;

      const callId = "reattr-legacy-ask";
      const { voiceId } = yield* seedAskedVoice(callId);

      yield* fileTopics(callId);
      yield* db.callLiveItem.updateMany({
        where: { callId, kind: "ask" },
        data: { addresseeParticipantId: null },
      });
      yield* relabelAndReattribute({
        callId,
        voiceId,
        personId: outsider("priya"),
        speakerRevision: 1,
      });

      expect(yield* waitsOn(`${callId}:0`)).toStrictEqual([]);
    }).pipe(Effect.provide(TestLayer)),
  );

  it.effect("debounces three relabels a few minutes apart into one delayed refresh per call", () =>
    Effect.gen(function* () {
      const scheduling = yield* CallSchedulingTest;

      const callId = "reattr-refresh";
      const { voiceId } = yield* seedGuessedBruno(callId);
      const fabia = yield* fabiaPerson;
      const priya = yield* outsidePerson("Priya");

      yield* relabelAndReattribute({
        callId,
        voiceId,
        personId: fabia.id,
        memberId: FABIA_MEMBER_ID,
        speakerRevision: 2,
      });
      yield* relabelAndReattribute({ callId, voiceId, personId: priya.id, speakerRevision: 3 });
      yield* relabelAndReattribute({
        callId,
        voiceId,
        personId: fabia.id,
        memberId: FABIA_MEMBER_ID,
        speakerRevision: 4,
      });

      expect(yield* summaryJobs).toStrictEqual([
        debouncedRefresh(callId),
        debouncedRefresh(callId),
        debouncedRefresh(callId),
      ]);
      expect(
        (yield* scheduling.getScheduled).filter(({ kind }) => kind === "publicRecapRevalidation"),
      ).toStrictEqual([]);
    }).pipe(Effect.provide(TestLayer)),
  );

  it.effect("schedules another refresh for a relabel after a refresh already landed", () =>
    Effect.gen(function* () {
      const db = yield* PrismaService;

      const callId = "reattr-refresh-again";
      const { voiceId, brunoPersonId } = yield* seedGuessedBruno(callId);
      const fabia = yield* fabiaPerson;

      yield* relabelAndReattribute({
        callId,
        voiceId,
        personId: fabia.id,
        memberId: FABIA_MEMBER_ID,
        speakerRevision: 2,
      });
      yield* db.call.update({
        where: { id: callId },
        data: {
          summary: {
            ...TOPIC_SUMMARY,
            handles: {
              m1: [`${callId}-member`],
              m2: [`${callId}-fabia`, voiceId],
              g1: [`${callId}-guest`],
            },
            handleCredits: {
              m1: [BRUNO_MEMBER_ID],
              m2: [FABIA_MEMBER_ID],
              g1: [`${callId}-guest`],
            },
          },
        },
      });
      yield* relabelAndReattribute({
        callId,
        voiceId,
        personId: brunoPersonId,
        memberId: BRUNO_MEMBER_ID,
        speakerRevision: 3,
      });

      expect(yield* summaryJobs).toStrictEqual([
        debouncedRefresh(callId),
        debouncedRefresh(callId),
      ]);
    }).pipe(Effect.provide(TestLayer)),
  );

  it.effect("keeps the summary and re-renders it when the guess is confirmed as Bruno", () =>
    Effect.gen(function* () {
      const scheduling = yield* CallSchedulingTest;

      const callId = "reattr-confirm";
      const { voiceId, brunoPersonId } = yield* seedGuessedBruno(callId);

      yield* relabelAndReattribute({
        callId,
        voiceId,
        personId: brunoPersonId,
        memberId: BRUNO_MEMBER_ID,
        voiceResolution: "confirmed",
        speakerRevision: 2,
      });

      expect((yield* summaryJobs).map(({ jobId }) => jobId)).toStrictEqual(RERUN_JOBS);
      expect(
        (yield* scheduling.getScheduled)
          .filter(({ kind }) => kind === "publicRecapRevalidation")
          .map(({ options }) => options),
      ).toStrictEqual([{ callIds: [callId], delayMs: 0 }]);
    }).pipe(Effect.provide(TestLayer)),
  );
});
