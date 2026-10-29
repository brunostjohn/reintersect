import type { CallSummary, CallSummaryTopic } from "@reintersect/calls";
import type { JSONContent } from "@tiptap/core";
import { describe, expect, it } from "@effect/vitest";
import { createId } from "@paralleldrive/cuid2";
import { AgentMemory } from "@reintersect/agent-memory";
import { CALL_SUMMARY_SCHEMA_VERSION } from "@reintersect/calls";
import { PrismaService } from "@reintersect/database";
import { MeilisearchTestLayer } from "@reintersect/effect/test";
import {
  ALL_HANDS_TEAM_ID,
  BRUNO_MEMBER_ID,
  createAllDbsLayer,
  FABIA_MEMBER_ID,
  REINTERSECT_ORG_ID,
} from "@reintersect/zero/test";
import { Array, Effect, Layer, Option } from "effect";
import { CALL_SELECT, circleMemoryCall } from "#memory/callSelect";
import { buildCallMemorySource } from "#memory/callSource";

const CURRENT_DATE = "2026-09-23";
const CALL_STARTED_AT = new Date("2026-09-22T14:00:00.000Z");
const POSTED_AT = new Date("2026-09-21T09:00:00.000Z");
const TRANSCRIPT_VERSION = 1;
const OVERRUN_TURNS = 500;
const OVERRUN_TURN_GAP_MS = 20_000;
const MIRRORED_COMMITMENT = "Fabia Becaus: Run QA on the rewrite the week of 28 September 2026.";
const COUNTERPART_PROMISE = "Ana Ferreira (Northwind) will send the staging checklist.";

const testLayer = AgentMemory.DefaultWithoutDependencies.pipe(
  Layer.provideMerge(Layer.mergeAll(createAllDbsLayer({ seed: true }), MeilisearchTestLayer)),
);

const doc = (text: string) => ({
  type: "doc",
  content: [{ type: "paragraph", content: [{ type: "text", text }] }],
});

type Speaker = "bruno" | "fabia" | "guest";

interface SeedSegment {
  readonly speaker: Speaker;
  readonly startMs: number;
  readonly endMs: number;
  readonly text: string;
}

const agreementTopic = (text: string, cites: ReadonlyArray<string>): CallSummaryTopic => ({
  title: "Search rewrite",
  purpose: "decide",
  items: [{ _tag: "agreement", text, cites }],
});

const summaryWith = (overrides: Partial<CallSummary>): CallSummary => ({
  schemaVersion: CALL_SUMMARY_SCHEMA_VERSION,
  headline: "Search rewrite ships on 30 September",
  overview: {
    text: "The circle agreed the search rewrite ships on 30 September 2026 with two days of QA first.",
    cites: ["s1"],
  },
  purposes: ["decide"],
  counterpart: null,
  nextSteps: [
    {
      owner: "m2",
      text: "Fabia Becaus runs QA on the rewrite the week of 28 September 2026.",
      due: "2026-09-28",
      cites: ["s3"],
    },
  ],
  topics: [agreementTopic("The search rewrite ships on 30 September 2026.", ["s3"])],
  ...overrides,
});

const EMPTY_SUMMARY = summaryWith({
  nextSteps: [],
  topics: [
    {
      title: "Search rewrite",
      purpose: "decide",
      items: [
        {
          _tag: "question",
          text: "When does the search rewrite ship?",
          askedBy: "m1",
          answer: null,
          cites: ["s1"],
        },
      ],
    },
  ],
});

const CONVERSATION_SEGMENTS: ReadonlyArray<SeedSegment> = [
  {
    speaker: "bruno",
    startMs: 0,
    endMs: 2000,
    text: "Let's get going on the search rewrite plan.",
  },
  { speaker: "bruno", startMs: 2500, endMs: 5000, text: "We want it shipped by end of month." },
  { speaker: "fabia", startMs: 6000, endMs: 9000, text: "QA needs two days before that." },
  {
    speaker: "guest",
    startMs: 10_000,
    endMs: 13_000,
    text: "Acme can test against staging from the 28th.",
  },
  { speaker: "fabia", startMs: 20_000, endMs: 22_000, text: "Then we cut the branch on Monday." },
];

interface SeedCallOptions {
  readonly callId: string;
  readonly chat?: ReadonlyArray<{ readonly speaker: Speaker; readonly body: JSONContent }>;
  readonly segments: ReadonlyArray<SeedSegment>;
  readonly summary: CallSummary;
  readonly summaryTranscriptVersion?: number;
  readonly visibility?: "public" | "private";
}

const seedCall = Effect.fn("test.seedCall")(function* ({
  callId,
  chat = [],
  segments,
  summary,
  summaryTranscriptVersion = TRANSCRIPT_VERSION,
  visibility = "public",
}: SeedCallOptions) {
  const db = yield* PrismaService;

  yield* db.team.update({ where: { id: ALL_HANDS_TEAM_ID }, data: { visibility } });

  const postId = `${callId}-post`;
  const participantId = (speaker: Speaker) => `${callId}-${speaker}`;

  yield* db.teamMessageBoardPost.create({
    data: {
      id: postId,
      authorId: BRUNO_MEMBER_ID,
      content: doc("Quick sync on the search rewrite timeline."),
      createdAt: POSTED_AT,
      teamId: ALL_HANDS_TEAM_ID,
      title: doc("Search rewrite sync"),
      updatedAt: POSTED_AT,
    },
  });
  yield* db.call.create({
    data: {
      id: callId,
      organizationId: REINTERSECT_ORG_ID,
      teamId: ALL_HANDS_TEAM_ID,
      postId,
      createdById: BRUNO_MEMBER_ID,
      status: "ended",
      shareToken: `${callId}-share`,
      roomName: `call_${callId}`,
      startedAt: CALL_STARTED_AT,
      timelineOriginMs: BigInt(CALL_STARTED_AT.getTime()),
      transcriptVersion: TRANSCRIPT_VERSION,
      processingStatus: "ready",
      summary,
      summaryTranscriptVersion,
      participants: {
        create: [
          {
            id: participantId("bruno"),
            kind: "member",
            identity: `member:${BRUNO_MEMBER_ID}`,
            memberId: BRUNO_MEMBER_ID,
            firstJoinedAt: CALL_STARTED_AT,
          },
          {
            id: participantId("fabia"),
            kind: "member",
            identity: `member:${FABIA_MEMBER_ID}`,
            memberId: FABIA_MEMBER_ID,
            firstJoinedAt: CALL_STARTED_AT,
          },
          {
            id: participantId("guest"),
            kind: "guest",
            identity: "guest:ana",
            guestName: "Ana Ferreira",
            guestEmail: "ana@acme.example",
            firstJoinedAt: CALL_STARTED_AT,
          },
        ],
      },
    },
  });
  yield* db.callListenSession.create({
    data: { id: `${callId}-listen`, callId, runId: `${callId}-run`, startedAt: CALL_STARTED_AT },
  });
  yield* db.callTranscriptSegment.createMany({
    data: segments.map((segment, index) => ({
      id: `${callId}-segment-${index + 1}`,
      callId,
      transcriptVersion: TRANSCRIPT_VERSION,
      seq: index + 1,
      participantId: participantId(segment.speaker),
      listenSessionId: `${callId}-listen`,
      trackSid: `${participantId(segment.speaker)}-track`,
      startMs: segment.startMs,
      endMs: segment.endMs,
      text: segment.text,
      wordCount: segment.text.split(" ").length,
    })),
  });
  yield* db.callChatMessage.createMany({
    data: chat.map(({ body, speaker }, index) => ({
      id: `${callId}-chat-${index + 1}`,
      callId,
      participantId: participantId(speaker),
      body: JSON.stringify(body),
      createdAt: new Date(CALL_STARTED_AT.getTime() + (index + 1) * 1000),
    })),
  });

  return yield* db.call
    .findUniqueOrThrow({ where: { id: callId }, select: CALL_SELECT })
    .pipe(Effect.flatMap(circleMemoryCall));
});

const connectAllHandsAsPeer = Effect.fn("test.connectAllHandsAsPeer")(function* (
  status: "active" | "disconnected",
) {
  const db = yield* PrismaService;

  yield* db.teamConnection.create({
    data: {
      status: "active",
      secret: { create: { linkNonce: createId() } },
      peers: {
        create: [
          {
            kind: "reintersect",
            role: "peer",
            status,
            teamId: ALL_HANDS_TEAM_ID,
            displayName: "Acme",
          },
          { kind: "slack", role: "peer", status: "active", displayName: "Northwind" },
        ],
      },
    },
  });
});

describe("buildCallMemorySource", () => {
  it.effect(
    "renders present members as m handles and guests as g handles that own no scope",
    () =>
      Effect.gen(function* () {
        const callId = "memory-call-source-people";
        const call = yield* seedCall({
          callId,
          chat: [
            {
              speaker: "guest",
              body: {
                type: "doc",
                content: [
                  {
                    type: "paragraph",
                    content: [
                      { type: "text", text: "Sharing the " },
                      { type: "text", marks: [{ type: "bold" }], text: "staging URL" },
                      { type: "text", text: " in a second." },
                    ],
                  },
                ],
              },
            },
          ],
          segments: CONVERSATION_SEGMENTS,
          summary: summaryWith({}),
        });
        const built = yield* buildCallMemorySource({
          call,
          currentDate: CURRENT_DATE,
          transcriptVersion: TRANSCRIPT_VERSION,
        }).pipe(Effect.map(Option.getOrThrow));

        expect(built.source.mode).toEqual({
          personalExtraction: false,
          sourceKind: "call_transcript",
          privateSource: false,
        });
        expect(built.source.people).toEqual([
          { handle: "m1", name: "Bruno St John", isOwner: true },
          { handle: "m2", name: "Fabia Becaus", isOwner: false },
          { handle: "g1", name: "Ana Ferreira", isOwner: false, external: true },
        ]);
        expect(built.source.members[0]?.handle).toBe("m3");
        expect(built.source.members.map(({ handle }) => handle)).not.toContain("m1");
        expect(built.source.identities.members.map(({ handle }) => handle)).toEqual([
          "m1",
          "m2",
          ...built.source.members.map(({ handle }) => handle),
        ]);
        expect(built.source.identities.members.slice(0, 2)).toEqual([
          { handle: "m1", memberId: BRUNO_MEMBER_ID },
          { handle: "m2", memberId: FABIA_MEMBER_ID },
        ]);
        expect(built.scopes).toEqual([
          { kind: "circle", organizationId: REINTERSECT_ORG_ID, teamId: ALL_HANDS_TEAM_ID },
          { kind: "workspace", organizationId: REINTERSECT_ORG_ID },
          { kind: "member", organizationId: REINTERSECT_ORG_ID, memberId: BRUNO_MEMBER_ID },
          { kind: "member", organizationId: REINTERSECT_ORG_ID, memberId: FABIA_MEMBER_ID },
        ]);
        expect(built.source.circles).toEqual([
          expect.objectContaining({ handle: "c1", name: "All Hands", isPrimary: true }),
        ]);
        expect(built.source.repositories).toEqual([]);
        expect(built.source.peopleProfiles).toEqual([]);
        expect(built.source.priorMessages.map(({ handle, role }) => ({ handle, role }))).toEqual([
          { handle: "p1", role: "person" },
          { handle: "p2", role: "system" },
          { handle: "p3", role: "system" },
        ]);
        expect(built.source.priorMessages[0]?.text).toContain("Search rewrite sync");
        expect(built.source.priorMessages[0]?.from).toBe("m1");
        expect(built.source.priorMessages[1]?.text).toContain(
          "Call summary: Search rewrite ships on 30 September",
        );
        expect(built.source.priorMessages[1]?.text).toContain(
          "- The search rewrite ships on 30 September 2026.",
        );
        expect(built.source.priorMessages[1]?.text).toContain(
          "Next steps:\n- Fabia Becaus runs QA on the rewrite the week of 28 September 2026. (due 2026-09-28)",
        );
        expect(built.source.priorMessages[2]?.text).toContain(
          "[0:01] Ana Ferreira: Sharing the **staging URL** in a second.",
        );
        expect(built.truncated).toBe(false);
      }).pipe(Effect.provide(testLayer)),
    { timeout: 60_000 },
  );

  it.effect(
    "groups same-speaker segments into turns and maps every handle to its first segment",
    () =>
      Effect.gen(function* () {
        const callId = "memory-call-source-turns";
        const call = yield* seedCall({
          callId,
          segments: CONVERSATION_SEGMENTS,
          summary: summaryWith({}),
        });
        const built = yield* buildCallMemorySource({
          call,
          currentDate: CURRENT_DATE,
          transcriptVersion: TRANSCRIPT_VERSION,
        }).pipe(Effect.map(Option.getOrThrow));

        expect(built.source.newMessages.map(({ handle }) => handle)).toEqual([
          "s1",
          "s2",
          "s3",
          "s4",
        ]);
        expect(built.source.newMessages[0]).toMatchObject({
          from: "m1",
          role: "person",
          context: false,
          text: "Bruno St John (0:00): Let's get going on the search rewrite plan. We want it shipped by end of month.",
        });
        expect(built.source.newMessages[0]?.observedOn.startsWith("2026-09-22")).toBe(true);
        expect(built.source.newMessages[1]?.text).toBe(
          "Fabia Becaus (0:06): QA needs two days before that.",
        );
        expect(built.source.newMessages[2]).toMatchObject({
          from: "g1",
          text: "Ana Ferreira (0:10): Acme can test against staging from the 28th.",
        });
        expect(built.source.identities.messageIds).toEqual([
          {
            handle: "s1",
            kind: "call",
            callId,
            postId: `${callId}-post`,
            transcriptVersion: TRANSCRIPT_VERSION,
            segment: { id: `${callId}-segment-1`, seq: 1, startMs: 0 },
            authorMemberId: BRUNO_MEMBER_ID,
          },
          {
            handle: "s2",
            kind: "call",
            callId,
            postId: `${callId}-post`,
            transcriptVersion: TRANSCRIPT_VERSION,
            segment: { id: `${callId}-segment-3`, seq: 3, startMs: 6000 },
            authorMemberId: FABIA_MEMBER_ID,
          },
          {
            handle: "s3",
            kind: "call",
            callId,
            postId: `${callId}-post`,
            transcriptVersion: TRANSCRIPT_VERSION,
            segment: { id: `${callId}-segment-4`, seq: 4, startMs: 10_000 },
            authorMemberId: null,
          },
          {
            handle: "s4",
            kind: "call",
            callId,
            postId: `${callId}-post`,
            transcriptVersion: TRANSCRIPT_VERSION,
            segment: { id: `${callId}-segment-5`, seq: 5, startMs: 20_000 },
            authorMemberId: FABIA_MEMBER_ID,
          },
        ]);
        expect(built.citedTurns).toBe(3);
      }).pipe(Effect.provide(testLayer)),
    { timeout: 60_000 },
  );

  it.effect(
    "shows the call's mirrored memories in existingMemories without search, a guest's promise unsupersedable",
    () =>
      Effect.gen(function* () {
        const agentMemory = yield* AgentMemory;

        const callId = "memory-call-source-mirror";
        const call = yield* seedCall({
          callId,
          segments: CONVERSATION_SEGMENTS,
          summary: summaryWith({}),
        });
        const mirrored = (text: string, tag: "counterpart_promise" | null) => ({
          operation: "add" as const,
          memory: {
            scope: {
              kind: "circle" as const,
              organizationId: REINTERSECT_ORG_ID,
              teamId: ALL_HANDS_TEAM_ID,
            },
            kind: "commitment" as const,
            text,
            salience: "useful" as const,
            aboutMemberId: tag === null ? FABIA_MEMBER_ID : null,
            validUntil: null,
            dueAt: new Date("2026-09-28T00:00:00.000Z"),
            tag,
            entities: [],
            relations: [],
            provenance: [
              {
                source: {
                  sourceKind: "call" as const,
                  callId,
                  postId: `${callId}-post`,
                  transcriptVersion: TRANSCRIPT_VERSION,
                  segment: { id: `${callId}-segment-3`, seq: 3, startMs: 6000 },
                },
                authorMemberId: tag === null ? FABIA_MEMBER_ID : null,
                observedAt: new Date(CALL_STARTED_AT.getTime() + 6000),
                quote: "QA needs two days before that.",
              },
            ],
            extractionVersion: null,
            recordedAt: CALL_STARTED_AT,
          },
        });
        const recorded = yield* agentMemory.record({
          extractionVersion: null,
          organizationId: REINTERSECT_ORG_ID,
          operations: [
            mirrored(MIRRORED_COMMITMENT, null),
            mirrored(COUNTERPART_PROMISE, "counterpart_promise"),
          ],
        });
        const built = yield* buildCallMemorySource({
          call,
          currentDate: CURRENT_DATE,
          transcriptVersion: TRANSCRIPT_VERSION,
        }).pipe(Effect.map(Option.getOrThrow));
        const handleOf = (text: string) =>
          built.source.existingMemories.find((memory) => memory.text === text)?.handle;
        const idOf = (text: string) => recorded.added.find((row) => row.text === text)?.id;

        expect(built.source.existingMemories.slice(0, 2)).toEqual(
          expect.arrayContaining([
            expect.objectContaining({
              text: MIRRORED_COMMITMENT,
              kind: "commitment",
              scope: { kind: "circle", circleHandle: "c1" },
              status: "current",
            }),
            expect.objectContaining({ text: COUNTERPART_PROMISE, status: "current" }),
          ]),
        );
        expect(built.source.identities.memoryIds).toContainEqual({
          handle: handleOf(MIRRORED_COMMITMENT),
          memoryId: idOf(MIRRORED_COMMITMENT),
        });
        expect(built.source.identities.memoryIds.map(({ handle }) => handle)).not.toContain(
          handleOf(COUNTERPART_PROMISE),
        );
        expect(built.source.identities.memoryIds.map(({ memoryId }) => memoryId)).not.toContain(
          idOf(COUNTERPART_PROMISE),
        );
      }).pipe(Effect.provide(testLayer)),
    { timeout: 60_000 },
  );

  it.effect(
    "keeps the turns the summary cites when the transcript overruns the window",
    () =>
      Effect.gen(function* () {
        const callId = "memory-call-source-overrun";
        const filler = Array.makeBy(
          OVERRUN_TURNS,
          (index): SeedSegment => ({
            speaker: "fabia",
            startMs: index * OVERRUN_TURN_GAP_MS,
            endMs: index * OVERRUN_TURN_GAP_MS + 5000,
            text: `Status update number ${index + 1}: the indexer is still rebuilding the shards and nobody has looked at the latency graph today, so nothing to report yet.`,
          }),
        );
        const closing: SeedSegment = {
          speaker: "bruno",
          startMs: OVERRUN_TURNS * OVERRUN_TURN_GAP_MS,
          endMs: OVERRUN_TURNS * OVERRUN_TURN_GAP_MS + 4000,
          text: "So the rewrite ships on the 30th and Fabia owns QA from the 28th.",
        };
        const call = yield* seedCall({
          callId,
          segments: [...filler, closing],
          summary: summaryWith({
            overview: {
              text: "The rewrite ships on 30 September.",
              cites: [`s${OVERRUN_TURNS + 1}`],
            },
            topics: [
              agreementTopic("The search rewrite ships on 30 September 2026.", [
                `s${OVERRUN_TURNS + 1}`,
              ]),
            ],
            nextSteps: [],
          }),
        });
        const built = yield* buildCallMemorySource({
          call,
          currentDate: CURRENT_DATE,
          transcriptVersion: TRANSCRIPT_VERSION,
        }).pipe(Effect.map(Option.getOrThrow));
        const texts = built.source.newMessages.map(({ text }) => text);
        const [lastMessage] = Array.takeRight(built.source.newMessages, 1);

        expect(built.truncated).toBe(true);
        expect(built.source.newMessages.length).toBeLessThan(OVERRUN_TURNS + 1);
        expect(texts.some((text) => text.includes("the rewrite ships on the 30th"))).toBe(true);
        expect(texts.some((text) => text.includes(`Status update number ${OVERRUN_TURNS}:`))).toBe(
          true,
        );
        expect(lastMessage?.text).toContain("the rewrite ships on the 30th");
        expect(Array.last(built.source.identities.messageIds)).toEqual(
          Option.some(
            expect.objectContaining({
              handle: lastMessage?.handle,
              segment: {
                id: `${callId}-segment-${OVERRUN_TURNS + 1}`,
                seq: OVERRUN_TURNS + 1,
                startMs: OVERRUN_TURNS * OVERRUN_TURN_GAP_MS,
              },
            }),
          ),
        );
      }).pipe(Effect.provide(testLayer)),
    { timeout: 60_000 },
  );

  it.effect(
    "scrubs a secret out of a spoken turn before the model reads it",
    () =>
      Effect.gen(function* () {
        const callId = "memory-call-source-secret";
        const call = yield* seedCall({
          callId,
          segments: [
            {
              speaker: "fabia",
              startMs: 0,
              endMs: 4000,
              text: "Staging points at postgres://app:S3cr3tP4ss@db.internal:5432/staging for now.",
            },
          ],
          summary: summaryWith({
            topics: [agreementTopic("Staging stays on the internal database.", ["s1"])],
            nextSteps: [],
          }),
        });
        const built = yield* buildCallMemorySource({
          call,
          currentDate: CURRENT_DATE,
          transcriptVersion: TRANSCRIPT_VERSION,
        }).pipe(Effect.map(Option.getOrThrow));
        const spoken = built.source.newMessages[0]?.text ?? "";

        expect(spoken).not.toContain("S3cr3tP4ss");
        expect(spoken).toContain("postgres://[value omitted]@");
      }).pipe(Effect.provide(testLayer)),
    { timeout: 60_000 },
  );

  it.effect(
    "builds nothing when the summary only left questions open",
    () =>
      Effect.gen(function* () {
        const call = yield* seedCall({
          callId: "memory-call-source-empty",
          segments: CONVERSATION_SEGMENTS,
          summary: EMPTY_SUMMARY,
        });
        const built = yield* buildCallMemorySource({
          call,
          currentDate: CURRENT_DATE,
          transcriptVersion: TRANSCRIPT_VERSION,
        });

        expect(built).toStrictEqual(Option.none());
      }).pipe(Effect.provide(testLayer)),
    { timeout: 60_000 },
  );

  it.effect(
    "builds nothing when the summary belongs to another transcript version",
    () =>
      Effect.gen(function* () {
        const call = yield* seedCall({
          callId: "memory-call-source-stale",
          segments: CONVERSATION_SEGMENTS,
          summary: summaryWith({}),
          summaryTranscriptVersion: 0,
        });
        const built = yield* buildCallMemorySource({
          call,
          currentDate: CURRENT_DATE,
          transcriptVersion: TRANSCRIPT_VERSION,
        });

        expect(built).toStrictEqual(Option.none());
      }).pipe(Effect.provide(testLayer)),
    { timeout: 60_000 },
  );

  it.effect(
    "reads and writes only the circle when the call's circle has a live connection",
    () =>
      Effect.gen(function* () {
        const call = yield* seedCall({
          callId: "memory-call-source-connected",
          segments: CONVERSATION_SEGMENTS,
          summary: summaryWith({}),
        });

        yield* connectAllHandsAsPeer("active");

        const built = yield* buildCallMemorySource({
          call,
          currentDate: CURRENT_DATE,
          transcriptVersion: TRANSCRIPT_VERSION,
        }).pipe(Effect.map(Option.getOrThrow));

        expect(built.scopes).toEqual([
          { kind: "circle", organizationId: REINTERSECT_ORG_ID, teamId: ALL_HANDS_TEAM_ID },
        ]);
        expect(built.source.workspace.profile).toBeNull();
        expect(built.source.circles).toEqual([
          expect.objectContaining({ handle: "c1", name: "All Hands", isPrimary: true }),
        ]);
      }).pipe(Effect.provide(testLayer)),
    { timeout: 60_000 },
  );

  it.effect(
    "keeps a private circle's call to the circle and the people who spoke",
    () =>
      Effect.gen(function* () {
        const call = yield* seedCall({
          callId: "memory-call-source-private",
          segments: CONVERSATION_SEGMENTS,
          summary: summaryWith({}),
          visibility: "private",
        });

        const built = yield* buildCallMemorySource({
          call,
          currentDate: CURRENT_DATE,
          transcriptVersion: TRANSCRIPT_VERSION,
        }).pipe(Effect.map(Option.getOrThrow));

        expect(built.source.mode.privateSource).toBe(true);
        expect(built.scopes).toEqual([
          { kind: "circle", organizationId: REINTERSECT_ORG_ID, teamId: ALL_HANDS_TEAM_ID },
          { kind: "member", organizationId: REINTERSECT_ORG_ID, memberId: BRUNO_MEMBER_ID },
          { kind: "member", organizationId: REINTERSECT_ORG_ID, memberId: FABIA_MEMBER_ID },
        ]);
        expect(built.source.workspace.profile).toBeNull();
      }).pipe(Effect.provide(testLayer)),
    { timeout: 60_000 },
  );

  it.effect(
    "keeps the workspace and member scopes once the connection has ended",
    () =>
      Effect.gen(function* () {
        const call = yield* seedCall({
          callId: "memory-call-source-disconnected",
          segments: CONVERSATION_SEGMENTS,
          summary: summaryWith({}),
        });

        yield* connectAllHandsAsPeer("disconnected");

        const built = yield* buildCallMemorySource({
          call,
          currentDate: CURRENT_DATE,
          transcriptVersion: TRANSCRIPT_VERSION,
        }).pipe(Effect.map(Option.getOrThrow));

        expect(built.scopes).toEqual([
          { kind: "circle", organizationId: REINTERSECT_ORG_ID, teamId: ALL_HANDS_TEAM_ID },
          { kind: "workspace", organizationId: REINTERSECT_ORG_ID },
          { kind: "member", organizationId: REINTERSECT_ORG_ID, memberId: BRUNO_MEMBER_ID },
          { kind: "member", organizationId: REINTERSECT_ORG_ID, memberId: FABIA_MEMBER_ID },
        ]);
        expect(built.source.workspace.profile).toContain("Reintersect builds a workspace");
      }).pipe(Effect.provide(testLayer)),
    { timeout: 60_000 },
  );
});
