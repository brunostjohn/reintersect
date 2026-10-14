import type { ChatMessage } from "#contract/index";
import type { ScriptEdit, ScriptReaction } from "./events.ts";
import type { ChatScript } from "./schema.ts";
import { Array, HashSet, Option, pipe, Record } from "effect";
import { eventsUntil, isEventKind, isScriptMessage, timestampAt } from "./timeline.ts";

const reactionsByMessage = (reactions: ReadonlyArray<ScriptReaction>) =>
  pipe(
    Array.groupBy(reactions, ({ messageId }) => messageId),
    Record.map((entries) =>
      pipe(
        Array.groupBy(entries, ({ emoji }) => emoji),
        Record.toEntries,
        Array.map(([emoji, byEmoji]) => ({
          emoji,
          actorIds: Array.dedupe(Array.map(byEmoji, ({ actorId }) => actorId)),
        })),
      ),
    ),
  );

const latestEdit = (edits: ReadonlyArray<ScriptEdit>) =>
  Record.map(
    Array.groupBy(edits, ({ messageId }) => messageId),
    (group) => Array.lastNonEmpty(group),
  );

export const chatMessagesAt = (script: ChatScript, atMs: number) => {
  const events = eventsUntil(script, atMs);
  const deleted = HashSet.fromIterable(
    Array.map(Array.filter(events, isEventKind("delete")), ({ messageId }) => messageId),
  );
  const edits = latestEdit(Array.filter(events, isEventKind("edit")));
  const reactions = reactionsByMessage(Array.filter(events, isEventKind("reaction")));
  const people = new Map(Array.map(script.people, (person) => [person.id, person.kind] as const));
  const circles = new Map(
    Array.map(script.circles, (circle) => [circle.id, circle.source] as const),
  );

  return Array.filterMap(Array.filter(events, isScriptMessage), (message) =>
    HashSet.has(deleted, message.id)
      ? Option.none()
      : Option.some<ChatMessage>({
          id: message.id,
          authorId: message.authorId,
          authorKind: people.get(message.authorId) ?? "member",
          createdAt: timestampAt(script, message.atMs),
          ...Option.match(Record.get(edits, message.id), {
            onNone: () => ({ text: message.text }),
            onSome: (edit) => ({ text: edit.text, editedAt: timestampAt(script, edit.atMs) }),
          }),
          ...(message.replyToId === undefined ? {} : { replyToId: message.replyToId }),
          ...(message.threadRootId === undefined ? {} : { threadRootId: message.threadRootId }),
          mentions: message.mentions,
          references: message.references,
          attachments: message.attachments,
          reactions: Option.getOrElse(Record.get(reactions, message.id), () => []),
          source: circles.get(message.circleId) ?? "native",
        }),
  );
};
