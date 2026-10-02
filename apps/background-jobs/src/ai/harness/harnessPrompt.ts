import type { AgentConversationUserMessageRow } from "#ai/eventsToUiMessages";
import type { RenderSystemEventOptions } from "#ai/renderSystemEvent";
import type { HarnessContextBlock } from "./harnessContext";
import { COMPACTION_SYSTEM_EVENT_KIND, PrismaService } from "@reintersect/database";
import { Array, Effect, HashSet, Option, pipe, String } from "effect";
import { systemEventToMarkdown, userMessageToMarkdown } from "#ai/eventsToUiMessages";
import { renderSystemEvent } from "#ai/renderSystemEvent";
import { HarnessSessions } from "#services/harnessSessions";

const BLOCK_SEPARATOR = "\n\n";

export interface HarnessPromptCursor {
  readonly deliveredThrough: string | null;
  readonly contextDigest: string | null;
}

export interface HarnessPrompt {
  readonly text: string;
  readonly hasInput: boolean;
  readonly since: Option.Option<string>;
  readonly deliveredThrough: Option.Option<string>;
  readonly contextDigest: Option.Option<string>;
  readonly eventIds: ReadonlyArray<string>;
}

interface PromptEventRow {
  readonly sortPath: string;
  readonly userMessage: AgentConversationUserMessageRow | null;
  readonly systemEvent: RenderSystemEventOptions["event"] | null;
}

interface RenderPromptEventOptions {
  readonly conversation: RenderSystemEventOptions["chat"];
  readonly attributeSenders: boolean;
  readonly event: PromptEventRow;
}

const renderPromptEvent = Effect.fn("ai.harness.renderPromptEvent")(function* ({
  conversation,
  attributeSenders,
  event,
}: RenderPromptEventOptions) {
  if (event.userMessage !== null) {
    return Option.liftPredicate(
      userMessageToMarkdown({ row: event.userMessage, attributeSenders, codingEnabled: true }),
      String.isNonEmpty,
    );
  }
  if (event.systemEvent === null) return Option.none<string>();

  return yield* renderSystemEvent({
    chat: conversation,
    event: event.systemEvent,
    sortPath: event.sortPath,
    attributeSenders,
    codingEnabled: true,
  }).pipe(
    Effect.map((rendered) =>
      Option.map(
        Option.liftPredicate(rendered, ({ body }) => String.isNonEmpty(body)),
        systemEventToMarkdown,
      ),
    ),
    Effect.catchTag("SystemEventDataInvalidError", ({ systemEventId, kind }) =>
      Effect.logWarning("Left an unreadable system event out of the agent prompt", {
        conversationId: conversation.id,
        systemEventId,
        kind,
      }).pipe(Effect.as(Option.none<string>())),
    ),
  );
});

const promptEventsAfter = (conversationId: string, after: Option.Option<string>) => ({
  conversationId,
  parentId: null,
  ...Option.match(after, {
    onNone: () => ({}),
    onSome: (sortPath) => ({ sortPath: { gt: sortPath } }),
  }),
  OR: [
    { userMessageId: { not: null } },
    { systemEvent: { kind: { not: COMPACTION_SYSTEM_EVENT_KIND } } },
  ],
});

const PROMPT_EVENT_ORDER = [{ sortPath: "asc" as const }, { id: "asc" as const }];

export interface BuildHarnessPromptOptions {
  readonly conversation: RenderSystemEventOptions["chat"];
  readonly attributeSenders: boolean;
  readonly cursor: Option.Option<HarnessPromptCursor>;
  readonly context: Option.Option<HarnessContextBlock>;
  readonly prefix?: string;
  readonly fallback?: string;
}

export const buildHarnessPrompt = Effect.fn("ai.harness.buildPrompt")(function* ({
  conversation,
  attributeSenders,
  cursor,
  context,
  prefix,
  fallback,
}: BuildHarnessPromptOptions) {
  const db = yield* PrismaService;

  const since = Option.flatMapNullable(cursor, (row) => row.deliveredThrough);
  const storedDigest = Option.flatMapNullable(cursor, (row) => row.contextDigest);
  const events = yield* db.memberAgentConversationEvent.findMany({
    where: promptEventsAfter(conversation.id, since),
    orderBy: PROMPT_EVENT_ORDER,
    include: {
      userMessage: {
        include: {
          author: { select: { user: { select: { firstName: true, lastName: true } } } },
          attachments: { orderBy: { position: "asc" }, include: { fileUpload: true } },
        },
      },
      systemEvent: true,
    },
  });

  const messages = yield* Effect.forEach(events, (event) =>
    renderPromptEvent({ conversation, attributeSenders, event }),
  ).pipe(Effect.map(Array.getSomes));
  const changedContext = Option.filter(
    context,
    ({ digest }) => !Option.contains(storedDigest, digest),
  );
  const lead = Option.orElse(Option.filter(Option.fromNullable(prefix), String.isNonEmpty), () =>
    Option.filter(Option.fromNullable(fallback), () => Array.isEmptyReadonlyArray(messages)),
  );

  yield* Effect.annotateCurrentSpan({
    "harness.prompt.events": events.length,
    "harness.prompt.context_sent": Option.isSome(changedContext),
    "harness.prompt.lead": Option.isSome(lead),
  });

  return {
    text: Array.join(
      [
        ...Option.toArray(lead),
        ...Option.toArray(Option.map(changedContext, ({ text }) => text)),
        ...messages,
      ],
      BLOCK_SEPARATOR,
    ),
    hasInput: Array.isNonEmptyReadonlyArray(messages) || Option.isSome(lead),
    since,
    deliveredThrough: Option.map(Array.last(events), ({ sortPath }) => sortPath),
    contextDigest: Option.map(changedContext, ({ digest }) => digest),
    eventIds: Array.map(events, ({ id }) => id),
  } satisfies HarnessPrompt;
});

interface SteeredThroughOptions {
  readonly conversationId: string;
  readonly prompt: HarnessPrompt;
  readonly steered: HashSet.HashSet<string>;
}

const steeredThrough = Effect.fn("ai.harness.steeredThrough")(function* ({
  conversationId,
  prompt,
  steered,
}: SteeredThroughOptions) {
  const db = yield* PrismaService;

  const later = yield* db.memberAgentConversationEvent.findMany({
    where: promptEventsAfter(
      conversationId,
      Option.orElse(prompt.deliveredThrough, () => prompt.since),
    ),
    orderBy: PROMPT_EVENT_ORDER,
    select: { id: true, sortPath: true },
  });

  return pipe(
    Array.takeWhile(later, ({ id }) => HashSet.has(steered, id)),
    Array.last,
    Option.map(({ sortPath }) => sortPath),
    Option.orElse(() => prompt.deliveredThrough),
  );
});

export interface RecordHarnessPromptDeliveryOptions {
  readonly conversationId: string;
  readonly prompt: HarnessPrompt;
  readonly steered: HashSet.HashSet<string>;
}

export const recordHarnessPromptDelivery = Effect.fn("ai.harness.recordPromptDelivery")(function* ({
  conversationId,
  prompt,
  steered,
}: RecordHarnessPromptDeliveryOptions) {
  const sessions = yield* HarnessSessions;

  const deliveredThrough = yield* Effect.if(HashSet.size(steered) === 0, {
    onTrue: () => Effect.succeed(prompt.deliveredThrough),
    onFalse: () => steeredThrough({ conversationId, prompt, steered }),
  });

  yield* Effect.transposeMapOption(deliveredThrough, (through) =>
    sessions.advanceCursor({ conversationId, deliveredThrough: through }),
  );
  yield* Effect.transposeMapOption(prompt.contextDigest, (contextDigest) =>
    sessions.recordContextDigest({ conversationId, contextDigest }),
  );
});
