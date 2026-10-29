import type { FileUpload } from "@reintersect/database";
import { PrismaService } from "@reintersect/database";
import { AiPrivacyMode } from "@reintersect/effect/services";
import { Array, Effect } from "effect";

const DISCORD_MIRRORED = { is: { object: { originPeer: { kind: "discord" } } } } as const;

const DISCORD_IMPORTED = { is: { provider: "discord" } } as const;

export const withAiPrivacyWhen =
  (privacy: boolean) =>
  <A, E, R>(effect: Effect.Effect<A, E, R>) =>
    Effect.locallyWith(effect, AiPrivacyMode, (privacyMode) => privacyMode || privacy);

export const conversationsHaveDiscordContent = Effect.fn("ai.conversationsHaveDiscordContent")(
  function* (postIds: ReadonlyArray<string>) {
    const db = yield* PrismaService;

    if (!Array.isNonEmptyReadonlyArray(postIds)) return false;

    const inPosts = { in: Array.dedupe(postIds) };
    const [post, reply] = yield* Effect.all(
      [
        db.teamMessageBoardPost.findFirst({
          where: {
            id: inPosts,
            OR: [
              { connectReplica: DISCORD_MIRRORED },
              { chatArchiveMessage: DISCORD_IMPORTED },
              { slackFoldedChannel: { is: { import: { provider: "discord" } } } },
            ],
          },
          select: { id: true },
        }),
        db.teamMessageBoardPostComment.findFirst({
          where: {
            postId: inPosts,
            OR: [{ connectReplica: DISCORD_MIRRORED }, { chatArchiveMessage: DISCORD_IMPORTED }],
          },
          select: { id: true },
        }),
      ],
      { concurrency: 2 },
    );

    return post !== null || reply !== null;
  },
);

export const messagesHaveDiscordContent = Effect.fn("ai.messagesHaveDiscordContent")(function* (
  messageIds: ReadonlyArray<string>,
) {
  const db = yield* PrismaService;

  if (!Array.isNonEmptyReadonlyArray(messageIds)) return false;

  const message = yield* db.teamMessageBoardPostComment.findFirst({
    where: {
      id: { in: Array.dedupe(messageIds) },
      OR: [{ connectReplica: DISCORD_MIRRORED }, { chatArchiveMessage: DISCORD_IMPORTED }],
    },
    select: { id: true },
  });

  return message !== null;
});

export const withDiscordContentPrivacy =
  (postIds: ReadonlyArray<string>) =>
  <A, E, R>(effect: Effect.Effect<A, E, R>) =>
    Effect.flatMap(conversationsHaveDiscordContent(postIds), (found) =>
      withAiPrivacyWhen(found)(effect),
    );

type UploadPlacement = Pick<FileUpload, "uploadLocation" | "locationId">;

const uploadHasDiscordContent = Effect.fn("ai.uploadHasDiscordContent")(function* ({
  uploadLocation,
  locationId,
}: UploadPlacement) {
  const db = yield* PrismaService;

  if (locationId === null) return false;
  if (uploadLocation === "Post") return yield* conversationsHaveDiscordContent([locationId]);
  if (uploadLocation !== "Comment") return false;

  const reply = yield* db.teamMessageBoardPostComment.findFirst({
    where: {
      id: locationId,
      OR: [{ connectReplica: DISCORD_MIRRORED }, { chatArchiveMessage: DISCORD_IMPORTED }],
    },
    select: { id: true },
  });

  return reply !== null;
});

export const withUploadDiscordPrivacy =
  (upload: UploadPlacement) =>
  <A, E, R>(effect: Effect.Effect<A, E, R>) =>
    Effect.flatMap(uploadHasDiscordContent(upload), (found) => withAiPrivacyWhen(found)(effect));
