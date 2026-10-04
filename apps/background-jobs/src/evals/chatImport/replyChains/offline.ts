import type { ChainRow, ReplyChain } from "#chatImport/replyChains/types";
import type { CaseTimeline, ExpectedChain } from "#evals/chatImport/replyChains/corpus";
import type { ReplyChainCase } from "#evals/chatImport/replyChains/types";
import { Array, Console, Effect, Equivalence, Option, pipe, Record, Schema } from "effect";
import { buildReplyChains } from "#chatImport/replyChains/chains";
import { replyChainState } from "#chatImport/replyChains/state";
import {
  caseChannel,
  caseDetails,
  caseRows,
  expectedChain,
  minuteAt,
  REPLY_CHAIN_CASES,
  REPLY_CHAIN_CORPUS_VERSION,
  threadIdFor,
} from "#evals/chatImport/replyChains/corpus";
import { REPLY_CHAIN_CATEGORIES } from "#evals/chatImport/replyChains/types";

export const MIN_CORPUS_CASES = 160;

const PROMOTE_SHARE_RANGE = [0.4, 0.6] as const;

export class ReplyChainOfflineCheckFailedError extends Schema.TaggedError<ReplyChainOfflineCheckFailedError>()(
  "ReplyChainOfflineCheckFailedError",
  { message: Schema.String },
) {}

const sameIds = Array.getEquivalence(Equivalence.string);

const matches = (expected: ExpectedChain) => (chain: ReplyChain) =>
  chain.root.id === expected.rootId &&
  chain.chainThreadId === expected.chainThreadId &&
  Option.getOrNull(Option.map(chain.threadStarter, ({ id }) => id)) === expected.starterId &&
  sameIds(
    Array.map(chain.members, ({ id }) => id),
    expected.memberIds,
  );

const noiseRows = (testCase: ReplyChainCase, timeline: CaseTimeline): ReadonlyArray<ChainRow> => {
  const at = (index: number) => minuteAt(timeline, index);
  const after = testCase.messages.length;
  const base = {
    sourceThreadId: null,
    kind: "message" as const,
    promoted: false,
    chainThreadId: null,
    checked: false,
  };

  return [
    {
      ...base,
      id: `row:${testCase.id}:bot`,
      sourceMessageId: `${testCase.id}:bot`,
      replyToSourceMessageId: `${testCase.id}:0`,
      createdAt: at(after),
      human: false,
    },
    {
      ...base,
      id: `row:${testCase.id}:onBot`,
      sourceMessageId: `${testCase.id}:onBot`,
      replyToSourceMessageId: `${testCase.id}:bot`,
      createdAt: at(after + 1),
      human: true,
    },
    {
      ...base,
      id: `row:${testCase.id}:inThread`,
      sourceMessageId: `${testCase.id}:inThread`,
      sourceThreadId: threadIdFor(testCase),
      kind: "threadReply",
      replyToSourceMessageId: `${testCase.id}:0`,
      createdAt: at(after + 2),
      human: true,
    },
  ];
};

const isolatedMismatches = (cases: ReadonlyArray<ReplyChainCase>) =>
  Array.filterMap(cases, (testCase) => {
    const chains = buildReplyChains(caseRows(testCase));
    const matched = chains.length === 1 && Array.every(chains, matches(expectedChain(testCase)));

    return Option.liftPredicate(testCase.id, () => !matched);
  });

const interleavedMismatches = (cases: ReadonlyArray<ReplyChainCase>) =>
  pipe(
    Array.groupBy(cases, ({ channel }) => channel.name),
    Record.values,
    Array.flatMap((group) => {
      const rows = Array.flatMap(group, (testCase, offset) => {
        const timeline = { offset, stride: group.length };

        return [...caseRows(testCase, timeline), ...noiseRows(testCase, timeline)];
      });
      const chains = buildReplyChains(rows);
      const missing = Array.filterMap(group, (testCase) =>
        Option.liftPredicate(
          testCase.id,
          () => !Array.some(chains, matches(expectedChain(testCase))),
        ),
      );
      const extra = pipe(
        chains,
        Array.filter(
          (chain) => !Array.some(group, (testCase) => matches(expectedChain(testCase))(chain)),
        ),
        Array.map(({ root }) => `extra chain at ${root.sourceMessageId}`),
      );

      return [...missing, ...extra];
    }),
  );

const integrityIssues = (cases: ReadonlyArray<ReplyChainCase>) => {
  const promoteShare = Array.filter(cases, ({ promote }) => promote).length / cases.length;
  const ids = Array.map(cases, ({ id }) => id);
  const missingCategories = Array.filter(
    REPLY_CHAIN_CATEGORIES,
    (category) => !Array.some(cases, (testCase) => testCase.category === category),
  );

  return Array.getSomes([
    Option.liftPredicate(
      `the corpus has ${cases.length} cases, below ${MIN_CORPUS_CASES}`,
      () => cases.length < MIN_CORPUS_CASES,
    ),
    Option.liftPredicate("case ids are not unique", () => new Set(ids).size !== ids.length),
    Option.liftPredicate(
      `the promote share is ${promoteShare.toFixed(2)}, outside ${PROMOTE_SHARE_RANGE.join(" to ")}`,
      () => promoteShare < PROMOTE_SHARE_RANGE[0] || promoteShare > PROMOTE_SHARE_RANGE[1],
    ),
    Option.liftPredicate(`categories without a case: ${Array.join(missingCategories, ", ")}`, () =>
      Array.isNonEmptyReadonlyArray(missingCategories),
    ),
  ]);
};

export const checkReplyChainCorpus = (cases: ReadonlyArray<ReplyChainCase>, seed: number) => ({
  corpusVersion: REPLY_CHAIN_CORPUS_VERSION,
  cases: cases.length,
  promote: Array.filter(cases, ({ promote }) => promote).length,
  hard: Array.filter(cases, ({ hard }) => hard).length,
  states: Array.filter(cases, (testCase, index) =>
    Array.some(buildReplyChains(caseRows(testCase)), (chain) =>
      Array.isNonEmptyReadonlyArray(
        replyChainState({
          channel: caseChannel(testCase),
          chain,
          details: caseDetails(testCase, index, seed),
        }).messages,
      ),
    ),
  ).length,
  integrity: integrityIssues(cases),
  isolated: isolatedMismatches(cases),
  interleaved: interleavedMismatches(cases),
});

export type ReplyChainCorpusCheck = ReturnType<typeof checkReplyChainCorpus>;

const renderCheck = (check: ReplyChainCorpusCheck) =>
  Array.join(
    [
      `reply chains offline check, corpus ${check.corpusVersion}`,
      `cases ${check.cases}, promote ${check.promote}, keep ${check.cases - check.promote}, hard ${check.hard}`,
      `states built ${check.states}/${check.cases}`,
      `chain builder, one case per channel: ${check.cases - check.isolated.length}/${check.cases} rebuilt exactly`,
      `chain builder, cases interleaved with bot and thread noise: ${check.interleaved.length} mismatches`,
      ...Array.map(check.integrity, (issue) => `integrity: ${issue}`),
      ...Array.map(check.isolated, (id) => `isolated mismatch: ${id}`),
      ...Array.map(check.interleaved, (id) => `interleaved mismatch: ${id}`),
    ],
    "\n",
  );

export const runReplyChainOfflineCheck = Effect.fn("evals.chatImport.replyChains.offline")(
  function* (seed: number) {
    const check = checkReplyChainCorpus(REPLY_CHAIN_CASES, seed);
    const failures = [
      ...check.integrity,
      ...check.isolated,
      ...check.interleaved,
      ...(check.states === check.cases ? [] : ["some cases built no state"]),
    ];

    yield* Console.log(renderCheck(check));

    if (Array.isNonEmptyReadonlyArray(failures)) {
      return yield* new ReplyChainOfflineCheckFailedError({
        message: `The reply chain offline check failed ${failures.length} checks`,
      });
    }

    return check;
  },
);
