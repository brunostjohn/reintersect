import type { ChatMessage } from "@reintersect/chat-structuring/contract";
import type { ChatScript } from "@reintersect/chat-structuring/script";
import type { AmbientJevState } from "#circleChat/ambient/state";
import type { StructuringMessage } from "#circleChat/types";
import type { AmbientWindow } from "#evals/structuring/ambient/types";
import type { ConversationAtOptions } from "#evals/structuring/cardTasks/conversation";
import { displayName } from "@reintersect/chat-structuring/contract";
import { corpusById } from "@reintersect/chat-structuring/corpus";
import { scriptMessages } from "@reintersect/chat-structuring/script";
import { Array, Duration, Either, HashSet, Option, pipe } from "effect";
import {
  AMBIENT_JEV_STATE_EARLIER_MESSAGES,
  AMBIENT_JEV_STATE_LATEST_MESSAGES,
} from "#circleChat/ambient/questions";
import { ambientJevState } from "#circleChat/ambient/state";
import { AMBIENT_WINDOW } from "#circleChat/ambient/window";
import {
  conversationMessagesAt,
  goldTitleOf,
  peopleOf,
} from "#evals/structuring/cardTasks/conversation";
import { check } from "#evals/structuring/lanes/shared";

const CONTEXT_MESSAGES = AMBIENT_JEV_STATE_EARLIER_MESSAGES + AMBIENT_JEV_STATE_LATEST_MESSAGES;

export const AMBIENT_WINDOW_SPAN_MS = Duration.toMillis(AMBIENT_WINDOW.maximumDuration);

export interface BuiltAmbientWindow {
  readonly window: AmbientWindow;
  readonly state: AmbientJevState;
}

const structuringMessage =
  (script: ChatScript, conversation: string) =>
  (message: ChatMessage): StructuringMessage => ({
    message,
    filing: "machine",
    postId: conversation,
    authorName: displayName(peopleOf(script), message.authorId),
    member: Option.none(),
  });

const decidedAt = ({ script, conversation, atMs }: ConversationAtOptions) =>
  pipe(
    Array.findLast(
      script.expectations.agreed,
      (agreed) => agreed.conversation === conversation && agreed.atMs <= atMs,
    ),
    Option.map(({ statement }) => statement),
  );

const spanMs = (messages: ReadonlyArray<ChatMessage>) =>
  Option.getOrElse(
    Option.zipWith(
      Array.head(messages),
      Array.last(messages),
      (first, last) => Date.parse(last.createdAt) - Date.parse(first.createdAt),
    ),
    () => 0,
  );

interface FreshIssueOptions {
  readonly window: AmbientWindow;
  readonly script: ChatScript;
  readonly messages: ReadonlyArray<ChatMessage>;
}

const freshIssues = ({ window, script, messages }: FreshIssueOptions) => {
  const fresh = Array.takeRight(messages, window.fresh);
  const agents = HashSet.fromIterable(
    Array.filterMap(script.people, ({ id, kind }) =>
      Option.liftPredicate(id, () => kind === "agent"),
    ),
  );
  const agentMessages = HashSet.fromIterable(
    Array.filterMap(messages, ({ id, authorKind }) =>
      Option.liftPredicate(id, () => authorKind === "agent"),
    ),
  );

  return [
    ...check(
      window.fresh >= 1 && fresh.length === window.fresh,
      `fresh is ${window.fresh} but ${window.conversation} has ${messages.length} messages`,
    ),
    ...check(
      Array.every(fresh, ({ authorKind }) => authorKind === "member"),
      "a fresh message isn't from a person, so the ambient lane would never see it",
    ),
    ...check(
      !Array.some(fresh, ({ mentions, replyToId }) =>
        Array.some(
          [...mentions, ...Option.toArray(Option.fromNullable(replyToId))],
          (id) => HashSet.has(agents, id) || HashSet.has(agentMessages, id),
        ),
      ),
      "a fresh message mentions or replies to Reintersect, so the ambient lane would drop it",
    ),
    ...check(
      spanMs(fresh) <= AMBIENT_WINDOW_SPAN_MS,
      `the fresh messages span more than the ${AMBIENT_WINDOW_SPAN_MS / 1000} s ambient window`,
    ),
  ];
};

export const buildAmbientWindow = (
  window: AmbientWindow,
): Either.Either<BuiltAmbientWindow, ReadonlyArray<string>> => {
  const labelled = (found: ReadonlyArray<string>) =>
    Array.map(found, (issue) => `${window.id}: ${issue}`);
  const script = corpusById(window.scriptId);

  if (Option.isNone(script)) return Either.left(labelled([`unknown script ${window.scriptId}`]));

  const through = Array.findFirst(scriptMessages(script.value), ({ id }) => id === window.through);

  if (Option.isNone(through)) return Either.left(labelled([`unknown message ${window.through}`]));

  const messages = conversationMessagesAt({
    script: script.value,
    conversation: window.conversation,
    atMs: through.value.atMs,
  });

  if (!Option.exists(Array.last(messages), ({ id }) => id === window.through)) {
    return Either.left(
      labelled([`${window.through} isn't the latest message of ${window.conversation}`]),
    );
  }

  const issues = freshIssues({ window, script: script.value, messages });

  if (Array.isNonEmptyReadonlyArray(issues)) return Either.left(labelled(issues));

  const context = {
    title: Option.getOrElse(
      goldTitleOf(script.value, window.conversation),
      () => window.conversation,
    ),
    decided: decidedAt({
      script: script.value,
      conversation: window.conversation,
      atMs: through.value.atMs,
    }),
    messages: Array.map(
      Array.takeRight(messages, CONTEXT_MESSAGES),
      structuringMessage(script.value, window.conversation),
    ),
  };
  const fresh = HashSet.fromIterable(
    Array.map(Array.takeRight(messages, window.fresh), ({ id }) => id),
  );

  return Either.right({
    window,
    state: ambientJevState({ context, fresh, instructions: window.instructions }),
  });
};
