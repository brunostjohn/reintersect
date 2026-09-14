import { PrismaService } from "@reintersect/database";
import { Array, Effect, Option, pipe } from "effect";
import { userMessageToMarkdown } from "#ai/eventsToUiMessages";
import { CHARS_PER_TOKEN } from "./estimate";

export const RETAINED_USER_MESSAGES_TOKEN_BUDGET = 20_000;

const TRUNCATION_MARKER = "\n[truncated]";

interface BudgetWalk {
  readonly remaining: number;
  readonly kept: readonly string[];
  readonly stopped: boolean;
}

const nextWalk = (walk: BudgetWalk, text: string): BudgetWalk => {
  if (walk.stopped) return walk;

  const tokens = Math.ceil(text.length / CHARS_PER_TOKEN);

  if (tokens <= walk.remaining) {
    return { remaining: walk.remaining - tokens, kept: [...walk.kept, text], stopped: false };
  }
  if (walk.remaining <= 0) return { ...walk, stopped: true };

  return {
    remaining: 0,
    kept: [...walk.kept, `${text.slice(0, walk.remaining * CHARS_PER_TOKEN)}${TRUNCATION_MARKER}`],
    stopped: true,
  };
};

export const budgetRetainedUserMessages = (texts: readonly string[], budgetTokens: number) => {
  const unspent: BudgetWalk = { remaining: budgetTokens, kept: [], stopped: false };
  return pipe(texts, Array.reverse, Array.reduce(unspent, nextWalk), ({ kept }) =>
    Array.reverse(kept),
  );
};

export interface LoadRetainedUserMessagesOptions {
  readonly conversationId: string;
  readonly beforeSortPath: string;
  readonly attributeSenders: boolean;
  readonly codingEnabled?: boolean;
}

export const loadRetainedUserMessages = Effect.fn("ai.compaction.loadRetainedUserMessages")(
  function* ({
    conversationId,
    beforeSortPath,
    attributeSenders,
    codingEnabled,
  }: LoadRetainedUserMessagesOptions) {
    const db = yield* PrismaService;

    const events = yield* db.memberAgentConversationEvent.findMany({
      where: { conversationId, userMessageId: { not: null }, sortPath: { lt: beforeSortPath } },
      orderBy: [{ sortPath: "asc" }, { id: "asc" }],
      include: {
        userMessage: {
          include: {
            author: { select: { user: { select: { firstName: true, lastName: true } } } },
            attachments: { orderBy: { position: "asc" }, include: { fileUpload: true } },
          },
        },
      },
    });
    const texts = Array.filterMap(events, (event) =>
      pipe(
        Option.fromNullable(event.userMessage),
        Option.map((row) => userMessageToMarkdown({ row, attributeSenders, codingEnabled })),
        Option.filter((text) => text.length > 0),
      ),
    );

    return budgetRetainedUserMessages(texts, RETAINED_USER_MESSAGES_TOKEN_BUDGET);
  },
);
