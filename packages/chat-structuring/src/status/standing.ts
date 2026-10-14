import type { ChatMessage, SettledOutput, StatusPhase } from "#contract/index";
import type { ActedMessage, AgreedCandidate, SettledAsk, StatusSetter } from "./types.ts";
import { Array, Option, pipe } from "effect";
import {
  agreedCandidates,
  agreementOn,
  citedAgreement,
  latestAgreement,
  latestExplicitAgreement,
  openProposalAfter,
} from "./agreed.ts";
import { settledViolations } from "./checks.ts";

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
  readonly backed: boolean;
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
              backed: false,
            }),
            onSome: (candidate): StandingAgreement => ({
              anchor: Option.some(index),
              sinceMs: reachedByMs({ acted, candidate, untilMs: state.agreedAtMs }),
              backed: !candidate.disputed,
            }),
          }),
        ),
      onNone: () =>
        Option.map(
          Option.fromNullable(state.agreedAtMs),
          (sinceMs): StandingAgreement => ({ anchor: Option.none(), sinceMs, backed: true }),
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

const movesCard =
  ({ acted, state }: RecordedOptions) =>
  (candidate: AgreedCandidate) =>
    !isMachineHeld(state) &&
    (state.phaseSource !== "person" ||
      agreementReachedAtMs(acted, candidate) > state.phaseChangedAtMs);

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

const anchorable = (options: AgreementStateOptions) => {
  const { acted } = options;

  return Array.filter(
    Option.match(standingAgreement(options), {
      onSome: (standing) => Option.toArray(standingDisplacer(options, standing)),
      onNone: () =>
        Array.filter(
          agreedCandidates(acted),
          (candidate) =>
            !candidate.disputed &&
            unrecorded(options)(candidate) &&
            Option.exists(
              indexOf(acted, candidate.proposalId),
              (index) => !openProposalAfter(acted, index),
            ),
        ),
    }),
    movesCard(options),
  );
};

export interface AnchoredAgreementOptions extends AgreementStateOptions {
  readonly messages: Array.NonEmptyReadonlyArray<ChatMessage>;
  readonly ask: SettledAsk;
  readonly output: SettledOutput;
}

interface AnchorOptions {
  readonly options: AgreementStateOptions;
  readonly eligible: ReadonlyArray<AgreedCandidate>;
  readonly output: SettledOutput;
}

const askedAnchor = ({ eligible, output }: AnchorOptions, asked: AgreedCandidate) => {
  const cited = (id: string) => Array.contains(output.evidenceMessageIds, id);
  const isAsked = ({ proposalId }: AgreedCandidate) => proposalId === asked.proposalId;
  const byProposal = Array.filter(eligible, ({ proposalId }) => cited(proposalId));

  return pipe(
    Option.orElse(Array.findFirst(byProposal, isAsked), () => Array.last(byProposal)),
    Option.orElse(() =>
      Array.findFirst(
        eligible,
        (candidate) => isAsked(candidate) && Array.some(candidate.evidenceMessageIds, cited),
      ),
    ),
  );
};

const signalAnchor = ({ options, eligible, output }: AnchorOptions) => {
  const { acted } = options;

  return Option.flatMap(citedAgreement(acted, output.evidenceMessageIds), (built) =>
    Option.orElse(
      Array.findFirst(eligible, ({ proposalId }) => proposalId === built.proposalId),
      () =>
        Option.liftPredicate(
          built,
          (candidate) =>
            !(candidate.disputed || hasStandingAgreement(options)) &&
            unrecorded(options)(candidate) &&
            movesCard(options)(candidate) &&
            Option.exists(
              indexOf(acted, candidate.proposalId),
              (index) => !openProposalAfter(acted, index),
            ),
        ),
    ),
  );
};

export const anchoredAgreement = ({
  messages,
  ask,
  output,
  ...options
}: AnchoredAgreementOptions) => {
  const anchor = { options, eligible: anchorable(options), output };

  return Option.filter(
    ask.trigger === "candidate" ? askedAnchor(anchor, ask.candidate) : signalAnchor(anchor),
    ({ proposerId }) =>
      !Array.isNonEmptyReadonlyArray(settledViolations({ output, messages, proposerId })),
  );
};

export interface KeptAgreementOptions extends AgreementStateOptions {
  readonly verdict: Option.Option<SettledOutput>;
}

export const keptAgreementAtMs = ({ verdict, ...options }: KeptAgreementOptions) =>
  Option.flatMap(standingAgreement(options), (standing) =>
    Option.liftPredicate(standing.sinceMs, () =>
      Option.match(standing.anchor, {
        onSome: (anchor) => standing.backed && !openProposalAfter(options.acted, anchor),
        onNone: () => !Option.exists(verdict, ({ agreed }) => !agreed),
      }),
    ),
  );
