import { PrismaService } from "@reintersect/database";
import { Array, Effect, Option } from "effect";
import { type AgentConversationUserMessageRow, userMessageToMarkdown } from "./eventsToUiMessages";

interface AttributionEvent {
  readonly userMessage: { readonly authorId: string } | null;
  readonly assistantMessage: { readonly triggeredById: string | null } | null;
}

export const commitInitiatorFromHistory = (events: ReadonlyArray<AttributionEvent>) => {
  const newestFirst = Array.reverse(events);
  const sender = Array.findFirst(newestFirst, (event) => event.userMessage !== null);
  const continuation = Array.findFirst(newestFirst, (event) => event.assistantMessage !== null);

  return (
    Option.getOrUndefined(sender)?.userMessage?.authorId ??
    Option.getOrUndefined(continuation)?.assistantMessage?.triggeredById ??
    undefined
  );
};

interface ResolveCommitInitiatorOptions {
  readonly conversationId: string;
  readonly history: ReadonlyArray<{
    readonly userMessage: (AgentConversationUserMessageRow & { readonly authorId: string }) | null;
    readonly assistantMessage: { readonly triggeredById: string | null } | null;
  }>;
  readonly checkpointSortPath?: string;
  readonly attributeSenders: boolean;
  readonly codingEnabled: boolean;
}

export const resolveCommitInitiator = Effect.fn("ai.resolveCommitInitiator")(function* (
  options: ResolveCommitInitiatorOptions,
) {
  const db = yield* PrismaService;

  const visibleHistory = options.history.filter(
    (event) =>
      event.userMessage === null ||
      userMessageToMarkdown({
        row: event.userMessage,
        attributeSenders: options.attributeSenders,
        codingEnabled: options.codingEnabled,
      }).length > 0,
  );
  const historyInitiator = commitInitiatorFromHistory(visibleHistory);
  const historyUserInitiator = Option.getOrUndefined(
    Array.findLast(visibleHistory, ({ userMessage }) => userMessage !== null),
  )?.userMessage?.authorId;
  const compactedEvents = yield* historyUserInitiator === undefined &&
  options.checkpointSortPath !== undefined
    ? db.memberAgentConversationEvent.findMany({
        where: {
          conversationId: options.conversationId,
          parentId: null,
          sortPath: { lt: options.checkpointSortPath },
          userMessageId: { not: null },
          OR: [{ queuedMessage: null }, { queuedMessage: { status: "Consumed" } }],
        },
        orderBy: [{ sortPath: "asc" }, { id: "asc" }],
        select: {
          userMessage: {
            include: {
              author: { select: { user: { select: { firstName: true, lastName: true } } } },
              attachments: {
                select: { position: true, fileUpload: { select: { objectUrl: true } } },
              },
            },
          },
        },
      })
    : Effect.succeed([]);
  const compactedInitiator = Option.getOrUndefined(
    Array.findLast(
      compactedEvents,
      ({ userMessage }) =>
        userMessage !== null &&
        userMessageToMarkdown({
          row: userMessage,
          attributeSenders: options.attributeSenders,
          codingEnabled: options.codingEnabled,
        }).length > 0,
    ),
  )?.userMessage?.authorId;

  return historyUserInitiator ?? compactedInitiator ?? historyInitiator;
});
