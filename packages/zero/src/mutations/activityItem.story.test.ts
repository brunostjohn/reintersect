import type { ActivityReason, ActivityReasonEntry } from "@reintersect/effect/schema";
import { describe, expect, it } from "@effect/vitest";
import { createId } from "@paralleldrive/cuid2";
import { BRUNO_MEMBER_ID, FABIA_MEMBER_ID, PrismaService } from "@reintersect/database";
import { activitySubjectKey, NotificationKeys } from "@reintersect/effect/schema";
import { Array, Effect } from "effect";
import {
  brunoContext,
  createAllDbsLayer,
  migratedActivityFields,
  runMutator,
} from "#__test__/index";
import { notificationsClientMutators } from "#mutations/index";

const AT = new Date("2026-10-24T09:00:00Z").getTime();

const writerNotice = (reason: ActivityReason): ActivityReasonEntry => ({
  reason,
  tier: "worthKnowing",
  actorId: null,
  at: AT,
  sourceKey: `n-${reason}`,
  target: null,
  verb: null,
});

const UPDATED = writerNotice("storyUpdated");

const MENTIONED: ActivityReasonEntry = {
  reason: "mentioned",
  tier: "needsYou",
  actorId: FABIA_MEMBER_ID,
  at: AT + 1000,
  sourceKey: "n-mentioned",
  target: null,
  verb: null,
};

const THREAD_NOTICES = ["storyWritten", "storyNotFound", "storyWriteFailed"] as const;

const seedStoryItem = Effect.fn("test.seedStoryItem")(function* (
  storyId: string,
  reasons: Array.NonEmptyReadonlyArray<ActivityReasonEntry>,
) {
  const db = yield* PrismaService;

  const lead = Array.lastNonEmpty(reasons);

  yield* db.activityItem.create({
    data: {
      memberId: BRUNO_MEMBER_ID,
      subjectKey: activitySubjectKey("story", storyId),
      subjectKind: "story",
      subjectId: storyId,
      tier: lead.tier,
      reason: lead.reason,
      reasonActorId: lead.actorId,
      reasonAt: new Date(lead.at),
      reasons: [...reasons],
      sourceKeys: Array.map(reasons, ({ sourceKey }) => sourceKey),
      primaryVerb: lead.verb,
      lastEventAt: new Date(lead.at),
      ...migratedActivityFields({ subject: { kind: "story", id: storyId }, reasons }),
    },
  });
});

const storyItem = (storyId: string) =>
  Effect.flatMap(PrismaService, (db) =>
    db.activityItem.findUniqueOrThrow({
      where: {
        memberId_subjectKey: {
          memberId: BRUNO_MEMBER_ID,
          subjectKey: activitySubjectKey("story", storyId),
        },
      },
      select: { state: true, tier: true, reason: true, hasOpenRequest: true },
    }),
  );

const openStory = (storyId: string) =>
  runMutator(notificationsClientMutators.markReadByReadKey, {
    args: { readKey: NotificationKeys.story(storyId) },
    ctx: brunoContext,
  });

describe("[zero.client] opening a story", () => {
  it.effect(
    "reads the writer's update to your text on the story you open",
    Effect.fn(
      function* () {
        const opened = createId();
        const elsewhere = createId();

        yield* seedStoryItem(opened, [UPDATED]);
        yield* seedStoryItem(elsewhere, [UPDATED]);

        yield* openStory(opened);

        expect(yield* storyItem(opened)).toStrictEqual({
          state: "seen",
          tier: "worthKnowing",
          reason: "storyUpdated",
          hasOpenRequest: false,
        });
        expect(yield* storyItem(elsewhere)).toStrictEqual({
          state: "new",
          tier: "worthKnowing",
          reason: "storyUpdated",
          hasOpenRequest: false,
        });
      },
      Effect.provide(createAllDbsLayer({ seed: true })),
    ),
    { timeout: 30_000 },
  );

  it.effect(
    "reads every Find a thread notice on the story you open",
    Effect.fn(
      function* () {
        const storyIds = Array.map(THREAD_NOTICES, () => createId());

        yield* Effect.forEach(Array.zip(storyIds, THREAD_NOTICES), ([storyId, reason]) =>
          seedStoryItem(storyId, [writerNotice(reason)]),
        );
        yield* Effect.forEach(storyIds, openStory);

        expect(yield* Effect.forEach(storyIds, storyItem)).toStrictEqual(
          Array.map(THREAD_NOTICES, (reason) => ({
            state: "seen",
            tier: "worthKnowing",
            reason,
            hasOpenRequest: false,
          })),
        );
      },
      Effect.provide(createAllDbsLayer({ seed: true })),
    ),
    { timeout: 30_000 },
  );

  it.effect(
    "keeps a mention in Needs you, the same way opening a conversation does",
    Effect.fn(
      function* () {
        const storyId = createId();

        yield* seedStoryItem(storyId, [UPDATED, MENTIONED]);

        yield* openStory(storyId);

        expect(yield* storyItem(storyId)).toStrictEqual({
          state: "seen",
          tier: "needsYou",
          reason: "mentioned",
          hasOpenRequest: true,
        });
      },
      Effect.provide(createAllDbsLayer({ seed: true })),
    ),
    { timeout: 30_000 },
  );
});
