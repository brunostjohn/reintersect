import { OpenRouterClient } from "@effect/ai-openrouter";
import { FetchHttpClient } from "@effect/platform";
import { describe, expect, it } from "@effect/vitest";
import { createId } from "@paralleldrive/cuid2";
import { FRONTIER_SIMULATION } from "@reintersect/chat-structuring/simulate";
import { ALL_HANDS_TEAM_ID, PrismaService } from "@reintersect/database";
import { createUlid } from "@reintersect/database/ulid";
import { AiObservabilityDisabled, RedisClientService } from "@reintersect/effect/services";
import { PosthogTestLayer } from "@reintersect/effect/test/posthog";
import { RedisTestLayer } from "@reintersect/effect/test/redis";
import { textDocument } from "@reintersect/tiptap/isomorphic";
import { circleChatClientMutators, postClientMutators } from "@reintersect/zero/mutations";
import { BRUNO_CTX, createAllDbsLayer, runMutator } from "@reintersect/zero/test";
import { ConfigProvider, Duration, Effect, Layer, Option, Redacted, TestClock } from "effect";
import { DormantCardSearch } from "#circleChat/load/retrieval";
import { structuringLockId } from "#circleChat/place/circle";
import { runPlacementPass } from "#circleChat/place/run";
import { MemoryFeatureGateOverride } from "#memory/flag";

const testLayer = Layer.mergeAll(
  createAllDbsLayer({ seed: true }),
  RedisTestLayer,
  PosthogTestLayer,
  AiObservabilityDisabled,
  OpenRouterClient.layer({ apiKey: Redacted.make("test-key") }).pipe(
    Layer.provide(FetchHttpClient.layer),
  ),
  Layer.succeed(DormantCardSearch, new DormantCardSearch({ search: () => Effect.succeed([]) })),
);

const CASCADE_ONLY = [
  ["AI_STRUCTURING_PLACEMENT_PRIMARY", "cascade"],
  ["AI_STRUCTURING_PLACEMENT_SHADOW", "none"],
] as const;

const withConfig = (entries: ReadonlyArray<readonly [string, string]>) =>
  Effect.withConfigProvider(ConfigProvider.fromMap(new Map(entries)));

const cascadeOnly = withConfig(CASCADE_ONLY);

const withFlagOn = Effect.locally(MemoryFeatureGateOverride, true);

const createConversation = Effect.fn("test.createConversation")(function* (title: string) {
  const postId = createId();
  const createdAt = Date.now();

  yield* runMutator(postClientMutators.create, {
    args: {
      id: postId,
      teamSlug: "all-hands",
      title: textDocument(title),
      content: textDocument("Kick-off notes"),
      createdAt,
      eventId: createUlid(createdAt),
    },
    ctx: BRUNO_CTX,
  });

  return postId;
});

interface SendOptions {
  readonly text: string;
  readonly postId?: string;
  readonly replyToMessageId?: string;
}

const send = Effect.fn("test.send")(function* ({ text, postId, replyToMessageId }: SendOptions) {
  const id = createId();
  const createdAt = Date.now();

  yield* runMutator(circleChatClientMutators.send, {
    args: {
      teamId: ALL_HANDS_TEAM_ID,
      id,
      eventId: createUlid(createdAt),
      createdAt,
      content: textDocument(text),
      postId,
      postSubscriberId: postId === undefined ? undefined : createId(),
      replyToMessageId,
    },
    ctx: BRUNO_CTX,
  });

  return id;
});

describe("runPlacementPass", () => {
  it.effect(
    "files pending messages with the cascade, logs every row and reports follow-ups",
    () =>
      Effect.gen(function* () {
        const db = yield* PrismaService;

        const postId = yield* createConversation("Pricing page launch");
        const explicit = yield* send({ text: "Shipping Friday?", postId });
        const reply = yield* send({ text: "yes, copy is ready", replyToMessageId: explicit });
        const thanks = yield* send({ text: "thanks!" });
        const requestKey = createId();

        const result = yield* runPlacementPass({
          teamId: ALL_HANDS_TEAM_ID,
          requestKey,
          pass: "place",
        });

        expect(result._tag).toBe("Placed");
        expect(
          yield* db.teamMessageBoardPostComment.findMany({
            where: { id: { in: [reply, thanks] } },
            select: { id: true, postId: true, filing: true },
            orderBy: { createdAt: "asc" },
          }),
        ).toEqual([
          { id: reply, postId, filing: "machine" },
          { id: thanks, postId: null, filing: "machine" },
        ]);

        const rows = yield* db.messagePlacementLog.findMany({ where: { requestKey } });

        expect(rows).toHaveLength(2);
        expect(rows).toEqual(
          expect.arrayContaining([
            expect.objectContaining({
              messageId: reply,
              role: "primary",
              pass: "place",
              pipeline: "cascade",
              provider: "rules",
              tier: 0,
              outcome: "applied",
              chosen: postId,
            }),
            expect.objectContaining({ messageId: thanks, outcome: "applied", provisional: true }),
          ]),
        );

        if (result._tag !== "Placed") return;

        expect(result.followUps.recheck).toEqual(
          Option.some(expect.objectContaining({ messageIds: [thanks] })),
        );
        expect(result.followUps.burstNotifications).toEqual([{ postId, messageIds: [reply] }]);
        expect(result.followUps.cardRefresh).toEqual([postId]);

        const again = yield* runPlacementPass({
          teamId: ALL_HANDS_TEAM_ID,
          requestKey,
          pass: "place",
        });

        expect(again).toMatchObject({ _tag: "Skipped", reason: "no_targets" });
      }).pipe(withFlagOn, cascadeOnly, Effect.provide(testLayer)),
    { timeout: 60_000 },
  );

  it.effect(
    "keeps the input it read, the rule that fired, the move and the link acts for each pass",
    () =>
      Effect.gen(function* () {
        const db = yield* PrismaService;

        const postId = yield* createConversation("Pricing page launch");
        const explicit = yield* send({ text: "Shipping Friday?", postId });
        const reply = yield* send({ text: "yes, copy is ready", replyToMessageId: explicit });
        const thanks = yield* send({ text: "thanks!" });
        const requestKey = createId();

        yield* runPlacementPass({ teamId: ALL_HANDS_TEAM_ID, requestKey, pass: "place" });

        const snapshot = yield* db.placementInputSnapshot.findUniqueOrThrow({
          where: { requestKey },
        });

        expect(snapshot).toMatchObject({ teamId: ALL_HANDS_TEAM_ID, pass: "place" });
        expect(snapshot.messageIds).toEqual(expect.arrayContaining([explicit, reply, thanks]));
        expect(snapshot.postIds).toContain(postId);
        expect(snapshot.input).toMatchObject({
          targetIds: expect.arrayContaining([reply, thanks]),
          stream: expect.arrayContaining([
            expect.objectContaining({ id: thanks, text: "thanks!" }),
          ]),
          cards: expect.arrayContaining([
            expect.objectContaining({ id: postId, lastActive: expect.any(String) }),
          ]),
        });

        const rows = yield* db.messagePlacementLog.findMany({
          where: { requestKey },
          select: { messageId: true, rule: true, moveDecision: true, candidates: true },
        });
        const replyRow = rows.find(({ messageId }) => messageId === reply);

        expect(rows).toEqual(
          expect.arrayContaining([
            expect.objectContaining({
              messageId: reply,
              rule: "tier0:inlineReply",
              moveDecision: "place",
            }),
            expect.objectContaining({ messageId: thanks, rule: "tier0:greeting" }),
          ]),
        );
        expect(replyRow?.candidates).toEqual(
          expect.arrayContaining([
            expect.objectContaining({
              candidate: postId,
              score: expect.any(Number),
              features: expect.any(Object),
            }),
            expect.objectContaining({ candidate: "smalltalk", candidateSource: "smalltalk" }),
          ]),
        );
        expect(
          yield* db.messageActLog.findMany({
            where: { messageId: reply },
            select: { path: true, acts: true },
          }),
        ).toEqual([{ path: "link", acts: expect.any(Array) }]);

        yield* runPlacementPass({ teamId: ALL_HANDS_TEAM_ID, requestKey, pass: "place" });

        expect(yield* db.placementInputSnapshot.count({ where: { requestKey } })).toBe(1);
      }).pipe(withFlagOn, cascadeOnly, Effect.provide(testLayer)),
    { timeout: 60_000 },
  );

  it.effect(
    "rechecks a frozen message once it is edited, and leaves an unedited one alone",
    () =>
      Effect.gen(function* () {
        const db = yield* PrismaService;

        const frozenAt = new Date(
          Date.now() - Duration.toMillis(FRONTIER_SIMULATION.freezeAfter) - 60_000,
        );
        const edited = yield* send({ text: "the launch moved to Friday" });
        const untouched = yield* send({ text: "the launch is on Thursday" });

        yield* db.teamMessageBoardPostComment.updateMany({
          where: { id: { in: [edited, untouched] } },
          data: { createdAt: frozenAt },
        });
        yield* db.teamMessageBoardPostComment.update({
          where: { id: edited },
          data: { editedAt: new Date() },
        });

        const requestKey = createId();

        yield* TestClock.setTime(Date.now());

        const result = yield* runPlacementPass({
          teamId: ALL_HANDS_TEAM_ID,
          requestKey,
          pass: "recheck",
          targetIds: [edited, untouched],
        });

        expect(result._tag).toBe("Placed");
        expect(
          yield* db.messagePlacementLog.findMany({
            where: { requestKey, role: "primary" },
            select: { messageId: true, pass: true },
          }),
        ).toEqual([{ messageId: edited, pass: "recheck" }]);
      }).pipe(withFlagOn, cascadeOnly, Effect.provide(testLayer)),
    { timeout: 60_000 },
  );

  it.effect(
    "titles a conversation the cascade starts from its first message when no title task can run",
    () =>
      Effect.gen(function* () {
        const db = yield* PrismaService;

        yield* send({
          text: "Can we move the onboarding email copy review to Thursday so legal has time to read the new pricing terms first?",
        });

        const result = yield* runPlacementPass({
          teamId: ALL_HANDS_TEAM_ID,
          requestKey: createId(),
          pass: "place",
        });
        const createdIds = result._tag === "Placed" ? result.createdConversationIds : [];

        expect(createdIds).toHaveLength(1);
        expect(
          yield* db.conversationCard.findMany({
            where: { id: { in: [...createdIds] } },
            select: { titleText: true, titleSource: true },
          }),
        ).toEqual([
          {
            titleText: "Can we move the onboarding email copy review to Thursday so",
            titleSource: "machine",
          },
        ]);
      }).pipe(withFlagOn, cascadeOnly, Effect.provide(testLayer)),
    { timeout: 60_000 },
  );

  it.effect(
    "reports a busy circle instead of waiting for the lock",
    () =>
      Effect.gen(function* () {
        const redis = yield* RedisClientService;

        yield* redis.synchronizedMutex(structuringLockId(ALL_HANDS_TEAM_ID)).unsafeLock;

        const result = yield* runPlacementPass({
          teamId: ALL_HANDS_TEAM_ID,
          requestKey: createId(),
          pass: "place",
        });

        expect(result).toEqual({ _tag: "Busy" });
      }).pipe(withFlagOn, cascadeOnly, Effect.provide(testLayer)),
    { timeout: 60_000 },
  );

  it.effect(
    "skips a circle while the circle chat flag is off",
    () =>
      Effect.gen(function* () {
        yield* send({ text: "anyone around?" });

        const result = yield* runPlacementPass({
          teamId: ALL_HANDS_TEAM_ID,
          requestKey: createId(),
          pass: "place",
        });

        expect(result).toMatchObject({ _tag: "Skipped", reason: "flag_off" });
      }).pipe(withConfig([...CASCADE_ONLY, ["IN_PLAYWRIGHT", "true"]]), Effect.provide(testLayer)),
    { timeout: 60_000 },
  );
});
