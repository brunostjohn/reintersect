import type { ScriptMessage } from "./events.ts";
import type { ChatScript } from "./schema.ts";
import type { ScriptIndex } from "./types.ts";
import { Array, Either, HashSet, Option, pipe, Record, Schema } from "effect";
import { SMALLTALK } from "#contract/index";
import { check, eventIssues, indexScript, knownConversation } from "./eventChecks.ts";
import { isScriptMessage } from "./timeline.ts";

export class ChatScriptInvalidError extends Schema.TaggedError<ChatScriptInvalidError>()(
  "ChatScriptInvalidError",
  { scriptId: Schema.String, issues: Schema.NonEmptyArray(Schema.String) },
) {}

const duplicates = (label: string, ids: ReadonlyArray<string>) =>
  pipe(
    Array.groupBy(ids, (id) => id),
    Record.filter((group) => group.length > 1),
    Record.keys,
    Array.map((id) => `duplicate ${label} ${id}`),
  );

const ordering = (script: ChatScript) =>
  Array.filterMap(Array.zip(script.events, Array.drop(script.events, 1)), ([previous, next]) =>
    next.atMs < previous.atMs
      ? Option.some(`events out of order at ${next.atMs}ms`)
      : Option.none(),
  );

const coverage = (script: ChatScript, index: ScriptIndex) => {
  const golds = HashSet.fromIterable(
    Array.map(Array.fromIterable(index.messages.values()), ([message]) => message.gold),
  );

  return Array.filterMap(script.conversations, ({ key }) =>
    HashSet.has(golds, key) ? Option.none() : Option.some(`conversation ${key} has no messages`),
  );
};

const expectationIssues = (script: ChatScript, index: ScriptIndex) => [
  ...Array.flatMap(script.expectations.status, ({ conversation, waitingOn }) => [
    ...knownConversation(index, "status expectation")(conversation),
    ...Array.flatMap(waitingOn, (id) =>
      check(HashSet.has(index.people, id), `status expectation: unknown person ${id}`),
    ),
  ]),
  ...Array.flatMap(script.expectations.agreed, ({ conversation, evidenceMessageIds }) => [
    ...knownConversation(index, "agreed expectation")(conversation),
    ...Array.flatMap(evidenceMessageIds, (id) =>
      check(index.messages.has(id), `agreed expectation: unknown message ${id}`),
    ),
  ]),
  ...Array.flatMap(script.expectations.proactive, ({ conversation }) =>
    knownConversation(index, "proactive expectation")(conversation),
  ),
];

const personMovesToGold = (script: ChatScript, message: ScriptMessage) =>
  Array.some(
    script.events,
    (event) =>
      event.kind === "correction" &&
      event.correction.action === "move" &&
      event.correction.messageId === message.id &&
      event.correction.to === message.gold,
  );

const mistakeIssues = (script: ChatScript, index: ScriptIndex) =>
  Array.flatMap(script.mistakes, ({ messageId, assignedTo, fixedBy }) =>
    pipe(
      Option.fromNullable(index.messages.get(messageId)),
      Option.match({
        onNone: () => [`mistake: unknown message ${messageId}`],
        onSome: ([message]) => [
          ...check(assignedTo !== message.gold, `mistake ${messageId}: matches gold`),
          ...check(
            assignedTo === SMALLTALK || index.conversations.has(assignedTo),
            `mistake ${messageId}: unknown conversation ${assignedTo}`,
          ),
          ...check(
            fixedBy === "recheck" || personMovesToGold(script, message),
            `mistake ${messageId}: no person move to gold`,
          ),
        ],
      }),
    ),
  );

export const scriptIssues = (script: ChatScript) => {
  const index = indexScript(script);

  return [
    ...duplicates(
      "person",
      Array.map(script.people, ({ id }) => id),
    ),
    ...duplicates(
      "circle",
      Array.map(script.circles, ({ id }) => id),
    ),
    ...duplicates(
      "conversation",
      Array.map(script.conversations, ({ key }) => key),
    ),
    ...duplicates(
      "message",
      Array.map(Array.filter(script.events, isScriptMessage), ({ id }) => id),
    ),
    ...ordering(script),
    ...Array.flatMap(script.events, eventIssues(index)),
    ...coverage(script, index),
    ...expectationIssues(script, index),
    ...mistakeIssues(script, index),
  ];
};

export const validateScript = (script: ChatScript) =>
  Array.match(scriptIssues(script), {
    onEmpty: () => Either.right(script),
    onNonEmpty: (issues) =>
      Either.left(new ChatScriptInvalidError({ scriptId: script.id, issues })),
  });
