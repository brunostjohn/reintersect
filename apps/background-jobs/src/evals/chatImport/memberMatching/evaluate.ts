import type {
  MatchRequest,
  MemberMatchOutcome,
  MemberMatchSettings,
  MemberSuggestion,
  SuggestionPerson,
} from "#chatImport/memberSuggestions/types";
import type { MatchingCase, MemberResult } from "#evals/chatImport/memberMatching/types";
import { Array, Effect, Hash, HashMap, Option, pipe, Record } from "effect";
import { assignSuggestions } from "#chatImport/memberSuggestions/assign";
import { guardedDecision } from "#chatImport/memberSuggestions/guards";
import { buildMatchRequests } from "#chatImport/memberSuggestions/shortlist";
import { matchMembers } from "#chatImport/memberSuggestions/suggest";
import { seededShuffle } from "#evals/chatImport/memberMatching/corpus/build";

const RUN_SEED_STRIDE = 7919;

const labelOf = (person: SuggestionPerson) =>
  Array.join(
    Array.filter(
      [person.displayName, person.realName, person.username ?? "", person.emailLocalPart ?? ""],
      (part) => part.length > 0,
    ),
    " / ",
  );

const suggestedFor = (suggestions: ReadonlyArray<MemberSuggestion>, memberId: string) =>
  pipe(
    Array.findFirst(suggestions, (suggestion) => suggestion.memberId === memberId),
    Option.map((suggestion) => suggestion.personId),
    Option.getOrNull,
  );

interface ResultsOptions {
  readonly matchingCase: MatchingCase;
  readonly run: number;
  readonly requests: ReadonlyArray<MatchRequest>;
  readonly outcomes: ReadonlyArray<MemberMatchOutcome>;
}

const memberResults = ({ matchingCase, run, requests, outcomes }: ResultsOptions) => {
  const people = HashMap.fromIterable(
    Array.map(matchingCase.people, (person) => [person.personId, person] as const),
  );
  const decisions = Array.map(outcomes, (outcome) =>
    guardedDecision(outcome.decision, outcome.guard),
  );
  const high = assignSuggestions({ decisions, floor: "high" });
  const medium = assignSuggestions({ decisions, floor: "medium" });

  return Array.map(requests, ({ member, candidates }) => {
    const gold = Option.getOrNull(Record.get(matchingCase.gold, member.memberId));
    const outcome = Array.findFirst(
      outcomes,
      ({ decision }) => decision.memberId === member.memberId,
    );
    const shortlist = Array.map(candidates, (candidate) => candidate.person.personId);
    const picked = Option.getOrNull(
      Option.flatMap(outcome, ({ decision }) => Option.fromNullable(decision.personId)),
    );

    return {
      run,
      caseId: matchingCase.id,
      memberId: member.memberId,
      memberName: member.name,
      categories: matchingCase.categories,
      gold,
      shortlist,
      labels: Record.fromEntries(
        Array.filterMap(
          Array.dedupe([...shortlist, ...Array.filterMap([gold, picked], Option.fromNullable)]),
          (personId) =>
            Option.map(
              HashMap.get(people, personId),
              (person) => [personId, labelOf(person)] as const,
            ),
        ),
      ),
      picked,
      confidence: Option.getOrNull(Option.map(outcome, ({ decision }) => decision.confidence)),
      answeredBy: Option.getOrNull(Option.map(outcome, (match) => match.answeredBy)),
      jevFallback: Option.exists(outcome, (match) => match.jevFallback),
      invalid: Option.exists(outcome, (match) => match.invalid),
      costUsd: Option.getOrElse(
        Option.map(outcome, (match) => match.costUsd),
        () => 0,
      ),
      jevInputTokens: Option.getOrElse(
        Option.map(outcome, (match) => match.jevInputTokens),
        () => 0,
      ),
      jevSignals: Option.getOrNull(
        Option.flatMap(outcome, (match) => Option.fromNullable(match.jevSignals)),
      ),
      guard: Option.getOrNull(Option.flatMap(outcome, (match) => Option.fromNullable(match.guard))),
      suggestedHigh: suggestedFor(high, member.memberId),
      suggestedMedium: suggestedFor(medium, member.memberId),
    } satisfies MemberResult;
  });
};

export const offlineMemberResults = (matchingCase: MatchingCase) =>
  memberResults({
    matchingCase,
    run: 1,
    requests: buildMatchRequests(matchingCase),
    outcomes: [],
  });

export interface OnlineCaseOptions {
  readonly matchingCase: MatchingCase;
  readonly run: number;
  readonly seed: number;
  readonly settings: MemberMatchSettings;
}

export const onlineMemberResults = Effect.fn("evals.chatImport.matching.case")(function* ({
  matchingCase,
  run,
  seed,
  settings,
}: OnlineCaseOptions) {
  const people = seededShuffle(matchingCase.people, [
    seed * RUN_SEED_STRIDE + run,
    Hash.string(matchingCase.id),
  ]);

  const { requests, outcomes } = yield* matchMembers({
    provider: matchingCase.provider,
    members: matchingCase.members,
    people,
    settings,
  });

  return memberResults({ matchingCase, run, requests, outcomes });
});
