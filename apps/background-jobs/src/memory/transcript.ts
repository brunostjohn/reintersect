import type { RenderedSystemEvent, RenderSystemEventOptions } from "#ai/renderSystemEvent";
import type {
  MemoryConversationEvent,
  MemoryEntryPlacement,
  RenderedMemoryEntry,
} from "#memory/types";
import { COMPACTION_SYSTEM_EVENT_KIND } from "@reintersect/database";
import { CompactionSystemEventDataSchema } from "@reintersect/effect/schema";
import {
  neutralizeSystemMetadataSentinel,
  redactSecrets,
  stripSystemMetadata,
} from "@reintersect/effect/utils";
import { Array, Effect, Option, pipe, Schema } from "effect";
import { systemEventToMarkdown, userMessageToMarkdown } from "#ai/eventsToUiMessages";
import { renderSystemEvent } from "#ai/renderSystemEvent";
import { observedOnFor } from "#memory/observedOn";
import { conversationAttachments, withAttachmentBlock } from "#memory/sourceAttachments";

export const PRIOR_MESSAGE_MAX_CHARS = 400;

export interface RenderMemoryTranscriptOptions {
  readonly chat: RenderSystemEventOptions["chat"];
  readonly events: ReadonlyArray<MemoryConversationEvent>;
  readonly placement?: MemoryEntryPlacement;
  readonly sensitiveValues: ReadonlyArray<string>;
  readonly timeZoneFor?: (memberId: string | null) => string | undefined;
}

const safeText = (text: string, sensitiveValues: ReadonlyArray<string>) =>
  neutralizeSystemMetadataSentinel(redactSecrets(text, sensitiveValues)).trim();

interface TextBearingPart {
  readonly type: string;
  readonly text?: string;
}

const StoredMessageParts = Schema.Struct({
  parts: Schema.Array(Schema.Struct({ type: Schema.String, text: Schema.optional(Schema.String) })),
});

export const assistantText = (parts: ReadonlyArray<TextBearingPart>) =>
  pipe(
    parts,
    Array.filterMap(({ type, text }) =>
      type === "text" ? Option.fromNullable(text) : Option.none(),
    ),
    Array.filter((text) => text.trim().length > 0),
    Array.join("\n\n"),
  );

export const clip = (text: string, limit: number) =>
  text.length <= limit ? text : `${text.slice(0, limit)} [truncated]`;

interface EntryOptions {
  readonly conversationId: string;
  readonly event: MemoryConversationEvent;
  readonly placement: MemoryEntryPlacement;
  readonly sensitiveValues: ReadonlyArray<string>;
  readonly timeZoneFor: (memberId: string | null) => string | undefined;
}

const userEntry = ({
  conversationId,
  event,
  placement,
  sensitiveValues,
  timeZoneFor,
}: EntryOptions) =>
  pipe(
    Option.fromNullable(event.userMessage),
    Option.flatMap((row) =>
      pipe(
        safeText(
          withAttachmentBlock(
            stripSystemMetadata(userMessageToMarkdown({ row, attributeSenders: false })),
            placement === "new" ? conversationAttachments(row.attachments) : [],
          ),
          sensitiveValues,
        ),
        Option.liftPredicate((text) => text.length > 0),
        Option.map(
          (text): RenderedMemoryEntry => ({
            placement,
            eventId: event.id,
            sortPath: event.sortPath,
            role: "person",
            authorMemberId: row.authorId,
            servingRequestOfMemberId: null,
            observedOn: observedOnFor(row.createdAt, timeZoneFor(row.authorId)),
            context: false,
            evidenceFor: null,
            repositoryHandle: null,
            text,
            identity: {
              kind: "agentConversation",
              conversationId,
              messageId: row.id,
              eventId: event.id,
              authorMemberId: row.authorId,
            },
          }),
        ),
      ),
    ),
  );

const assistantEntry = ({
  conversationId,
  event,
  placement,
  sensitiveValues,
  timeZoneFor,
}: EntryOptions) =>
  pipe(
    Option.fromNullable(event.assistantMessage),
    Option.flatMap((row) =>
      pipe(
        Schema.decodeUnknownOption(StoredMessageParts)(row.message),
        Option.map(({ parts }) => safeText(assistantText(parts), sensitiveValues)),
        Option.filter((text) => text.length > 0),
        Option.map(
          (text): RenderedMemoryEntry => ({
            placement,
            eventId: event.id,
            sortPath: event.sortPath,
            role: "agent",
            authorMemberId: null,
            servingRequestOfMemberId: row.triggeredById,
            observedOn: observedOnFor(row.createdAt, timeZoneFor(row.triggeredById)),
            context: false,
            evidenceFor: null,
            repositoryHandle: null,
            text,
            identity: {
              kind: "agentConversation",
              conversationId,
              messageId: row.id,
              eventId: event.id,
              authorMemberId: null,
            },
          }),
        ),
      ),
    ),
  );

const compactionSummary = (event: RenderSystemEventOptions["event"]) =>
  Schema.decodeUnknown(CompactionSystemEventDataSchema)(event.data).pipe(
    Effect.map(
      (data): RenderedSystemEvent => ({
        id: event.id,
        kind: event.kind,
        body: data.status === "done" ? data.summary : "",
      }),
    ),
  );

interface SystemEntryOptions extends EntryOptions {
  readonly chat: RenderSystemEventOptions["chat"];
}

const systemEntry = Effect.fn("memory.transcript.system")(function* ({
  chat,
  conversationId,
  event,
  placement,
  sensitiveValues,
  timeZoneFor,
}: SystemEntryOptions) {
  const row = event.systemEvent;

  if (row === null) return Option.none<RenderedMemoryEntry>();

  const compaction = row.kind === COMPACTION_SYSTEM_EVENT_KIND;
  const rendered = yield* Effect.if(compaction, {
    onTrue: () => compactionSummary(row),
    onFalse: () =>
      renderSystemEvent({ chat, event: row, sortPath: event.sortPath, attributeSenders: false }),
  }).pipe(
    Effect.map((value): Option.Option<RenderedSystemEvent> => Option.some(value)),
    Effect.catchAll((cause) =>
      Effect.logWarning("Skipped a system event memory extraction cannot read", {
        cause,
        conversationId,
        systemEventId: row.id,
      }).pipe(Effect.as(Option.none<RenderedSystemEvent>())),
    ),
  );

  return pipe(
    rendered,
    Option.filter(({ body }) => body.length > 0),
    Option.flatMap(({ body, kind }) =>
      pipe(
        safeText(compaction ? body : systemEventToMarkdown({ kind, body }), sensitiveValues),
        Option.liftPredicate((text) => text.length > 0),
        Option.map(
          (text): RenderedMemoryEntry => ({
            placement: compaction ? "prior" : placement,
            eventId: event.id,
            sortPath: event.sortPath,
            role: "system",
            authorMemberId: null,
            servingRequestOfMemberId: null,
            observedOn: observedOnFor(row.createdAt, timeZoneFor(null)),
            context: true,
            evidenceFor: null,
            repositoryHandle: null,
            text: compaction ? clip(text, PRIOR_MESSAGE_MAX_CHARS) : text,
            identity: {
              kind: "agentConversation",
              conversationId,
              messageId: null,
              eventId: event.id,
              authorMemberId: null,
            },
          }),
        ),
      ),
    ),
  );
});

export const renderMemoryTranscript = Effect.fn("memory.transcript.render")(function* ({
  chat,
  events,
  placement = "new",
  sensitiveValues,
  timeZoneFor = () => undefined,
}: RenderMemoryTranscriptOptions) {
  const entries = yield* Effect.forEach(events, (event) => {
    const options = { conversationId: chat.id, event, placement, sensitiveValues, timeZoneFor };

    return pipe(
      userEntry(options),
      Option.orElse(() => assistantEntry(options)),
      Option.match({
        onSome: (entry) => Effect.succeed(Option.some(entry)),
        onNone: () => systemEntry({ ...options, chat }),
      }),
    );
  });

  return Array.getSomes(entries);
});
