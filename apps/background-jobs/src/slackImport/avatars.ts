import { PrismaService } from "@reintersect/database";
import { S3Service, Slack, uploadProfileImageBytes } from "@reintersect/effect/services";
import { Array, Effect, Option } from "effect";
import { SLACK_AVATAR_CONCURRENCY, SLACK_IMAGE_MAX_BYTES } from "#slackImport/constants";

interface AvatarPerson {
  readonly id: string;
  readonly avatarUrl: string;
  readonly actorId: string | null;
}

interface ImportAvatarOptions {
  readonly importId: string;
  readonly person: AvatarPerson;
}

const importAvatar = Effect.fn("slackImport.importAvatar")(function* ({
  importId,
  person,
}: ImportAvatarOptions) {
  const db = yield* PrismaService;
  const s3 = yield* S3Service;
  const slack = yield* Slack;

  const skip = (reason: string) =>
    Effect.logDebug("Skipped a Slack profile picture", {
      importId,
      personId: person.id,
      reason,
    }).pipe(Effect.as(false));

  return yield* Effect.gen(function* () {
    const image = yield* slack.downloadImage({
      url: person.avatarUrl,
      maxBytes: SLACK_IMAGE_MAX_BYTES,
    });
    const avatarKey = yield* uploadProfileImageBytes({
      ...image,
      prefix: `slackImports/${importId}/avatars/${person.id}`,
    });
    const avatarUrl = yield* s3.getFile({ key: avatarKey, cdn: "apollo" });

    const { count } = yield* db.slackImportPerson.updateMany({
      where: { id: person.id, avatarKey: null },
      data: { avatarKey, avatarUrl },
    });

    yield* Option.match(Option.fromNullable(person.actorId), {
      onNone: () => Effect.void,
      onSome: (actorId) => db.actor.update({ where: { id: actorId }, data: { avatarUrl } }),
    }).pipe(Effect.when(() => count > 0));

    return count > 0;
  }).pipe(
    Effect.catchTags({
      SlackApiError: ({ cause }) => skip(cause._tag),
      SlackRateLimitedError: () => skip("rateLimited"),
      BadRequestError: () => skip("unsupportedType"),
      S3Error: () => skip("storageUnavailable"),
    }),
  );
});

export const importSlackAvatars = Effect.fn("slackImport.importAvatars")(function* (
  importId: string,
) {
  const db = yield* PrismaService;

  const imported = yield* db.slackImport
    .findFirst({
      where: { id: importId, status: { in: ["active", "completed"] } },
      select: { id: true },
    })
    .pipe(Effect.map(Option.fromNullable));

  if (Option.isNone(imported)) return 0;

  const people = yield* db.slackImportPerson.findMany({
    where: { importId, isBot: false, isDeleted: false, avatarKey: null, avatarUrl: { not: null } },
    select: { id: true, avatarUrl: true, actorId: true },
    orderBy: { id: "asc" },
  });
  const results = yield* Effect.forEach(
    Array.filterMap(people, ({ avatarUrl, ...person }) =>
      Option.map(Option.fromNullable(avatarUrl), (url) => ({ ...person, avatarUrl: url })),
    ),
    (person) => importAvatar({ importId, person }),
    { concurrency: SLACK_AVATAR_CONCURRENCY },
  );
  const uploaded = Array.filter(results, Boolean).length;

  yield* Effect.annotateCurrentSpan({
    "slack_import.avatar_candidates": people.length,
    "slack_import.avatars_uploaded": uploaded,
  });
  yield* db.slackImport
    .update({ where: { id: importId }, data: { avatarsImported: { increment: uploaded } } })
    .pipe(Effect.when(() => uploaded > 0));

  return uploaded;
});
