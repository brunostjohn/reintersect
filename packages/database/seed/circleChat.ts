import type { PrismaClient } from "@reintersect/database/generatedClient";
import { writeConversationSurface } from "@reintersect/database/circleChat/prisma";
import { PrismaClientService, PrismaService } from "@reintersect/database/effect";
import { Array, Effect, Option, pipe, Schema } from "effect";

const SeedTitleSchema = Schema.Struct({
  content: Schema.Array(
    Schema.Struct({
      content: Schema.optionalWith(Schema.Array(Schema.Struct({ text: Schema.String })), {
        default: () => [],
      }),
    }),
  ),
});

interface SeedTitleSource {
  readonly title: unknown;
  readonly aiGeneratedTitle: string | null;
}

const seedSurfaceTitle = ({ title, aiGeneratedTitle }: SeedTitleSource) =>
  pipe(
    Schema.decodeUnknownOption(SeedTitleSchema)(title),
    Option.map(({ content }) =>
      Array.join(
        Array.map(content, (paragraph) =>
          Array.join(
            Array.map(paragraph.content, (node) => node.text),
            "",
          ),
        ),
        " ",
      )
        .replace(/\s+/g, " ")
        .trim(),
    ),
    Option.filter((titleText) => titleText !== ""),
    Option.match({
      onSome: (titleText) => ({ titleText, titleSource: "person" as const }),
      onNone: () => ({
        titleText: aiGeneratedTitle?.trim() ?? "",
        titleSource: "machine" as const,
      }),
    }),
  );

export const writeSeedConversationSurfaces = Effect.fn("seed.writeConversationSurfaces")(function* (
  teamIds: ReadonlyArray<string>,
) {
  const db = yield* PrismaService;

  const posts = yield* db.teamMessageBoardPost.findMany({
    where: { teamId: { in: [...teamIds] } },
    orderBy: { id: "asc" },
    select: { id: true, title: true, aiGeneratedTitle: true, feedEvent: { select: { id: true } } },
  });

  yield* Effect.forEach(
    posts,
    ({ id, title, aiGeneratedTitle, feedEvent }) =>
      writeConversationSurface({
        postId: id,
        title: seedSurfaceTitle({ title, aiGeneratedTitle }),
        feedEventId: Option.map(Option.fromNullable(feedEvent), (event) => event.id),
      }),
    { discard: true },
  );
});

export const seedConversationSurfaces = (db: PrismaClient, teamIds: ReadonlyArray<string>) =>
  writeSeedConversationSurfaces(teamIds).pipe(
    Effect.provide(PrismaService.Default),
    Effect.provideService(PrismaClientService, db),
    Effect.runPromise,
  );
