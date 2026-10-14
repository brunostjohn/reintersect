import type { Act, ChatMessage } from "#contract/index";
import type { ActedMessage, AgreedCandidate } from "./types.ts";
import { Array, HashSet, Option, pipe } from "effect";
import { AGREEMENT_EMOJI, wordsOf } from "#acts/index";
import { ACT_CONTEXT_MESSAGES, hasAnyAct } from "./acted.ts";
import { agreedWithIndex, askAnswerIds } from "./replies.ts";

const IMPLIED_PROPOSAL_MIN_WORDS = 4;

const NEVER_IMPLIED_PROPOSALS: ReadonlyArray<Act> = [
  "agreement",
  "acknowledgement",
  "completion",
  "question",
  "request",
];

export const isOpenProposal = (entry: ActedMessage) =>
  hasAnyAct(entry, ["proposal"]) && !hasAnyAct(entry, ["agreement"]);

const answersOpenProposal = (acted: ReadonlyArray<ActedMessage>, index: number) =>
  Option.exists(Array.get(acted, index), ({ message }) =>
    Array.some(
      Array.takeRight(Array.take(acted, index), ACT_CONTEXT_MESSAGES),
      (earlier) => isOpenProposal(earlier) && earlier.message.authorId !== message.authorId,
    ),
  );

const agreedTargets = (acted: ReadonlyArray<ActedMessage>) =>
  HashSet.fromIterable(
    Array.filterMap(acted, (entry, index) =>
      hasAnyAct(entry, ["agreement"]) &&
      !hasAnyAct(entry, ["commitment"]) &&
      !answersOpenProposal(acted, index)
        ? Option.filter(agreedWithIndex(acted, index), (target) =>
            Option.exists(
              Array.get(acted, target),
              (agreedWith) => agreedWith.message.authorId !== entry.message.authorId,
            ),
          )
        : Option.none(),
    ),
  );

const proposalAt = (acted: ReadonlyArray<ActedMessage>) => {
  const targets = agreedTargets(acted);

  return (entry: ActedMessage, index: number) =>
    isOpenProposal(entry) ||
    (HashSet.has(targets, index) &&
      !hasAnyAct(entry, NEVER_IMPLIED_PROPOSALS) &&
      wordsOf(entry.message.text).length >= IMPLIED_PROPOSAL_MIN_WORDS);
};

const windowAfter = (acted: ReadonlyArray<ActedMessage>, index: number) => {
  const later = Array.drop(acted, index + 1);
  const next = Array.findFirstIndex(later, isOpenProposal);

  return Option.match(next, {
    onNone: () => later,
    onSome: (position) => Array.take(later, position + 1),
  });
};

const answersProposal = (proposal: ChatMessage, window: ReadonlyArray<ActedMessage>) => {
  const firstOther = Array.findFirst(
    window,
    ({ message }) => message.authorId !== proposal.authorId,
  );

  return (entry: ActedMessage) =>
    entry.message.replyToId === proposal.id ||
    Option.exists(firstOther, ({ message }) => message.id === entry.message.id);
};

const supports = (proposal: ChatMessage, window: ReadonlyArray<ActedMessage>) => {
  const answers = answersProposal(proposal, window);

  return (entry: ActedMessage) =>
    entry.message.authorId !== proposal.authorId &&
    (hasAnyAct(entry, ["agreement"]) || (hasAnyAct(entry, ["acknowledgement"]) && answers(entry)));
};

const thumbsFrom = (proposal: ChatMessage) =>
  pipe(
    Array.filter(proposal.reactions, ({ emoji }) => AGREEMENT_EMOJI.test(emoji)),
    Array.flatMap(({ actorIds }) => actorIds),
    Array.filter((actorId) => actorId !== proposal.authorId),
    Array.dedupe,
  );

interface CandidateAtOptions {
  readonly acted: ReadonlyArray<ActedMessage>;
  readonly index: number;
  readonly isProposal: (entry: ActedMessage, index: number) => boolean;
  readonly cited?: ReadonlyArray<string>;
}

const candidateAt = ({ acted, index, isProposal, cited = [] }: CandidateAtOptions) =>
  Option.flatMap(Array.get(acted, index), (entry): Option.Option<AgreedCandidate> => {
    if (!isProposal(entry, index)) return Option.none();

    const proposal = entry.message;
    const window = windowAfter(acted, index);
    const supported = supports(proposal, window);
    const answers = askAnswerIds(acted);
    const backing = Array.filter(
      window,
      (later) =>
        !HashSet.has(answers, later.message.id) &&
        (supported(later) ||
          (later.message.authorId !== proposal.authorId &&
            Array.contains(cited, later.message.id))),
    );
    const reactionSupporters = thumbsFrom(proposal);
    const supporters = Array.dedupe([
      ...Array.map(backing, ({ message }) => message.authorId),
      ...reactionSupporters,
    ]);
    const disputed = Array.some(
      window,
      (later) =>
        later.message.authorId !== proposal.authorId &&
        hasAnyAct(later, ["disagreement"]) &&
        !hasAnyAct(later, ["agreement"]),
    );

    return Array.match(supporters, {
      onEmpty: () => Option.none(),
      onNonEmpty: (people) =>
        Option.some({
          proposalId: proposal.id,
          proposerId: proposal.authorId,
          implied: !isOpenProposal(entry),
          supporters: people,
          evidenceMessageIds: Array.prepend(
            Array.map(backing, ({ message }) => message.id),
            proposal.id,
          ),
          reactionSupporters,
          disputed,
        }),
    });
  });

export const agreedCandidates = (acted: ReadonlyArray<ActedMessage>) => {
  const isProposal = proposalAt(acted);

  return Array.filterMap(acted, (_, index) => candidateAt({ acted, index, isProposal }));
};

export const latestAgreement = (acted: ReadonlyArray<ActedMessage>) => {
  const isProposal = proposalAt(acted);

  return pipe(
    Array.findLastIndex(acted, isProposal),
    Option.flatMap((index) => candidateAt({ acted, index, isProposal })),
    Option.filter(({ disputed }) => !disputed),
  );
};

export const latestExplicitAgreement = (acted: ReadonlyArray<ActedMessage>) =>
  pipe(
    Array.findLastIndex(acted, isOpenProposal),
    Option.flatMap((index) => candidateAt({ acted, index, isProposal: () => true })),
    Option.filter(({ disputed }) => !disputed),
  );

export const agreementOn = (acted: ReadonlyArray<ActedMessage>, index: number) =>
  candidateAt({ acted, index, isProposal: () => true });

export const openProposalAfter = (acted: ReadonlyArray<ActedMessage>, index: number) =>
  Array.some(Array.drop(acted, index + 1), isOpenProposal);

export const citedAgreement = (acted: ReadonlyArray<ActedMessage>, cited: ReadonlyArray<string>) =>
  Option.flatMap(
    Array.findFirstIndex(acted, ({ message }) => Array.contains(cited, message.id)),
    (index) => candidateAt({ acted, index, isProposal: () => true, cited }),
  );
