import type { MatchingCase, MatchingSplit } from "#evals/chatImport/memberMatching/types";
import { Array, HashSet, Option, pipe, Record } from "effect";
import { AMBIGUITY_CASES } from "#evals/chatImport/memberMatching/corpus/ambiguity";
import { DECORATION_CASES } from "#evals/chatImport/memberMatching/corpus/decoration";
import { withFillers } from "#evals/chatImport/memberMatching/corpus/fillers";
import { HELD_OUT_CASES } from "#evals/chatImport/memberMatching/corpus/heldOut";
import { IDENTITY_CASES } from "#evals/chatImport/memberMatching/corpus/identity";
import { SLACK_CASES } from "#evals/chatImport/memberMatching/corpus/slack";
import { MATCHING_CATEGORIES } from "#evals/chatImport/memberMatching/types";

export const CHAT_IMPORT_MATCHING_CORPUS_VERSION = "2026-10-04.1";

export const MATCHING_MIN_MEMBERS = 120;

export const MATCHING_MIN_NULL_SHARE = 0.4;

export const CHAT_IMPORT_MATCHING_HELD_OUT_VERSION = "2026-10-04.1";

export const MATCHING_HELD_OUT_MIN_CASES = 30;

const HELD_OUT_CATEGORY = "held-out";

export const MATCHING_CORPUS = Array.map(
  [...DECORATION_CASES, ...IDENTITY_CASES, ...AMBIGUITY_CASES, ...SLACK_CASES],
  withFillers,
);

export const MATCHING_HELD_OUT_CORPUS = Array.map(HELD_OUT_CASES, withFillers);

const SPLIT_CASES = {
  dev: MATCHING_CORPUS,
  "held-out": MATCHING_HELD_OUT_CORPUS,
  all: [...MATCHING_CORPUS, ...MATCHING_HELD_OUT_CORPUS],
} satisfies { readonly [Split in MatchingSplit]: ReadonlyArray<MatchingCase> };

const SPLIT_VERSIONS = {
  dev: CHAT_IMPORT_MATCHING_CORPUS_VERSION,
  "held-out": `held-out-${CHAT_IMPORT_MATCHING_HELD_OUT_VERSION}`,
  all: `${CHAT_IMPORT_MATCHING_CORPUS_VERSION}+held-out-${CHAT_IMPORT_MATCHING_HELD_OUT_VERSION}`,
} satisfies { readonly [Split in MatchingSplit]: string };

export const casesForSplit = (split: MatchingSplit) => SPLIT_CASES[split];

export const versionForSplit = (split: MatchingSplit) => SPLIT_VERSIONS[split];

const duplicates = (values: ReadonlyArray<string>) =>
  pipe(
    Array.groupBy(values, (value) => value),
    Record.filter((group) => group.length > 1),
    Record.keys,
  );

const problemWhen = (failed: boolean, problem: string) => (failed ? [problem] : []);

const caseProblems = ({ id, members, people, gold }: MatchingCase) => {
  const memberIds = Array.map(members, (member) => member.memberId);
  const personIds = Array.map(people, (person) => person.personId);
  const golds = Record.toEntries(gold);

  return Array.map(
    [
      ...Array.map(duplicates(memberIds), (memberId) => `duplicate member ${memberId}`),
      ...Array.map(duplicates(personIds), (personId) => `duplicate person ${personId}`),
      ...Array.map(
        duplicates(Array.filterMap(golds, ([, personId]) => Option.fromNullable(personId))),
        (personId) => `person ${personId} is gold for two members`,
      ),
      ...Array.flatMap(memberIds, (memberId) =>
        problemWhen(!Record.has(gold, memberId), `member ${memberId} has no gold`),
      ),
      ...Array.flatMap(golds, ([memberId, personId]) => [
        ...problemWhen(!Array.contains(memberIds, memberId), `gold names unknown ${memberId}`),
        ...problemWhen(
          personId !== null && !Array.contains(personIds, personId),
          `gold for ${memberId} names unknown ${personId}`,
        ),
      ]),
    ],
    (problem) => `${id}: ${problem}`,
  );
};

const corpusStats = (cases: ReadonlyArray<MatchingCase>) => {
  const golds = Array.flatMap(cases, (matchingCase) => Record.values(matchingCase.gold));
  const goldNull = Array.filter(golds, (gold) => gold === null).length;

  return {
    cases: cases.length,
    members: golds.length,
    goldNull,
    nullShare: golds.length === 0 ? 0 : goldNull / golds.length,
  };
};

export const validateMatchingCorpus = (cases: ReadonlyArray<MatchingCase>) => {
  const stats = corpusStats(cases);

  return {
    ...stats,
    problems: [
      ...Array.map(
        duplicates(Array.map(cases, (matchingCase) => matchingCase.id)),
        (id) => `duplicate case ${id}`,
      ),
      ...Array.flatMap(cases, caseProblems),
      ...problemWhen(
        stats.nullShare < MATCHING_MIN_NULL_SHARE,
        `gold null share ${stats.nullShare.toFixed(3)}, needs at least ${MATCHING_MIN_NULL_SHARE}`,
      ),
    ],
  };
};

export const validateMatchingSplits = () => {
  const dev = validateMatchingCorpus(MATCHING_CORPUS);
  const heldOut = validateMatchingCorpus(MATCHING_HELD_OUT_CORPUS);
  const covered = HashSet.fromIterable(
    Array.flatMap(MATCHING_CORPUS, (matchingCase) => matchingCase.categories),
  );

  return {
    corpusVersion: CHAT_IMPORT_MATCHING_CORPUS_VERSION,
    heldOutVersion: CHAT_IMPORT_MATCHING_HELD_OUT_VERSION,
    dev: {
      ...dev,
      problems: [
        ...dev.problems,
        ...Array.flatMap(MATCHING_CATEGORIES, (category) =>
          problemWhen(
            category !== HELD_OUT_CATEGORY && !HashSet.has(covered, category),
            `no case covers ${category}`,
          ),
        ),
        ...problemWhen(
          dev.members < MATCHING_MIN_MEMBERS,
          `${dev.members} member-level cases, needs at least ${MATCHING_MIN_MEMBERS}`,
        ),
        ...problemWhen(HashSet.has(covered, HELD_OUT_CATEGORY), "a dev case is tagged held-out"),
      ],
    },
    heldOut: {
      ...heldOut,
      problems: [
        ...heldOut.problems,
        ...problemWhen(
          heldOut.cases < MATCHING_HELD_OUT_MIN_CASES,
          `${heldOut.cases} held-out cases, needs at least ${MATCHING_HELD_OUT_MIN_CASES}`,
        ),
        ...Array.flatMap(MATCHING_HELD_OUT_CORPUS, (matchingCase) =>
          problemWhen(
            !Array.contains(matchingCase.categories, HELD_OUT_CATEGORY),
            `${matchingCase.id}: not tagged held-out`,
          ),
        ),
        ...Array.map(
          duplicates(
            Array.map(
              [...MATCHING_CORPUS, ...MATCHING_HELD_OUT_CORPUS],
              (matchingCase) => matchingCase.id,
            ),
          ),
          (id) => `${id}: in both splits`,
        ),
      ],
    },
  };
};
