import type { DmReachTurnFacts } from "./types.ts";
import { describe, expect, it } from "@effect/vitest";
import {
  ALL_HANDS_ADMIN_TEAM_MEMBER_ID,
  ALL_HANDS_TEAM_ID,
  AUSTIN_MEMBER_ID,
  BRUNO_MEMBER_ID,
  BRUNO_USER_ID,
  FABIA_MEMBER_ID,
  PrismaService,
  REINTERSECT_ORG_ID,
  testPostId,
} from "@reintersect/database";
import { MeilisearchService, S3Service } from "@reintersect/effect/services";
import { createAllDbsLayer } from "@reintersect/zero/test";
import { Array, Effect, Exit, Layer, Option } from "effect";
import { vi } from "vitest";
import { Audience } from "#ai/tools/audience";
import { circleAgentSourceKey, claimTurn } from "#circleAgent/turnState";
import { makeReadMyDirectMessages } from "./tool.ts";

const TEST_TIMEOUT = { timeout: 60_000 };

const CALL_OPTIONS = { toolCallId: "call", messages: [], context: {} };

const BRUNO = { memberId: BRUNO_MEMBER_ID, orgId: REINTERSECT_ORG_ID, userId: BRUNO_USER_ID };

const OTHERS_MESSAGE_ID = "fabia-austin-message";

const doc = (text: string) => ({
  type: "doc",
  content: [{ type: "paragraph", content: [{ type: "text", text }] }],
});

const minute = (value: number) => new Date(Date.UTC(2031, 0, 1, 9, value));

const sortedPair = (left: string, right: string) => [left, right].sort();

const seedMessages = Effect.flatMap(PrismaService, (db) =>
  db.memberChatMessage.createMany({
    data: [
      ...Array.makeBy(4, (index) => ({
        id: `bruno-fabia-${index}`,
        content: doc(`fabia line ${index}`),
        fromMemberId: index % 2 === 0 ? BRUNO_MEMBER_ID : FABIA_MEMBER_ID,
        toMemberId: index % 2 === 0 ? FABIA_MEMBER_ID : BRUNO_MEMBER_ID,
        createdAt: minute(index),
      })),
      {
        id: "bruno-austin-0",
        content: doc("austin line"),
        fromMemberId: AUSTIN_MEMBER_ID,
        toMemberId: BRUNO_MEMBER_ID,
        createdAt: minute(10),
      },
      {
        id: OTHERS_MESSAGE_ID,
        content: doc("only Fabia and Austin"),
        fromMemberId: FABIA_MEMBER_ID,
        toMemberId: AUSTIN_MEMBER_ID,
        createdAt: minute(11),
      },
    ],
  }),
);

const claimDmTurn = claimTurn({
  sourceKey: circleAgentSourceKey({ kind: "reply", replyId: "dm-reach-reply" }),
  organizationId: REINTERSECT_ORG_ID,
  postId: testPostId(0),
  sourceReplyId: "dm-reach-reply",
  threadRootId: null,
  triggeredByMemberId: BRUNO_MEMBER_ID,
  trigger: "explicit",
});

const factsFor = (turnId: string): DmReachTurnFacts => ({
  turnId,
  asker: BRUNO,
  audience: Audience.Circle({
    circleId: ALL_HANDS_TEAM_ID,
    allowedCircleIds: [ALL_HANDS_TEAM_ID],
    sourcePostId: testPostId(0),
    sourceReplyId: Option.none(),
  }),
  inputModalities: [],
});

interface ReadOutput {
  readonly note: string;
  readonly conversations: ReadonlyArray<{
    readonly withMemberId: string;
    readonly outsideCircle: boolean;
    readonly text: string;
    readonly earlierMessageId?: string;
  }>;
}

const readWith = Effect.fn("test.dmReach.read")(function* (
  turnId: string,
  params: Record<string, unknown>,
) {
  const tools = yield* makeReadMyDirectMessages(factsFor(turnId));

  return yield* Effect.tryPromise(
    () =>
      Promise.resolve(
        tools.ReadMyDirectMessages.execute?.(params as never, CALL_OPTIONS),
      ) as Promise<ReadOutput>,
  );
});

const dmReads = (turnId: string) =>
  Effect.flatMap(PrismaService, (db) =>
    db.circleAgentAction.findMany({
      where: { turnId, kind: "dmRead" },
      orderBy: [{ createdAt: "asc" }, { id: "asc" }],
    }),
  );

const federatedSearch = vi.fn((_request: unknown) =>
  Effect.succeed({
    hits: Array.map(["bruno-fabia-2", OTHERS_MESSAGE_ID], (id) => ({
      id,
      _federation: { indexUid: "directMessages", queriesPosition: 0, weightedRankingScore: 0.9 },
    })),
  }),
);

const testLayer = () =>
  Layer.mergeAll(
    createAllDbsLayer({ seed: true }),
    Layer.succeed(MeilisearchService, { federatedSearch } as never),
    Layer.succeed(S3Service, {} as never),
  );

const withMemberIds = (output: ReadOutput) =>
  Array.map(output.conversations, ({ withMemberId }) => withMemberId);

describe("ReadMyDirectMessages", () => {
  it.effect(
    "reads only the asker's own conversations, newest first, and records each pair it read",
    () =>
      Effect.gen(function* () {
        yield* seedMessages;

        const turn = yield* claimDmTurn;
        const output = yield* readWith(turn.id, {});
        const reads = yield* dmReads(turn.id);
        const text = Array.join(
          Array.map(output.conversations, (conversation) => conversation.text),
          "\n",
        );

        expect(withMemberIds(output)).toEqual([AUSTIN_MEMBER_ID, FABIA_MEMBER_ID]);
        expect(output.note).toContain(
          "Files and videos from direct messages can't be opened here with ViewAsset or WaitForVideo",
        );
        expect(text).toContain("austin line");
        expect(text).toContain("fabia line 3");
        expect(text).not.toContain("only Fabia and Austin");
        expect(reads).toHaveLength(2);
        expect(
          Array.map(reads, ({ participantMemberIds, effect, status, toolName }) => ({
            participants: [...participantMemberIds].sort(),
            effect,
            status,
            toolName,
          })),
        ).toEqual(
          expect.arrayContaining(
            Array.map(
              [
                sortedPair(AUSTIN_MEMBER_ID, BRUNO_MEMBER_ID),
                sortedPair(BRUNO_MEMBER_ID, FABIA_MEMBER_ID),
              ],
              (participants) => ({
                participants,
                effect: "read",
                status: "succeeded",
                toolName: "ReadMyDirectMessages",
              }),
            ),
          ),
        );
      }).pipe(Effect.provide(testLayer())),
    TEST_TIMEOUT,
  );

  it.effect(
    "reads one conversation with withMemberId and pages back through it with before",
    () =>
      Effect.gen(function* () {
        yield* seedMessages;

        const turn = yield* claimDmTurn;
        const latest = yield* readWith(turn.id, { withMemberId: FABIA_MEMBER_ID, limit: 2 });
        const [conversation] = latest.conversations;

        expect(withMemberIds(latest)).toEqual([FABIA_MEMBER_ID]);
        expect(conversation?.text).toContain("fabia line 2");
        expect(conversation?.text).toContain("fabia line 3");
        expect(conversation?.earlierMessageId).toBe("bruno-fabia-2");

        const earlier = yield* readWith(turn.id, { before: "bruno-fabia-2", limit: 5 });
        const [older] = earlier.conversations;

        expect(withMemberIds(earlier)).toEqual([FABIA_MEMBER_ID]);
        expect(older?.text).toContain("fabia line 0");
        expect(older?.text).toContain("fabia line 1");
        expect(older?.text).not.toContain("fabia line 2");
        expect(older?.earlierMessageId).toBeUndefined();
      }).pipe(Effect.provide(testLayer())),
    TEST_TIMEOUT,
  );

  it.effect(
    "refuses a message from a conversation the asker isn't in and records nothing",
    () =>
      Effect.gen(function* () {
        yield* seedMessages;

        const turn = yield* claimDmTurn;
        const exit = yield* Effect.exit(readWith(turn.id, { before: OTHERS_MESSAGE_ID }));

        expect(Exit.isFailure(exit)).toBe(true);
        expect(yield* dmReads(turn.id)).toEqual([]);
      }).pipe(Effect.provide(testLayer())),
    TEST_TIMEOUT,
  );

  it.effect(
    "flags a conversation with someone who only peeks at the circle",
    () =>
      Effect.gen(function* () {
        const db = yield* PrismaService;

        yield* seedMessages;
        yield* db.teamMember.update({
          where: { id: ALL_HANDS_ADMIN_TEAM_MEMBER_ID },
          data: { joinedAt: null },
        });

        const turn = yield* claimDmTurn;
        const output = yield* readWith(turn.id, {});

        expect(
          Array.map(output.conversations, ({ withMemberId, outsideCircle }) => ({
            withMemberId,
            outsideCircle,
          })),
        ).toEqual([
          { withMemberId: AUSTIN_MEMBER_ID, outsideCircle: true },
          { withMemberId: FABIA_MEMBER_ID, outsideCircle: false },
        ]);
      }).pipe(Effect.provide(testLayer())),
    TEST_TIMEOUT,
  );

  it.effect(
    "searches only the asker's conversations, even when the index returns someone else's",
    () =>
      Effect.gen(function* () {
        yield* seedMessages;
        federatedSearch.mockClear();

        const turn = yield* claimDmTurn;
        const everyone = yield* readWith(turn.id, { query: "the invoice" });
        const withFabia = yield* readWith(turn.id, {
          query: "the invoice",
          withMemberId: FABIA_MEMBER_ID,
        });
        const filters = Array.map(
          federatedSearch.mock.calls,
          ([request]) =>
            (request as { readonly queries: ReadonlyArray<{ readonly filter: string }> }).queries[0]
              ?.filter,
        );

        expect(withMemberIds(everyone)).toEqual([FABIA_MEMBER_ID]);
        expect(everyone.conversations[0]?.text).toContain("fabia line 2");
        expect(everyone.conversations[0]?.text).not.toContain("only Fabia and Austin");
        expect(withMemberIds(withFabia)).toEqual([FABIA_MEMBER_ID]);
        expect(filters).toEqual([
          `orgId = "${REINTERSECT_ORG_ID}" AND participantMemberIds = "${BRUNO_MEMBER_ID}"`,
          `orgId = "${REINTERSECT_ORG_ID}" AND participantMemberIds = "${BRUNO_MEMBER_ID}" AND participantMemberIds = "${FABIA_MEMBER_ID}"`,
        ]);
      }).pipe(Effect.provide(testLayer())),
    TEST_TIMEOUT,
  );
});
