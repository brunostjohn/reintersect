import type { ActedMessage, AgreementSignal, TimedReaction } from "./types.ts";
import { Array, Option, Order } from "effect";
import { AGREEMENT_EMOJI } from "#acts/index";
import { hasAnyAct } from "./acted.ts";
import { agreedWithIndex, answersAskTo, isShortAffirmative } from "./replies.ts";

const isPerson = ({ message }: ActedMessage) =>
  message.authorKind === "member" || message.authorKind === "external";

const isAffirmative = (entry: ActedMessage) =>
  isShortAffirmative(entry) && !hasAnyAct(entry, ["question", "request", "disagreement"]);

const messageSignal =
  (acted: ReadonlyArray<ActedMessage>) =>
  (entry: ActedMessage, index: number): Option.Option<AgreementSignal> => {
    const kind = Option.orElse(
      Option.liftPredicate("agreement" as const, () => hasAnyAct(entry, ["agreement"])),
      () => Option.liftPredicate("affirmative" as const, () => isAffirmative(entry)),
    );
    const target = Option.filter(
      Option.flatMap(agreedWithIndex(acted, index), (targetIndex) => Array.get(acted, targetIndex)),
      (found) => found.message.authorId !== entry.message.authorId && !answersAskTo(entry, found),
    );

    return Option.filter(
      Option.zipWith(kind, target, (signalKind, { message }) => ({
        kind: signalKind,
        messageId: entry.message.id,
        targetId: message.id,
        actorId: entry.message.authorId,
        atMs: Date.parse(entry.message.createdAt),
      })),
      () => isPerson(entry),
    );
  };

const reactionSignal =
  (acted: ReadonlyArray<ActedMessage>) =>
  ({ messageId, emoji, actorId, atMs }: TimedReaction): Option.Option<AgreementSignal> =>
    Option.map(
      Array.findFirst(
        acted,
        ({ message }) =>
          message.id === messageId && message.authorId !== actorId && AGREEMENT_EMOJI.test(emoji),
      ),
      () => ({ kind: "reaction", messageId, targetId: messageId, actorId, atMs }),
    );

const bySignalTime = Order.mapInput(Order.number, ({ atMs }: AgreementSignal) => atMs);

export interface AgreementSignalsOptions {
  readonly acted: ReadonlyArray<ActedMessage>;
  readonly reactions: ReadonlyArray<TimedReaction>;
}

export const agreementSignals = ({ acted, reactions }: AgreementSignalsOptions) =>
  Array.sort(
    [
      ...Array.filterMap(acted, messageSignal(acted)),
      ...Array.filterMap(reactions, reactionSignal(acted)),
    ],
    bySignalTime,
  );
