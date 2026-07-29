import { PrismaService } from "@reintersect/database";
import { S3Service } from "@reintersect/effect/services";
import { Effect, Option } from "effect";

export const loadCircleDocument = Effect.fn("meilisearch.loadCircleDocument")(function* (
  teamId: string,
) {
  const db = yield* PrismaService;
  const { getFileIfKey } = yield* S3Service;

  const team = yield* db.team
    .findUnique({ where: { id: teamId } })
    .pipe(Effect.map(Option.fromNullable));

  return yield* Option.match(team, {
    onNone: () => Effect.succeed(Option.none()),
    onSome: (circle) =>
      getFileIfKey({ key: circle.image }).pipe(
        Effect.map((image) =>
          Option.some({
            id: circle.id,
            name: circle.name,
            emoji: circle.emoji,
            slug: circle.slug,
            image,
            orgId: circle.orgId,
          }),
        ),
      ),
  });
});
