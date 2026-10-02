import { agentConversationAccessibleBy, PrismaService } from "@reintersect/database";
import { NotFoundError } from "@reintersect/effect/errors";
import { Effect, Option } from "effect";
import { CurrentPaid } from "#middleware/paid/definition";

const TASK_PART_CHUNK_PAGE_SIZE = 16;
const TASK_OUTPUT_CHUNK_PAGE_SIZE = 32;

interface ReadableTaskOptions {
  readonly conversationId: string;
  readonly taskId: string;
}

interface AgentTaskChunksOptions extends ReadableTaskOptions {
  readonly afterCursor: number;
}

const readableTask = Effect.fn("chat.readableTask")(function* ({
  conversationId,
  taskId,
}: ReadableTaskOptions) {
  const db = yield* PrismaService;
  const { member, org, user } = yield* CurrentPaid;

  return yield* db.memberAgentConversationTask
    .findFirst({
      where: {
        id: taskId,
        conversationId,
        conversation: agentConversationAccessibleBy({
          memberId: member.id,
          orgId: org.id,
          userId: user.id,
        }),
      },
      select: { id: true },
    })
    .pipe(
      Effect.catchTag("PrismaConnectionError", (error) => Effect.die(error)),
      Effect.andThen(Option.fromNullable),
      Effect.catchTag(
        "NoSuchElementException",
        () => new NotFoundError({ message: "Task not found" }),
      ),
    );
});

interface ChunkPageOptions {
  readonly afterCursor: number;
  readonly size: number;
}

const page = <A extends { readonly cursor: number }>(
  chunks: ReadonlyArray<A>,
  { afterCursor, size }: ChunkPageOptions,
) => ({
  chunks,
  cursor: chunks.at(-1)?.cursor ?? afterCursor,
  hasMore: chunks.length === size,
});

export const agentTaskParts = Effect.fn("chat.agentTaskParts")(function* (
  options: AgentTaskChunksOptions,
) {
  const db = yield* PrismaService;

  const task = yield* readableTask(options);
  const chunks = yield* db.memberAgentConversationTaskPartChunk
    .findMany({
      where: { taskId: task.id, cursor: { gt: options.afterCursor } },
      orderBy: { cursor: "asc" },
      take: TASK_PART_CHUNK_PAGE_SIZE,
      select: { cursor: true, parts: true },
    })
    .pipe(Effect.catchTag("PrismaConnectionError", (error) => Effect.die(error)));

  return page(chunks, { afterCursor: options.afterCursor, size: TASK_PART_CHUNK_PAGE_SIZE });
});

export const agentTaskOutput = Effect.fn("chat.agentTaskOutput")(function* (
  options: AgentTaskChunksOptions,
) {
  const db = yield* PrismaService;

  const task = yield* readableTask(options);
  const chunks = yield* db.memberAgentConversationTaskOutputChunk
    .findMany({
      where: { taskId: task.id, cursor: { gt: options.afterCursor } },
      orderBy: { cursor: "asc" },
      take: TASK_OUTPUT_CHUNK_PAGE_SIZE,
      select: { cursor: true, stream: true, content: true },
    })
    .pipe(Effect.catchTag("PrismaConnectionError", (error) => Effect.die(error)));

  return page(chunks, { afterCursor: options.afterCursor, size: TASK_OUTPUT_CHUNK_PAGE_SIZE });
});
