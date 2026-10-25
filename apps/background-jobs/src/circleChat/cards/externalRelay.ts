import type { ChatMessage } from "@reintersect/chat-structuring/contract";
import type { OpenExternalWait } from "#circleChat/cards/externalWaits";
import type { CardContext } from "#circleChat/cards/types";
import type { CardExternalWait, StatusAnswer } from "#circleChat/prompts/cards";
import { Array, Effect, HashMap, HashSet, Option, pipe } from "effect";
import { structuringCtx } from "#circleChat/place/actor";
import { resolveExternalItems } from "#people/externalResolution";

export interface HandledExternalWait extends CardExternalWait {
  readonly wait: OpenExternalWait;
}

export const externalWaitHandles = (waits: ReadonlyArray<OpenExternalWait>) =>
  Array.map(
    waits,
    (wait, index): HandledExternalWait => ({
      handle: `x${index + 1}`,
      name: wait.name,
      why: wait.why,
      wait,
    }),
  );

export interface NeedsRelayCheckOptions {
  readonly messages: ReadonlyArray<ChatMessage>;
  readonly heardThroughMs: Option.Option<number>;
  readonly waits: ReadonlyArray<OpenExternalWait>;
}

export const needsRelayCheck = ({ messages, heardThroughMs, waits }: NeedsRelayCheckOptions) =>
  Option.exists(Array.head(waits), ({ sinceMs }) =>
    Array.some(messages, ({ createdAt }) => {
      const atMs = Date.parse(createdAt);

      return (
        atMs > sinceMs &&
        Option.match(heardThroughMs, {
          onNone: () => true,
          onSome: (mark) => atMs > mark,
        })
      );
    }),
  );

export interface RelayProblemsOptions {
  readonly waits: ReadonlyArray<CardExternalWait>;
  readonly messages: ReadonlyArray<ChatMessage>;
}

export const relayProblems = ({ waits, messages }: RelayProblemsOptions) => {
  const handles = HashSet.fromIterable(Array.map(waits, ({ handle }) => handle));
  const messageIds = HashSet.fromIterable(Array.map(messages, ({ id }) => id));

  return ({ relayed }: Pick<StatusAnswer, "relayed">) =>
    Array.getSomes([
      Option.liftPredicate(
        "relayed lists a wait that isn't one of the outside waits",
        () => !Array.every(relayed, ({ wait }) => HashSet.has(handles, wait.trim())),
      ),
      Option.liftPredicate(
        "relayed lists a messageId that isn't in the messages",
        () => !Array.every(relayed, ({ messageId }) => HashSet.has(messageIds, messageId)),
      ),
    ]);
};

export interface RelayedWait {
  readonly wait: OpenExternalWait;
  readonly messageId: string;
}

export interface RelayedWaitsOptions {
  readonly output: Option.Option<Pick<StatusAnswer, "relayed">>;
  readonly waits: ReadonlyArray<OpenExternalWait>;
  readonly messages: ReadonlyArray<ChatMessage>;
}

export const relayedWaits = ({ output, waits, messages }: RelayedWaitsOptions) => {
  const byHandle = HashMap.fromIterable(
    Array.map(externalWaitHandles(waits), ({ handle, wait }) => [handle, wait] as const),
  );
  const messageIds = HashSet.fromIterable(Array.map(messages, ({ id }) => id));

  return pipe(
    Option.match(output, {
      onNone: (): StatusAnswer["relayed"] => [],
      onSome: ({ relayed }) => relayed,
    }),
    Array.filter(({ messageId }) => HashSet.has(messageIds, messageId)),
    Array.filterMap(({ wait, messageId }) =>
      Option.map(
        HashMap.get(byHandle, wait.trim()),
        (found): RelayedWait => ({
          wait: found,
          messageId,
        }),
      ),
    ),
    Array.dedupeWith((left, right) => left.wait.id === right.wait.id),
  );
};

export interface ResolveRelayedWaitsOptions {
  readonly context: Pick<CardContext, "circle" | "rows">;
  readonly relayed: ReadonlyArray<RelayedWait>;
}

export const resolveRelayedWaits = Effect.fn("circleChat.cards.resolveRelayedWaits")(
  function* ({ context, relayed }: ResolveRelayedWaitsOptions) {
    if (!Array.isNonEmptyReadonlyArray(relayed)) return 0;

    const relaying = HashSet.fromIterable(Array.map(relayed, ({ messageId }) => messageId));
    const subject = yield* structuringCtx({
      circle: context.circle,
      targets: Array.filter(context.rows, ({ message }) => HashSet.has(relaying, message.id)),
    });

    return yield* resolveExternalItems({
      resolutions: Array.map(relayed, ({ wait, messageId }) => ({
        target: "wait",
        id: wait.id,
        ref: messageId,
      })),
      mechanism: "relayed",
      subject: { ...subject, circleId: context.circle.teamId },
    });
  },
  (effect, { context }) =>
    effect.pipe(
      Effect.catchAll((error) =>
        Effect.logWarning("Couldn't close an outside wait a message relayed", {
          teamId: context.circle.teamId,
          error,
        }).pipe(Effect.as(0)),
      ),
    ),
);
