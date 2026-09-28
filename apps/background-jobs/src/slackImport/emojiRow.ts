import type { SlackApiError } from "@reintersect/effect/errors";
import type { SlackEmojiEntry, SlackEmojiSkipReason, SlackImportRow } from "#slackImport/types";
import { createHash } from "node:crypto";
import { createId } from "@paralleldrive/cuid2";
import { PrismaService } from "@reintersect/database";
import { CUSTOM_EMOJI_MAX_BYTES } from "@reintersect/effect/imageVariants";
import { S3Service, Slack } from "@reintersect/effect/services";
import { isStandardEmojiShortcode } from "@reintersect/tiptap/isomorphic/emoji";
import { Effect, Either, Match } from "effect";
import { ImageTransformScheduler } from "#services/imageTransformScheduling";

export const importedEmojiId = (importId: string, slackName: string) =>
  `e${createHash("sha256").update(`${importId}/${slackName}`).digest("hex").slice(0, 24)}`;

const downloadSkipReason = ({ cause }: SlackApiError): SlackEmojiSkipReason =>
  Match.value(cause).pipe(
    Match.tag("SlackPlatformCause", ({ code }) =>
      Match.value(code).pipe(
        Match.when("file_not_found", () => "notFound" as const),
        Match.when("too_large", () => "tooLarge" as const),
        Match.whenOr("unsupported_type", "forbidden", () => "unsupported" as const),
        Match.orElse(() => "unavailable" as const),
      ),
    ),
    Match.tag("SlackDecodeCause", () => "decode" as const),
    Match.orElse(() => "unavailable" as const),
  );

interface ImportEmojiRowOptions {
  readonly imported: SlackImportRow;
  readonly entry: SlackEmojiEntry;
}

const downloadEmoji = Effect.fn("slackImport.downloadEmoji")(function* ({
  imported,
  entry,
}: ImportEmojiRowOptions) {
  const slack = yield* Slack;

  const skip = (reason: SlackEmojiSkipReason) =>
    Effect.logWarning("Skipped a Slack custom emoji", {
      importId: imported.id,
      slackName: entry.slackName,
      reason,
    }).pipe(Effect.as(Either.left(reason)));

  return yield* slack.downloadImage({ url: entry.url, maxBytes: CUSTOM_EMOJI_MAX_BYTES }).pipe(
    Effect.map(Either.right),
    Effect.catchTags({
      SlackApiError: (error) => skip(downloadSkipReason(error)),
      SlackRateLimitedError: () => skip("unavailable"),
    }),
  );
});

export const importEmojiRow = Effect.fn("slackImport.importEmojiRow")(function* ({
  imported,
  entry,
}: ImportEmojiRowOptions) {
  const db = yield* PrismaService;
  const s3 = yield* S3Service;
  const transforms = yield* ImageTransformScheduler;

  if (isStandardEmojiShortcode(entry.name)) return "standard" satisfies SlackEmojiSkipReason;

  const id = importedEmojiId(imported.id, entry.slackName);
  const own = yield* db.customEmoji.findUnique({
    where: { id },
    select: { image: true, imageTransformedAt: true, deletedAt: true },
  });

  if (own !== null) {
    yield* transforms
      .scheduleTransform({ _tag: "emoji", id }, own.image)
      .pipe(Effect.when(() => own.imageTransformedAt === null && own.deletedAt === null));

    return "imported" as const;
  }

  const taken = yield* db.customEmoji.findFirst({
    where: { organizationId: imported.organizationId, activeName: entry.name },
    select: { id: true },
  });

  if (taken !== null) return "exists" satisfies SlackEmojiSkipReason;

  const downloaded = yield* downloadEmoji({ imported, entry });

  if (Either.isLeft(downloaded)) return downloaded.left;

  const { contentType, bytes } = downloaded.right;
  const key = `customEmoji/${id}/${createId()}.${contentType.split("/")[1]}`;

  yield* s3.uploadFile({ key, file: bytes, bucket: "apollo", contentType });

  const created = yield* db.customEmoji
    .create({
      data: {
        id,
        organizationId: imported.organizationId,
        teamId: null,
        addedByMemberId: imported.createdByMemberId,
        name: entry.name,
        activeName: entry.name,
        image: key,
      },
      select: { id: true },
    })
    .pipe(
      Effect.as(true),
      Effect.catchTag("PrismaUniqueConstraintError", () => Effect.succeed(false)),
    );

  if (!created) {
    yield* Effect.logWarning("Orphaned custom emoji object after a name race", { key });

    const raced = yield* db.customEmoji.findUnique({ where: { id }, select: { id: true } });

    return raced === null ? ("exists" satisfies SlackEmojiSkipReason) : ("imported" as const);
  }

  yield* transforms.scheduleTransform({ _tag: "emoji", id }, key);

  return "imported" as const;
});
