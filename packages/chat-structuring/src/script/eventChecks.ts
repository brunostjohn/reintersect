import type { ScriptCorrectionAction, ScriptEvent, ScriptMessage } from "./events.ts";
import type { ChatScript } from "./schema.ts";
import type { ScriptIndex } from "./types.ts";
import { Array, HashSet, Match, Option, pipe } from "effect";
import { SMALLTALK } from "#contract/index";

interface EventContext {
  readonly index: ScriptIndex;
  readonly position: number;
}

export const check = (ok: boolean, issue: string) => (ok ? [] : [issue]);

export const indexScript = (script: ChatScript): ScriptIndex => ({
  people: HashSet.fromIterable(Array.map(script.people, ({ id }) => id)),
  circles: HashSet.fromIterable(Array.map(script.circles, ({ id }) => id)),
  conversations: new Map(Array.map(script.conversations, (entry) => [entry.key, entry] as const)),
  messages: new Map(
    Array.filterMap(script.events, (event, index) =>
      event.kind === "message" ? Option.some([event.id, [event, index]] as const) : Option.none(),
    ),
  ),
});

export const knownConversation = (index: ScriptIndex, label: string) => (key: string) =>
  check(index.conversations.has(key), `${label}: unknown conversation ${key}`);

const isEarlier = ({ index, position }: EventContext, messageId: string) =>
  pipe(
    Option.fromNullable(index.messages.get(messageId)),
    Option.exists(([, at]) => at < position),
  );

const earlierMessage = (context: EventContext, label: string) => (messageId: string) =>
  check(isEarlier(context, messageId), `${label}: unknown message ${messageId}`);

const knownPerson = (index: ScriptIndex, label: string) => (personId: string) =>
  check(HashSet.has(index.people, personId), `${label}: unknown person ${personId}`);

const messageIssues = (context: EventContext, message: ScriptMessage) => {
  const { index } = context;
  const label = `message ${message.id}`;
  const home = Option.fromNullable(index.conversations.get(message.gold));

  return [
    ...check(HashSet.has(index.people, message.authorId), `${label}: unknown author`),
    ...check(HashSet.has(index.circles, message.circleId), `${label}: unknown circle`),
    ...check(
      message.gold === SMALLTALK || Option.isSome(home),
      `${label}: gold ${message.gold} is not a conversation`,
    ),
    ...check(
      !Option.exists(home, ({ circleId }) => circleId !== message.circleId),
      `${label}: gold conversation lives in another circle`,
    ),
    ...check(
      message.replyToId === undefined || isEarlier(context, message.replyToId),
      `${label}: reply target must be an earlier message`,
    ),
    ...check(
      message.threadRootId === undefined || isEarlier(context, message.threadRootId),
      `${label}: thread root must be an earlier message`,
    ),
    ...Array.flatMap(message.mentions, knownPerson(index, `${label} mention`)),
  ];
};

const correctionIssues = (context: EventContext, action: ScriptCorrectionAction) => {
  const conversation = (label: string) => knownConversation(context.index, label);

  return Match.value(action).pipe(
    Match.discriminatorsExhaustive("action")({
      move: ({ messageId, to }) => [
        ...earlierMessage(context, "move")(messageId),
        ...conversation("move")(to),
      ],
      unfile: ({ messageId }) => earlierMessage(context, "unfile")(messageId),
      rename: (rename) => conversation("rename")(rename.conversation),
      status: (status) => conversation("status")(status.conversation),
      merge: (merge) => [
        ...conversation("merge")(merge.conversation),
        ...conversation("merge")(merge.into),
      ],
      split: ({ messageId, into }) => [
        ...earlierMessage(context, "split")(messageId),
        ...conversation("split")(into),
      ],
      confirmAgreed: (agreed) => conversation("confirm")(agreed.conversation),
      dismissAgreed: (agreed) => conversation("dismiss")(agreed.conversation),
    }),
  );
};

export const eventIssues = (index: ScriptIndex) => (event: ScriptEvent, position: number) => {
  const context = { index, position };

  return Match.value(event).pipe(
    Match.discriminatorsExhaustive("kind")({
      message: (message) => messageIssues(context, message),
      reaction: ({ messageId, actorId }) => [
        ...earlierMessage(context, "reaction")(messageId),
        ...knownPerson(index, "reaction")(actorId),
      ],
      edit: ({ messageId }) => earlierMessage(context, "edit")(messageId),
      delete: ({ messageId }) => earlierMessage(context, "delete")(messageId),
      correction: ({ actorId, correction }) => [
        ...knownPerson(index, "correction")(actorId),
        ...correctionIssues(context, correction),
      ],
      agentRun: (run) => knownConversation(index, "agentRun")(run.conversation),
      resource: (resource) => knownConversation(index, "resource")(resource.conversation),
      decision: (decision) => knownConversation(index, "decision")(decision.conversation),
      call: ({ circleId, state, topics }) => [
        ...check(HashSet.has(index.circles, circleId), `call: unknown circle ${circleId}`),
        ...check(state === "ended" || topics.length === 0, "call: only an ended call has topics"),
        ...Array.flatMap(topics, (topic) =>
          knownConversation(index, "call topic")(topic.conversation),
        ),
      ],
    }),
  );
};
