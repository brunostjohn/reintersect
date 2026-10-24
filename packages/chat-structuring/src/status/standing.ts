import type { SettledOutput, StatusPhase } from "#contract/index";
import type { ActedMessage, AgreedCandidate, StatusSetter, TimedReaction } from "./types.ts";
import { Array, Option, pipe } from "effect";
import { agreementOn, latestAgreement, latestExplicitAgreement } from "./agreed.ts";
import { agreedProposals } from "./proposals.ts";

export interface RecordedAgreement {
  readonly phase: StatusPhase;
  readonly phaseSource: StatusSetter;
  readonly phaseChangedAtMs: number;
  readonly agreedMessageId: string | null;
  readonly agreedAtMs: number | null;
}

export interface AgreementClear {
  readonly atMs: number;
  readonly evidenceAtMs: number;
}

export interface AgreementStateOptions {
  readonly acted: ReadonlyArray<ActedMessage>;
  readonly state: RecordedAgreement;
  readonly cleared: Option.Option<AgreementClear>;
}

interface StandingAgreement {
  readonly anchor: Option.Option<number>;
  readonly sinceMs: number;
  readonly backing: ReadonlyArray<string>;
}

const MACHINE_HELD_PHASES: ReadonlyArray<StatusPhase> = ["decided", "doing", "done"];

const indexOf = (acted: ReadonlyArray<ActedMessage>, messageId: string) =>
  Array.findFirstIndex(acted, ({ message }) => message.id === messageId);

const createdAtMsOf = (acted: ReadonlyArray<ActedMessage>, messageId: string) =>
  Option.map(
    Array.findFirst(acted, ({ message }) => message.id === messageId),
    ({ message }) => Date.parse(message.createdAt),
  );

export const agreementReachedAtMs = (
  acted: ReadonlyArray<ActedMessage>,
  { evidenceMessageIds }: Pick<AgreedCandidate, "evidenceMessageIds">,
) =>
  Option.getOrElse(
    createdAtMsOf(acted, Array.lastNonEmpty(evidenceMessageIds)),
    () => Number.POSITIVE_INFINITY,
  );

interface ReachedByOptions {
  readonly acted: ReadonlyArray<ActedMessage>;
  readonly candidate: AgreedCandidate;
  readonly untilMs: number | null;
}

const reachedByMs = ({ acted, candidate, untilMs }: ReachedByOptions) =>
  pipe(
    Array.filterMap(candidate.evidenceMessageIds, (id) => createdAtMsOf(acted, id)),
    Array.filter((atMs) => untilMs === null || atMs <= untilMs),
    Array.last,
    Option.getOrElse(() => agreementReachedAtMs(acted, candidate)),
  );

type RecordedOptions = Omit<AgreementStateOptions, "cleared">;

const recordedAgreement = ({ acted, state }: RecordedOptions) =>
  Option.match(
    Option.flatMap(Option.fromNullable(state.agreedMessageId), (id) => indexOf(acted, id)),
    {
      onSome: (index) =>
        Option.some(
          Option.match(agreementOn(acted, index), {
            onNone: (): StandingAgreement => ({
              anchor: Option.some(index),
              sinceMs: state.agreedAtMs ?? Number.NEGATIVE_INFINITY,
              backing: Option.toArray(Option.fromNullable(state.agreedMessageId)),
            }),
            onSome: (candidate): StandingAgreement => ({
              anchor: Option.some(index),
              sinceMs: reachedByMs({ acted, candidate, untilMs: state.agreedAtMs }),
              backing: candidate.evidenceMessageIds,
            }),
          }),
        ),
      onNone: () =>
        Option.map(
          Option.fromNullable(state.agreedAtMs),
          (sinceMs): StandingAgreement => ({ anchor: Option.none(), sinceMs, backing: [] }),
        ),
    },
  );

const outlivesClear = (
  { state, cleared }: Omit<AgreementStateOptions, "acted">,
  { anchor, sinceMs }: StandingAgreement,
) =>
  Option.match(cleared, {
    onNone: () => true,
    onSome: ({ atMs, evidenceAtMs }) =>
      (Option.isSome(anchor) && sinceMs > evidenceAtMs) ||
      (state.agreedAtMs ?? Number.NEGATIVE_INFINITY) > atMs,
  });

const standingAgreement = (options: AgreementStateOptions) =>
  Option.filter(
    recordedAgreement(options),
    (standing) =>
      options.state.phase === "agreed" ||
      (options.state.phase === "waiting" && outlivesClear(options, standing)),
  );

export const hasStandingAgreement = (options: AgreementStateOptions) =>
  Option.isSome(standingAgreement(options));

const newerThan =
  (acted: ReadonlyArray<ActedMessage>, standing: StandingAgreement) =>
  ({ proposalId }: AgreedCandidate) =>
    Option.match(standing.anchor, {
      onSome: (anchor) => Option.exists(indexOf(acted, proposalId), (index) => index > anchor),
      onNone: () =>
        Option.exists(createdAtMsOf(acted, proposalId), (atMs) => atMs > standing.sinceMs),
    });

export const unrecorded =
  ({ acted, state }: RecordedOptions) =>
  ({ proposalId }: Pick<AgreedCandidate, "proposalId">) => {
    const watermark = state.agreedAtMs;

    return (
      proposalId !== state.agreedMessageId &&
      (watermark === null ||
        Option.exists(createdAtMsOf(acted, proposalId), (atMs) => atMs > watermark))
    );
  };

export const isMachineHeld = ({ phase, phaseSource }: RecordedAgreement) =>
  phaseSource === "machine" && Array.contains(MACHINE_HELD_PHASES, phase);

const movesCardAt =
  ({ state }: Pick<RecordedOptions, "state">) =>
  (reachedAtMs: number) =>
    !isMachineHeld(state) &&
    (state.phaseSource !== "person" || reachedAtMs > state.phaseChangedAtMs);

const movesCard = (options: RecordedOptions) => (candidate: AgreedCandidate) =>
  movesCardAt(options)(agreementReachedAtMs(options.acted, candidate));

const standingDisplacer = (options: AgreementStateOptions, standing: StandingAgreement) =>
  Option.filter(latestExplicitAgreement(options.acted), newerThan(options.acted, standing));

export const settledCandidate = (options: AgreementStateOptions) =>
  Option.filter(
    Option.match(standingAgreement(options), {
      onSome: (standing) => standingDisplacer(options, standing),
      onNone: () => Option.filter(latestAgreement(options.acted), unrecorded(options)),
    }),
    movesCard(options),
  );

const messagesOf = (acted: ReadonlyArray<ActedMessage>) =>
  Array.map(acted, ({ message }) => message);

export interface AnchoredAgreementOptions extends AgreementStateOptions {
  readonly output: SettledOutput;
  readonly reactions?: ReadonlyArray<TimedReaction>;
  readonly reactionAcceptance?: boolean;
}

export const anchoredAgreement = ({
  output,
  reactions,
  reactionAcceptance,
  ...options
}: AnchoredAgreementOptions) => {
  const { acted } = options;
  const eligible = Option.match(standingAgreement(options), {
    onSome: (standing) => newerThan(acted, standing),
    onNone: () => unrecorded(options),
  });
  const moves = movesCardAt(options);

  return pipe(
    agreedProposals({ output, messages: messagesOf(acted), reactions, reactionAcceptance }),
    Array.filter(({ candidate, reachedAtMs }) => eligible(candidate) && moves(reachedAtMs)),
    Array.last,
  );
};

const objectedSince = (acted: ReadonlyArray<ActedMessage>, standing: StandingAgreement) =>
  Option.exists(
    Option.flatMap(standing.anchor, (anchor) => Array.get(acted, anchor)),
    ({ message: proposed }) =>
      Array.some(
        acted,
        ({ message, acts }) =>
          message.authorId !== proposed.authorId &&
          Date.parse(message.createdAt) > standing.sinceMs &&
          Array.contains(acts, "disagreement") &&
          !Array.contains(acts, "agreement") &&
          Option.exists(Option.fromNullable(message.replyToId), (id) =>
            Array.contains(standing.backing, id),
          ),
      ),
  );

const keepsChatAgreement = (
  { acted, state }: RecordedOptions,
  standing: StandingAgreement,
  verdict: Option.Option<SettledOutput>,
) =>
  Option.match(
    Option.flatMap(verdict, ({ proposals }) =>
      Array.findFirst(proposals, ({ proposalId }) => proposalId === state.agreedMessageId),
    ),
    {
      onSome: (named) =>
        Array.isNonEmptyReadonlyArray(
          agreedProposals({ output: { proposals: [named] }, messages: messagesOf(acted) }),
        ),
      onNone: () => !objectedSince(acted, standing),
    },
  );

export interface KeptAgreementOptions extends AgreementStateOptions {
  readonly verdict: Option.Option<SettledOutput>;
}

export const keptAgreementAtMs = ({ verdict, ...options }: KeptAgreementOptions) =>
  Option.flatMap(standingAgreement(options), (standing) =>
    Option.liftPredicate(standing.sinceMs, () =>
      Option.match(standing.anchor, {
        onSome: () => keepsChatAgreement(options, standing, verdict),
        onNone: () =>
          !Option.exists(
            verdict,
            (output) =>
              !Array.isNonEmptyReadonlyArray(
                agreedProposals({ output, messages: messagesOf(options.acted) }),
              ),
          ),
      }),
    ),
  );
