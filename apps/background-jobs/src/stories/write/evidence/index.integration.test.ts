import type { StoryEvidenceEntry } from "#stories/write/types";
import type { StoryEvidenceSourceRow } from "./types.ts";
import { describe, expect, it } from "@effect/vitest";
import { createId } from "@paralleldrive/cuid2";
import {
  ALL_HANDS_TEAM_ID,
  AUSTIN_MEMBER_ID,
  BRUNO_MEMBER_ID,
  PrismaService,
  REINTERSECT_ORG_ID,
} from "@reintersect/database";
import {
  agentChatSourceKey,
  agentChatStoryGate,
  callSourceKey,
  circleStoryGate,
  conversationSourceKey,
  dmWindowSourceKey,
  pairStoryGate,
  STORY_UNGATED_KEY,
  type StoryGate,
} from "@reintersect/effect/schema";
import { textDocument } from "@reintersect/tiptap/isomorphic";
import { createAllDbsLayer } from "@reintersect/zero/test";
import { Array, DateTime, Duration, Effect, Option, Order } from "effect";
import { seedCall, seedListenSession, seedSegments } from "#calls/callTestFixtures";
import { vendorSummary } from "#calls/debrief/testFixtures";
import { ASSIGN_TEST_TIMEOUT, publishDecision } from "#stories/assign/testFixtures";
import { StoryPass } from "#stories/write/types";
import { gatherEvidence } from "./index.ts";

const STORY_ID = "evidence-story";

const T0 = Date.parse("2026-10-20T09:00:00.000Z");

const at = (minutes: number) => new Date(T0 + Duration.toMillis(Duration.minutes(minutes)));

const CIRCLE_GATE = circleStoryGate(ALL_HANDS_TEAM_ID);

const PAIR_GATE = pairStoryGate(BRUNO_MEMBER_ID, AUSTIN_MEMBER_ID);

const EVERYTHING = () => true;

const UNGATED_ONLY = (gate: StoryGate | null) => gate === null;

const PAIR_COVERED = (gate: StoryGate | null) => gate === null || gate === PAIR_GATE;

const source = (
  row: Pick<StoryEvidenceSourceRow, "kind" | "sourceKey"> & Partial<StoryEvidenceSourceRow>,
): StoryEvidenceSourceRow => ({
  storyId: STORY_ID,
  state: "active",
  gateKey: STORY_UNGATED_KEY,
  postId: null,
  callId: null,
  decisionId: null,
  agentConversationId: null,
  codingSessionId: null,
  dmFirstMessageId: null,
  createdAt: at(0),
  stateChangedAt: null,
  ...row,
});

const seedThread = Effect.gen(function* () {
  const db = yield* PrismaService;

  const postId = createId();

  yield* db.teamMessageBoardPost.create({
    data: {
      id: postId,
      teamId: ALL_HANDS_TEAM_ID,
      authorId: BRUNO_MEMBER_ID,
      title: textDocument("Launch plan"),
      content: textDocument("Should we launch the beta on Friday?"),
      createdAt: at(0),
    },
  });
  yield* db.conversationCard.create({
    data: {
      id: postId,
      teamId: ALL_HANDS_TEAM_ID,
      titleText: "Launch plan",
      phase: "doing",
      phaseChangedAt: at(121),
      whereStands: "The team is building the beta.",
    },
  });
  yield* db.conversationMember.create({
    data: { teamId: ALL_HANDS_TEAM_ID, postId, memberId: AUSTIN_MEMBER_ID, waitingOn: true },
  });
  yield* db.teamMessageBoardPostComment.createMany({
    data: [
      {
        id: `${postId}-early`,
        postId,
        authorId: AUSTIN_MEMBER_ID,
        content: textDocument("Friday works if QA signs off."),
        createdAt: at(10),
      },
      {
        id: `${postId}-late`,
        postId,
        authorId: BRUNO_MEMBER_ID,
        content: textDocument("QA signed off, so we're shipping Friday."),
        createdAt: at(120),
      },
    ],
  });
  yield* db.conversationStatusChange.create({
    data: {
      teamId: ALL_HANDS_TEAM_ID,
      postId,
      fromPhase: "discussing",
      toPhase: "doing",
      source: "machine",
      why: "QA signed off.",
      whyMessageId: `${postId}-late`,
      evidenceAt: at(120),
      createdAt: at(121),
    },
  });

  const decisionId = yield* publishDecision({
    postId,
    title: "Ship the beta on Friday",
    createdAt: at(130),
  });

  return { postId, decisionId };
});

const seedSummarizedCall = Effect.gen(function* () {
  const db = yield* PrismaService;

  const callId = createId();

  yield* seedCall({ callId, processingStatus: "ready" });

  const session = yield* seedListenSession({
    callId,
    startedAt: new Date("2026-09-22T10:00:00.000Z"),
  });

  yield* seedSegments({
    callId,
    listenSessionId: session.id,
    transcriptVersion: 0,
    participantId: `${callId}-member`,
    trackSid: "track-bruno",
    lines: Array.makeBy(5, (index) => ({
      startMs: index * 10_000,
      endMs: index * 10_000 + 5000,
      text: `Segment ${index} about the Northwind pilot.`,
    })),
  });
  yield* db.call.update({
    where: { id: callId },
    data: { summary: vendorSummary(), summaryAt: at(200), summaryTranscriptVersion: 0 },
  });

  return callId;
});

const seedAgentAnswer = Effect.gen(function* () {
  const db = yield* PrismaService;

  const chatId = createId();
  const answerId = createId();

  yield* db.memberAgentConversation.create({
    data: { id: chatId, memberId: BRUNO_MEMBER_ID, organizationId: REINTERSECT_ORG_ID },
  });
  yield* db.memberAgentConversationAssistantMessage.create({
    data: {
      id: answerId,
      conversationId: chatId,
      message: { id: answerId, role: "assistant", parts: [] },
      completedAt: at(400),
      createdAt: at(400),
    },
  });
  yield* db.memberAgentConversationAssistantSegment.create({
    data: {
      id: `${answerId}-text`,
      conversationId: chatId,
      assistantMessageId: answerId,
      anchor: 0,
      kind: "text",
      complete: true,
      firstStepIndex: 0,
      lastStepIndex: 0,
      part: { type: "text", text: "**Ship** the beta on Friday." },
    },
  });

  return { chatId, answerId };
});

const seedDms = Effect.gen(function* () {
  const db = yield* PrismaService;

  const firstId = createId();
  const replyId = createId();

  yield* db.memberChatMessage.createMany({
    data: [
      {
        id: firstId,
        fromMemberId: BRUNO_MEMBER_ID,
        toMemberId: AUSTIN_MEMBER_ID,
        content: textDocument("Can you own the beta launch notes?"),
        createdAt: at(300),
      },
      {
        id: replyId,
        fromMemberId: AUSTIN_MEMBER_ID,
        toMemberId: BRUNO_MEMBER_ID,
        content: textDocument("Yes, I'll have them by Thursday."),
        createdAt: at(305),
      },
    ],
  });

  return source({
    kind: "dmWindow",
    sourceKey: dmWindowSourceKey({
      memberId: BRUNO_MEMBER_ID,
      otherMemberId: AUSTIN_MEMBER_ID,
      firstMessageId: firstId,
    }),
    gateKey: PAIR_GATE,
    dmFirstMessageId: firstId,
  });
});

const conversationSource = (postId: string, gateKey = STORY_UNGATED_KEY) =>
  source({ kind: "conversation", sourceKey: conversationSourceKey(postId), postId, gateKey });

const shapes = (entries: ReadonlyArray<StoryEvidenceEntry>) =>
  Array.sort(
    Array.map(
      entries,
      ({ kind, provenance, gate }) => `${kind}|${provenance.kind}|${gate ?? STORY_UNGATED_KEY}`,
    ),
    Order.string,
  );

const kindsOf = (entries: ReadonlyArray<StoryEvidenceEntry>) =>
  Array.dedupe(Array.map(entries, ({ kind }) => kind));

describe("gatherEvidence", () => {
  it.effect(
    "gathers every kind with its provenance kind and its source's gate",
    () =>
      Effect.gen(function* () {
        const thread = yield* seedThread;
        const callId = yield* seedSummarizedCall;
        const answer = yield* seedAgentAnswer;
        const dmSource = yield* seedDms;
        const agentGate = agentChatStoryGate(answer.chatId);

        const entries = yield* gatherEvidence({
          organizationId: REINTERSECT_ORG_ID,
          storyId: STORY_ID,
          pass: StoryPass.Audience(),
          covered: EVERYTHING,
          since: Option.none(),
          sources: [
            conversationSource(thread.postId),
            source({
              kind: "call",
              sourceKey: callSourceKey(callId),
              callId,
              gateKey: CIRCLE_GATE,
            }),
            source({
              kind: "agentChat",
              sourceKey: agentChatSourceKey(answer.chatId),
              agentConversationId: answer.chatId,
              gateKey: agentGate,
            }),
            dmSource,
          ],
        });

        expect(shapes(entries)).toStrictEqual(
          Array.sort(
            [
              "message|post|story",
              "message|reply|story",
              "message|reply|story",
              "statusChange|reply|story",
              "cardLine|post|story",
              "decision|decision|story",
              `callSegment|resource|${CIRCLE_GATE}`,
              `callSegment|resource|${CIRCLE_GATE}`,
              `agentAnswer|agent_message|${agentGate}`,
              `dmExcerpt|dm_message|${PAIR_GATE}`,
              `dmExcerpt|dm_message|${PAIR_GATE}`,
            ],
            Order.string,
          ),
        );
        expect(
          Array.every(entries, ({ provenance, gate }) => provenance.gate === (gate ?? undefined)),
        ).toBe(true);
        expect(Array.map(entries, ({ key }) => key)).toStrictEqual(
          Array.makeBy(entries.length, (index) => `e${index + 1}`),
        );
        expect(
          Array.every(
            Array.zip(entries, Array.drop(entries, 1)),
            ([newer, older]) =>
              DateTime.toEpochMillis(newer.at) >= DateTime.toEpochMillis(older.at),
          ),
        ).toBe(true);

        const statusChange = Array.findFirst(entries, ({ kind }) => kind === "statusChange");
        const cardLine = Array.findFirst(entries, ({ kind }) => kind === "cardLine");
        const decision = Array.findFirst(entries, ({ kind }) => kind === "decision");
        const answerEntry = Array.findFirst(entries, ({ kind }) => kind === "agentAnswer");
        const callSeqs = Array.filterMap(entries, ({ provenance }) =>
          provenance.kind === "resource" && provenance.provider === "reintersect"
            ? Option.some(provenance.part.call.seq)
            : Option.none(),
        );

        expect(
          Option.map(statusChange, ({ phase, excerpt, provenance }) => ({
            phase,
            excerpt,
            ref: provenance.ref,
          })),
        ).toStrictEqual(
          Option.some({
            phase: "doing",
            excerpt: "Status moved from discussing to doing. Why: QA signed off.",
            ref: `${thread.postId}-late`,
          }),
        );
        expect(
          Option.map(cardLine, ({ at: changedAt, phase }) => ({
            at: DateTime.toEpochMillis(changedAt),
            phase,
          })),
        ).toStrictEqual(Option.some({ at: at(121).getTime(), phase: "doing" }));
        expect(Option.map(decision, ({ provenance }) => provenance.ref)).toStrictEqual(
          Option.some(thread.decisionId),
        );
        expect(
          Option.map(answerEntry, ({ excerpt, provenance }) => ({ excerpt, ref: provenance.ref })),
        ).toStrictEqual(Option.some({ excerpt: "Ship the beta on Friday.", ref: answer.answerId }));
        expect(Array.sort(callSeqs, Order.number)).toStrictEqual([1, 2]);
      }).pipe(Effect.provide(createAllDbsLayer({ seed: true }))),
    ASSIGN_TEST_TIMEOUT,
  );

  it.effect(
    "gives DM excerpts to any pass that covers the pair and never to a workspace pass",
    () =>
      Effect.gen(function* () {
        const dmSource = yield* seedDms;

        const gatherFor = (pass: StoryPass, covered: (gate: StoryGate | null) => boolean) =>
          gatherEvidence({
            organizationId: REINTERSECT_ORG_ID,
            storyId: STORY_ID,
            pass,
            covered,
            since: Option.none(),
            sources: [dmSource],
          });

        const pairAudiencePass = yield* gatherFor(StoryPass.Audience(), PAIR_COVERED);
        const pairGatePass = yield* gatherFor(StoryPass.Gate({ gate: PAIR_GATE }), PAIR_COVERED);
        const workspacePass = yield* gatherFor(StoryPass.Audience(), UNGATED_ONLY);
        const circlePass = yield* gatherFor(
          StoryPass.Gate({ gate: CIRCLE_GATE }),
          (gate) => gate === null || gate === CIRCLE_GATE,
        );

        expect(
          Array.map(pairAudiencePass, ({ kind, provenance, gate, authorMemberId, excerpt }) => ({
            kind,
            provenance: provenance.kind,
            gate,
            authorMemberId,
            excerpt,
          })),
        ).toStrictEqual([
          {
            kind: "dmExcerpt",
            provenance: "dm_message",
            gate: PAIR_GATE,
            authorMemberId: AUSTIN_MEMBER_ID,
            excerpt: "Yes, I'll have them by Thursday.",
          },
          {
            kind: "dmExcerpt",
            provenance: "dm_message",
            gate: PAIR_GATE,
            authorMemberId: BRUNO_MEMBER_ID,
            excerpt: "Can you own the beta launch notes?",
          },
        ]);
        expect(pairGatePass).toStrictEqual(pairAudiencePass);
        expect(workspacePass).toStrictEqual([]);
        expect(circlePass).toStrictEqual([]);
      }).pipe(Effect.provide(createAllDbsLayer({ seed: true }))),
    ASSIGN_TEST_TIMEOUT,
  );

  it.effect(
    "drops sources the pass doesn't cover, even when they're passed in",
    () =>
      Effect.gen(function* () {
        const thread = yield* seedThread;

        const entries = yield* gatherEvidence({
          organizationId: REINTERSECT_ORG_ID,
          storyId: STORY_ID,
          pass: StoryPass.Audience(),
          covered: UNGATED_ONLY,
          since: Option.none(),
          sources: [
            conversationSource(thread.postId, CIRCLE_GATE),
            { ...conversationSource(thread.postId), state: "removed" },
            { ...conversationSource(thread.postId), storyId: "another-story" },
            { ...conversationSource(thread.postId), gateKey: "not-a-gate" },
          ],
        });

        expect(entries).toStrictEqual([]);
      }).pipe(Effect.provide(createAllDbsLayer({ seed: true }))),
    ASSIGN_TEST_TIMEOUT,
  );

  it.effect(
    "only gathers material newer than since",
    () =>
      Effect.gen(function* () {
        const thread = yield* seedThread;

        const entries = yield* gatherEvidence({
          organizationId: REINTERSECT_ORG_ID,
          storyId: STORY_ID,
          pass: StoryPass.Audience(),
          covered: UNGATED_ONLY,
          since: Option.some(DateTime.unsafeFromDate(at(60))),
          sources: [conversationSource(thread.postId)],
        });

        expect(
          Array.filterMap(entries, ({ kind, provenance }) =>
            kind === "message" ? Option.some(provenance.ref) : Option.none(),
          ),
        ).toStrictEqual([`${thread.postId}-late`]);
        expect(kindsOf(entries)).toEqual(
          expect.arrayContaining(["message", "statusChange", "cardLine", "decision"]),
        );
      }).pipe(Effect.provide(createAllDbsLayer({ seed: true }))),
    ASSIGN_TEST_TIMEOUT,
  );

  it.effect(
    "gathers all of a source that joined the story after since, however old its messages",
    () =>
      Effect.gen(function* () {
        const thread = yield* seedThread;
        const since = Option.some(DateTime.unsafeFromDate(at(60)));

        const gather = (joinedAt: { createdAt: Date; stateChangedAt: Date | null }) =>
          gatherEvidence({
            organizationId: REINTERSECT_ORG_ID,
            storyId: STORY_ID,
            pass: StoryPass.Audience(),
            covered: UNGATED_ONLY,
            since,
            sources: [{ ...conversationSource(thread.postId), ...joinedAt }],
          });

        const messageRefs = (entries: ReadonlyArray<StoryEvidenceEntry>) =>
          Array.sort(
            Array.filterMap(entries, ({ kind, provenance }) =>
              kind === "message" ? Option.some(provenance.ref) : Option.none(),
            ),
            Order.string,
          );

        const joined = yield* gather({ createdAt: at(90), stateChangedAt: null });
        const restored = yield* gather({ createdAt: at(0), stateChangedAt: at(90) });

        expect(messageRefs(joined)).toStrictEqual([
          thread.postId,
          `${thread.postId}-early`,
          `${thread.postId}-late`,
        ]);
        expect(messageRefs(restored)).toStrictEqual(messageRefs(joined));
      }).pipe(Effect.provide(createAllDbsLayer({ seed: true }))),
    ASSIGN_TEST_TIMEOUT,
  );

  it.effect(
    "keys entries the same way on every gather",
    () =>
      Effect.gen(function* () {
        const thread = yield* seedThread;
        const callId = yield* seedSummarizedCall;
        const sources = [
          conversationSource(thread.postId),
          source({ kind: "call", sourceKey: callSourceKey(callId), callId, gateKey: CIRCLE_GATE }),
        ];

        const gather = (ordered: ReadonlyArray<StoryEvidenceSourceRow>) =>
          gatherEvidence({
            organizationId: REINTERSECT_ORG_ID,
            storyId: STORY_ID,
            pass: StoryPass.Gate({ gate: CIRCLE_GATE }),
            covered: EVERYTHING,
            since: Option.none(),
            sources: ordered,
          });

        const first = yield* gather(sources);
        const second = yield* gather(Array.reverse(sources));

        expect(second).toStrictEqual(first);
        expect(Array.map(first, ({ key }) => key)).toStrictEqual(
          Array.makeBy(first.length, (index) => `e${index + 1}`),
        );
      }).pipe(Effect.provide(createAllDbsLayer({ seed: true }))),
    ASSIGN_TEST_TIMEOUT,
  );
});
