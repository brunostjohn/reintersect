import type { PostWindowStart } from "#memory/postWindow";
import { AgentMemory } from "@reintersect/agent-memory";
import { PrismaService } from "@reintersect/database";
import { Effect, Option } from "effect";
import { PUBLISHED_COMMENT } from "#lib/publishedMessages";
import { REPLY_EVENT_SELECT } from "#memory/postEntries";
import { rewindForDrift } from "#memory/postWindow";
import { memoryWindowHash } from "#memory/watermark";

const POST_WINDOW_MAX_EVENTS = 150;

export const loadPostMemoryWindow = Effect.fn("memory.postSource.window")(function* (
  postId: string,
  cutoff?: Date,
) {
  const db = yield* PrismaService;
  const agentMemory = yield* AgentMemory;

  const cursor = yield* agentMemory.cursors.forPost(postId);
  const expectedSortPath = Option.getOrNull(
    Option.flatMap(cursor, ({ lastExtractedSortPath }) =>
      Option.fromNullable(lastExtractedSortPath),
    ),
  );
  const start = yield* Option.match(cursor, {
    onNone: () => Effect.succeed({ after: null, includePost: true } satisfies PostWindowStart),
    onSome: ({ lastExtractedAt, lastExtractedSortPath }) =>
      lastExtractedSortPath === null || lastExtractedAt === null
        ? Effect.succeed({
            after: lastExtractedSortPath,
            includePost: false,
          } satisfies PostWindowStart)
        : rewindForDrift({ cutoff, lastExtractedAt, lastExtractedSortPath, postId }),
  });
  const events = yield* db.teamMessageBoardPostEvent.findMany({
    where: {
      rootPostId: postId,
      kind: "reply",
      reply: {
        ...PUBLISHED_COMMENT,
        ...(cutoff === undefined ? {} : { createdAt: { lte: cutoff } }),
      },
      ...(start.after === null ? {} : { sortPath: { gt: start.after } }),
    },
    orderBy: [{ sortPath: "asc" }, { id: "asc" }],
    take: POST_WINDOW_MAX_EVENTS,
    select: REPLY_EVENT_SELECT,
  });
  const windowHash = memoryWindowHash(
    start.includePost ? [{ id: postId }, ...events] : events.map(({ id }) => ({ id })),
  );
  const rewound = start.after !== expectedSortPath;

  return {
    events,
    expectedSortPath,
    includePost: start.includePost,
    unchanged:
      !rewound &&
      Option.match(cursor, {
        onNone: () => false,
        onSome: ({ lastWindowHash }) => lastWindowHash === windowHash,
      }),
    windowHash,
  };
});
