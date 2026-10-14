import type { ChatMessage, SettledOutput } from "#contract/index";
import type { AgreementStateOptions } from "./standing.ts";
import type { AgreementSignal, SettledAsk, SettledAskMark, TimedReaction } from "./types.ts";
import { Array, Duration, Option, pipe } from "effect";
import { agreementSignals } from "./signals.ts";
import { hasStandingAgreement, isMachineHeld, settledCandidate, unrecorded } from "./standing.ts";

export const SETTLED_SIGNAL_COOLDOWN = Duration.minutes(5);

export interface SettledAskOptions extends AgreementStateOptions {
  readonly reactions: ReadonlyArray<TimedReaction>;
  readonly lastAsk: Option.Option<SettledAskMark>;
  readonly nowMs: number;
}

const unheard = (options: SettledAskOptions) => {
  const heardThrough = Option.match(options.lastAsk, {
    onNone: () => Number.NEGATIVE_INFINITY,
    onSome: (mark) => mark.heardThroughMs,
  });

  return (signal: AgreementSignal) =>
    signal.atMs > heardThrough &&
    (options.state.phaseSource !== "person" || signal.atMs > options.state.phaseChangedAtMs) &&
    unrecorded(options)({ proposalId: signal.targetId });
};

const unheardSignals = (options: SettledAskOptions) => {
  if (hasStandingAgreement(options) || isMachineHeld(options.state)) return Option.none();

  return Array.match(Array.filter(agreementSignals(options), unheard(options)), {
    onEmpty: () => Option.none(),
    onNonEmpty: Option.some,
  });
};

const signalCooldownEndMs = ({ lastAsk, nowMs }: SettledAskOptions) =>
  pipe(
    lastAsk,
    Option.map(({ atMs }) => atMs + Duration.toMillis(SETTLED_SIGNAL_COOLDOWN)),
    Option.filter((endMs) => nowMs < endMs),
  );

const signalAsk = (options: SettledAskOptions) =>
  pipe(
    unheardSignals(options),
    Option.filter(() => Option.isNone(signalCooldownEndMs(options))),
    Option.map((signals): SettledAsk => ({ trigger: "signal", signals })),
  );

const heardSomethingNew = ({ acted, reactions, lastAsk }: SettledAskOptions) =>
  Option.match(lastAsk, {
    onNone: () => true,
    onSome: (mark) =>
      Array.some(acted, ({ message }) => Date.parse(message.createdAt) > mark.heardThroughMs) ||
      Array.some(reactions, ({ atMs }) => atMs > mark.heardThroughMs),
  });

export const settledAsk = (options: SettledAskOptions) =>
  Option.orElse(
    Option.map(
      Option.filter(settledCandidate(options), () => heardSomethingNew(options)),
      (candidate): SettledAsk => ({
        trigger: "candidate",
        candidate,
      }),
    ),
    () => signalAsk(options),
  );

export const deferredSignalAskAtMs = (options: SettledAskOptions) =>
  pipe(
    signalCooldownEndMs(options),
    Option.filter(
      () => Option.isNone(settledCandidate(options)) && Option.isSome(unheardSignals(options)),
    ),
  );

export const heardThroughMs = (
  messages: Array.NonEmptyReadonlyArray<ChatMessage>,
  reactions: ReadonlyArray<TimedReaction>,
) =>
  Array.reduce(reactions, Date.parse(Array.lastNonEmpty(messages).createdAt), (latest, { atMs }) =>
    Math.max(latest, atMs),
  );

export interface AskedProposerOptions {
  readonly ask: SettledAsk;
  readonly output: SettledOutput;
  readonly messages: Array.NonEmptyReadonlyArray<ChatMessage>;
}

export const askedProposerId = ({ ask, output, messages }: AskedProposerOptions) =>
  ask.trigger === "candidate"
    ? ask.candidate.proposerId
    : pipe(
        Array.findFirst(messages, ({ id }) => Array.contains(output.evidenceMessageIds, id)),
        Option.getOrElse(() => Array.headNonEmpty(messages)),
      ).authorId;
