import { describe, expect, it } from "@effect/vitest";
import { createId } from "@paralleldrive/cuid2";
import {
  AUSTIN_MEMBER_ID,
  BRUNO_MEMBER_ID,
  BRUNO_USER_ID,
  PrismaService,
  REINTERSECT_ORG_ID,
  testPostId,
  type UploadLocation,
} from "@reintersect/database";
import { customReactionKey } from "@reintersect/effect/schema";
import { PosthogTest } from "@reintersect/effect/test/posthog";
import { InvalidArgumentException, NotAllowedException } from "@reintersect/zero/effect/errors";
import { Effect, Exit, Option } from "effect";
import { createServerTestLayer, MockConfigProvider, runMutator } from "#__test__/index";
import { videoMomentReactionServerMutators } from "#mutations/server/videoMomentReaction";

const ctx = { memberId: BRUNO_MEMBER_ID, orgId: REINTERSECT_ORG_ID, userId: BRUNO_USER_ID };

interface SeedVideoOptions {
  readonly uploadLocation: UploadLocation;
  readonly locationId: string;
}

const seedVideo = Effect.fn(function* ({ uploadLocation, locationId }: SeedVideoOptions) {
  const db = yield* PrismaService;
  const fileUploadId = createId();

  yield* db.fileUpload.create({
    data: {
      id: fileUploadId,
      fileName: "demo.mp4",
      mimeType: "video/mp4",
      fileSize: 1024,
      memberId: BRUNO_MEMBER_ID,
      bucket: "mux",
      objectUrl: "mux/demo.mp4",
      status: "Uploaded",
      uploadLocation,
      locationId,
    },
  });
  yield* db.videoAsset.create({
    data: { fileUploadId, orgId: REINTERSECT_ORG_ID, durationMs: 60_000, status: "Ready" },
  });

  return fileUploadId;
});

const createCustomEmoji = Effect.fn("test.createCustomEmoji")(function* (organizationId: string) {
  const db = yield* PrismaService;

  const name = `emoji_${createId().slice(0, 12)}`;

  return yield* db.customEmoji.create({
    data: {
      organizationId,
      name,
      activeName: name,
      image: `customEmoji/${createId()}/source.png`,
    },
  });
});

describe("[zero.server] videoMomentReaction.create", () => {
  it.effect(
    "records the reaction and the analytics event for a member with access to the post",
    Effect.fn(
      function* () {
        const db = yield* PrismaService;
        const posthog = yield* PosthogTest;

        const fileUploadId = yield* seedVideo({
          uploadLocation: "Post",
          locationId: testPostId(0),
        });
        const id = createId();

        yield* runMutator(videoMomentReactionServerMutators.create, {
          args: { id, fileUploadId, emoji: "🔥", timeMs: 12_750, createdAt: Date.now() },
          ctx,
        });

        const reaction = yield* db.videoMomentReaction
          .findFirst({ where: { id } })
          .pipe(Effect.andThen(Option.fromNullable));

        expect(reaction).toMatchObject({ memberId: BRUNO_MEMBER_ID, emoji: "🔥", timeMs: 12_000 });

        const captures = yield* posthog.getCapturedEvents;

        expect(captures.map(({ event }) => event)).toEqual(["video_moment_reaction_added"]);
        expect(captures[0]?.properties).toMatchObject({
          file_upload_id: fileUploadId,
          emoji: "🔥",
          emoji_kind: "standard",
          location: "post",
          post_id: testPostId(0),
          moment_seconds: 12,
        });
      },
      Effect.provide(createServerTestLayer({ seed: true })),
      Effect.withConfigProvider(MockConfigProvider),
    ),
  );

  it.effect(
    "rejects a member without access to the video's location",
    Effect.fn(
      function* () {
        const db = yield* PrismaService;
        const draftId = createId();

        yield* db.postDraft.create({
          data: { id: draftId, memberId: AUSTIN_MEMBER_ID, title: {}, content: {} },
        });

        const fileUploadId = yield* seedVideo({ uploadLocation: "PostDraft", locationId: draftId });

        const result = yield* runMutator(videoMomentReactionServerMutators.create, {
          args: { id: createId(), fileUploadId, emoji: "🔥", timeMs: 1000, createdAt: Date.now() },
          ctx,
        }).pipe(Effect.exit);

        expect(result).toStrictEqual(
          Exit.fail(
            new NotAllowedException({ message: "You are not allowed to react to this video" }),
          ),
        );
        expect(yield* db.videoMomentReaction.count({ where: { fileUploadId } })).toBe(0);
      },
      Effect.provide(createServerTestLayer({ seed: true })),
      Effect.withConfigProvider(MockConfigProvider),
    ),
  );

  it.effect(
    "rejects a video located in a direct message",
    Effect.fn(
      function* () {
        const db = yield* PrismaService;
        const messageId = createId();

        yield* db.memberChatMessage.create({
          data: {
            id: messageId,
            content: {},
            fromMemberId: BRUNO_MEMBER_ID,
            toMemberId: AUSTIN_MEMBER_ID,
          },
        });

        const fileUploadId = yield* seedVideo({ uploadLocation: "Message", locationId: messageId });

        const result = yield* runMutator(videoMomentReactionServerMutators.create, {
          args: { id: createId(), fileUploadId, emoji: "🔥", timeMs: 1000, createdAt: Date.now() },
          ctx,
        }).pipe(Effect.exit);

        expect(result).toStrictEqual(
          Exit.fail(
            new NotAllowedException({ message: "You are not allowed to react to this video" }),
          ),
        );
        expect(yield* db.videoMomentReaction.count({ where: { fileUploadId } })).toBe(0);
      },
      Effect.provide(createServerTestLayer({ seed: true })),
      Effect.withConfigProvider(MockConfigProvider),
    ),
  );

  it.effect(
    "clamps a stale createdAt to the tolerance window",
    Effect.fn(
      function* () {
        const db = yield* PrismaService;
        const now = Date.now();
        const fileUploadId = yield* seedVideo({
          uploadLocation: "Post",
          locationId: testPostId(0),
        });
        const id = createId();

        yield* runMutator(videoMomentReactionServerMutators.create, {
          args: { id, fileUploadId, emoji: "👍", timeMs: 2000, createdAt: now - 60 * 60_000 },
          ctx,
        });
        const after = Date.now();

        const reaction = yield* db.videoMomentReaction
          .findFirst({ where: { id } })
          .pipe(Effect.andThen(Option.fromNullable));

        expect(reaction.createdAt.getTime()).toBeGreaterThanOrEqual(now - 5 * 60_000);
        expect(reaction.createdAt.getTime()).toBeLessThanOrEqual(after - 5 * 60_000);
      },
      Effect.provide(createServerTestLayer({ seed: true })),
      Effect.withConfigProvider(MockConfigProvider),
    ),
  );
});

describe("[zero.server] videoMomentReaction.create — custom emoji", () => {
  it.effect(
    "stores a workspace custom emoji key and reports it as custom",
    Effect.fn(
      function* () {
        const db = yield* PrismaService;
        const posthog = yield* PosthogTest;

        const customEmoji = yield* createCustomEmoji(REINTERSECT_ORG_ID);
        const fileUploadId = yield* seedVideo({
          uploadLocation: "Post",
          locationId: testPostId(0),
        });
        const id = createId();
        const emoji = customReactionKey(customEmoji.id);

        yield* runMutator(videoMomentReactionServerMutators.create, {
          args: { id, fileUploadId, emoji, timeMs: 3000, createdAt: Date.now() },
          ctx,
        });

        const reaction = yield* db.videoMomentReaction
          .findFirst({ where: { id } })
          .pipe(Effect.andThen(Option.fromNullable));
        const captures = yield* posthog.getCapturedEvents;

        expect(reaction.emoji).toBe(emoji);
        expect(
          captures.find(({ event }) => event === "video_moment_reaction_added")?.properties,
        ).toMatchObject({ emoji, emoji_kind: "custom" });
      },
      Effect.provide(createServerTestLayer({ seed: true })),
      Effect.withConfigProvider(MockConfigProvider),
    ),
  );

  it.effect(
    "rejects a custom emoji from another workspace",
    Effect.fn(
      function* () {
        const db = yield* PrismaService;
        const posthog = yield* PosthogTest;

        const organizationId = createId();

        yield* db.organization.create({
          data: { id: organizationId, name: "Northwind", slug: organizationId },
        });

        const customEmoji = yield* createCustomEmoji(organizationId);
        const fileUploadId = yield* seedVideo({
          uploadLocation: "Post",
          locationId: testPostId(0),
        });

        const result = yield* runMutator(videoMomentReactionServerMutators.create, {
          args: {
            id: createId(),
            fileUploadId,
            emoji: customReactionKey(customEmoji.id),
            timeMs: 3000,
            createdAt: Date.now(),
          },
          ctx,
        }).pipe(Effect.exit);

        expect(result).toStrictEqual(
          Exit.fail(
            new InvalidArgumentException({
              message: "Unknown custom emoji",
              argumentName: "emoji",
            }),
          ),
        );
        expect(yield* db.videoMomentReaction.count({ where: { fileUploadId } })).toBe(0);
        expect(yield* posthog.getCapturedEvents).toEqual([]);
      },
      Effect.provide(createServerTestLayer({ seed: true })),
      Effect.withConfigProvider(MockConfigProvider),
    ),
  );

  it.effect(
    "rejects an empty reaction key",
    Effect.fn(
      function* () {
        const db = yield* PrismaService;

        const fileUploadId = yield* seedVideo({
          uploadLocation: "Post",
          locationId: testPostId(0),
        });

        const result = yield* runMutator(videoMomentReactionServerMutators.create, {
          args: { id: createId(), fileUploadId, emoji: "", timeMs: 3000, createdAt: Date.now() },
          ctx,
        }).pipe(Effect.exit);

        expect(result).toStrictEqual(
          Exit.fail(
            new InvalidArgumentException({
              message: "Invalid reaction emoji",
              argumentName: "emoji",
            }),
          ),
        );
        expect(yield* db.videoMomentReaction.count({ where: { fileUploadId } })).toBe(0);
      },
      Effect.provide(createServerTestLayer({ seed: true })),
      Effect.withConfigProvider(MockConfigProvider),
    ),
  );
});
