import type { ConversationPhase } from "@reintersect/effect/schema/circleChat";
import type { ProposalAnswer } from "./prompt.ts";
import { STATUS_LABEL_MAX_LENGTH } from "@reintersect/chat-structuring/contract";
import { Array, Either, HashSet, Option, pipe } from "effect";
import { PROPOSAL_MIN_EXAMPLES } from "./prompt.ts";

export interface AcceptedProposal {
  readonly label: string;
  readonly phase: ConversationPhase;
  readonly examplePostIds: ReadonlyArray<string>;
}

export interface ReviewProposalsOptions {
  readonly answer: ProposalAnswer;
  readonly aliases: ReadonlyMap<string, string>;
  readonly takenLabels: ReadonlyArray<string>;
  readonly slots: number;
}

export interface ReviewedProposals {
  readonly accepted: ReadonlyArray<AcceptedProposal>;
  readonly problems: ReadonlyArray<string>;
}

type Proposal = ProposalAnswer["proposals"][number];

const DASHES = /[–—]/;

export const labelKey = (label: string) => label.trim().toLowerCase();

const labelProblem = (label: string) => {
  if (label === "") return Option.some("needs a label");
  if (Array.fromIterable(label).length > STATUS_LABEL_MAX_LENGTH) {
    return Option.some(`has a label longer than ${STATUS_LABEL_MAX_LENGTH} characters`);
  }
  if (DASHES.test(label) || label.endsWith(".")) {
    return Option.some("has a label with a dash or a trailing period");
  }

  return Option.none<string>();
};

const examplesOf = (aliases: ReadonlyMap<string, string>, proposal: Proposal) => {
  const trimmed = Array.dedupe(Array.map(proposal.examples, (alias) => alias.trim()));

  return {
    postIds: Array.filterMap(trimmed, (alias) => Option.fromNullable(aliases.get(alias))),
    unknown: Array.filter(trimmed, (alias) => !aliases.has(alias)),
  };
};

interface CheckProposalOptions {
  readonly aliases: ReadonlyMap<string, string>;
  readonly taken: HashSet.HashSet<string>;
  readonly proposal: Proposal;
}

const checkProposal = ({ aliases, taken, proposal }: CheckProposalOptions) => {
  const label = proposal.label.trim();
  const { postIds, unknown } = examplesOf(aliases, proposal);

  const problem = pipe(
    labelProblem(label),
    Option.orElse(() =>
      Option.liftPredicate("reuses a label the circle already has", () =>
        HashSet.has(taken, labelKey(label)),
      ),
    ),
    Option.orElse(() =>
      Option.liftPredicate(`lists unknown conversations ${Array.join(unknown, ", ")}`, () =>
        Array.isNonEmptyReadonlyArray(unknown),
      ),
    ),
    Option.orElse(() =>
      Option.liftPredicate(
        `needs at least ${PROPOSAL_MIN_EXAMPLES} example conversations`,
        () => postIds.length < PROPOSAL_MIN_EXAMPLES,
      ),
    ),
  );

  return Option.match(problem, {
    onNone: (): Either.Either<AcceptedProposal, string> =>
      Either.right({ label, phase: proposal.phase, examplePostIds: postIds }),
    onSome: (reason): Either.Either<AcceptedProposal, string> => Either.left(reason),
  });
};

export const reviewProposals = ({
  answer,
  aliases,
  takenLabels,
  slots,
}: ReviewProposalsOptions): ReviewedProposals => {
  const initial = {
    accepted: Array.empty<AcceptedProposal>(),
    problems: Array.empty<string>(),
    taken: HashSet.fromIterable(Array.map(takenLabels, labelKey)),
  };

  const reviewed = Array.reduce(answer.proposals, initial, (state, proposal, index) => {
    const name = `Proposal ${index + 1}`;

    if (state.accepted.length >= slots) {
      return {
        ...state,
        problems: [...state.problems, `${name} is more than the ${slots} allowed`],
      };
    }

    return Either.match(checkProposal({ aliases, taken: state.taken, proposal }), {
      onLeft: (problem) => ({ ...state, problems: [...state.problems, `${name} ${problem}`] }),
      onRight: (accepted) => ({
        accepted: [...state.accepted, accepted],
        problems: state.problems,
        taken: HashSet.add(state.taken, labelKey(accepted.label)),
      }),
    });
  });

  return { accepted: reviewed.accepted, problems: reviewed.problems };
};
