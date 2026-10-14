import type { ChatAttachment } from "@reintersect/chat-structuring/contract";
import type { ScriptInstance } from "./instances";
import { isEventKind, scriptMessages, sortByTime } from "@reintersect/chat-structuring/script";
import { CIRCLE_AGENT_ACTOR_ID } from "@reintersect/database/circleAgent";
import { Array, HashMap, HashSet, Option, pipe } from "effect";

export interface InstanceContext {
  readonly instance: ScriptInstance;
  readonly teamId: string;
  readonly organizationId: string;
  readonly organizerMemberId: string;
  readonly nowMs: number;
  readonly id: (key: string) => string;
}

export interface PlannedMessage {
  readonly scriptId: string;
  readonly id: string;
  readonly atMs: number;
  readonly createdAt: number;
  readonly personId: string;
  readonly actorId: string;
  readonly memberId: Option.Option<string>;
  readonly text: string;
  readonly editedAt: Option.Option<number>;
  readonly replyToScriptId: Option.Option<string>;
  readonly pinned: boolean;
  readonly gold: string;
  readonly mentions: ReadonlyArray<string>;
  readonly references: ReadonlyArray<string>;
  readonly attachments: ReadonlyArray<ChatAttachment>;
}

export interface PlannedReaction {
  readonly id: string;
  readonly messageScriptId: string;
  readonly personId: string;
  readonly emoji: string;
  readonly createdAt: number;
}

export const untilMs = ({ instance, nowMs }: InstanceContext) => nowMs - instance.startMs;

export const visibleEvents = (context: InstanceContext) =>
  Array.filter(context.instance.script.events, ({ atMs }) => atMs <= untilMs(context));

export const deletedScriptIds = (context: InstanceContext) =>
  HashSet.fromIterable(
    Array.map(
      Array.filter(visibleEvents(context), isEventKind("delete")),
      ({ messageId }) => messageId,
    ),
  );

const authorActor = (context: InstanceContext, personId: string) =>
  pipe(
    Array.findFirst(context.instance.script.people, ({ id }) => id === personId),
    Option.flatMap((person) =>
      person.kind === "agent"
        ? Option.some({ actorId: CIRCLE_AGENT_ACTOR_ID, memberId: Option.none<string>() })
        : Option.map(Option.fromNullable(context.instance.cast[personId]), ({ memberId }) => ({
            actorId: memberId,
            memberId: Option.some(memberId),
          })),
    ),
  );

export const messageDbId = (context: InstanceContext, scriptId: string) =>
  context.id(`message:${scriptId}`);

export const plannedMessages = (context: InstanceContext) => {
  const events = visibleEvents(context);
  const deleted = deletedScriptIds(context);
  const edits = HashMap.fromIterable(
    Array.map(
      sortByTime(Array.filter(events, isEventKind("edit"))),
      (edit) => [edit.messageId, edit] as const,
    ),
  );

  return Array.filterMap(scriptMessages(context.instance.script), (message) => {
    if (message.atMs > untilMs(context) || HashSet.has(deleted, message.id)) return Option.none();

    const edit = HashMap.get(edits, message.id);

    return Option.map(
      authorActor(context, message.authorId),
      ({ actorId, memberId }): PlannedMessage => ({
        scriptId: message.id,
        id: messageDbId(context, message.id),
        atMs: message.atMs,
        createdAt: context.instance.startMs + message.atMs,
        personId: message.authorId,
        actorId,
        memberId,
        text: Option.match(edit, { onNone: () => message.text, onSome: ({ text }) => text }),
        editedAt: Option.map(edit, ({ atMs }) => context.instance.startMs + atMs),
        replyToScriptId: Option.fromNullable(message.replyToId ?? message.threadRootId),
        pinned: message.pane || message.threadRootId !== undefined,
        gold: message.gold,
        mentions: message.mentions,
        references: message.references,
        attachments: message.attachments,
      }),
    );
  });
};

export const plannedReactions = (
  context: InstanceContext,
  messages: ReadonlyArray<PlannedMessage>,
) => {
  const present = HashSet.fromIterable(Array.map(messages, ({ scriptId }) => scriptId));

  return pipe(
    Array.filter(visibleEvents(context), isEventKind("reaction")),
    Array.filter(({ messageId }) => HashSet.has(present, messageId)),
    Array.dedupeWith(
      (a, b) => a.messageId === b.messageId && a.actorId === b.actorId && a.emoji === b.emoji,
    ),
    Array.map(
      (reaction): PlannedReaction => ({
        id: context.id(`reaction:${reaction.messageId}:${reaction.actorId}:${reaction.emoji}`),
        messageScriptId: reaction.messageId,
        personId: reaction.actorId,
        emoji: reaction.emoji,
        createdAt: context.instance.startMs + reaction.atMs,
      }),
    ),
  );
};
