import type { MatchDecision } from "#chatImport/memberSuggestions/types";
import type {
  MatchingCase,
  MatchingFloor,
  MatchingRescoreOptions,
  MemberResult,
} from "#evals/chatImport/memberMatching/types";
import { Array, Effect, HashMap, Option, pipe, Record } from "effect";
import { assignSuggestions } from "#chatImport/memberSuggestions/assign";
import { guardContext, guardFor } from "#chatImport/memberSuggestions/guards";
import { buildMatchRequests } from "#chatImport/memberSuggestions/shortlist";
import { casesForSplit } from "#evals/chatImport/memberMatching/corpus/index";
import { renderRescore } from "#evals/chatImport/memberMatching/rescoreTable";
import { scoreRun } from "#evals/chatImport/memberMatching/score";
import { MatchingArtifactSchema } from "#evals/chatImport/memberMatching/types";
import { readJsonFixture } from "#evals/corpus";

export interface RescoreMembersOptions {
  readonly members: ReadonlyArray<MemberResult>;
  readonly guards: boolean;
  readonly partner: Option.Option<ReadonlyArray<MemberResult>>;
  readonly partnerMinSame: number;
}

const memberKey = (result: MemberResult) => `${result.run}|${result.caseId}|${result.memberId}`;

const CASES = HashMap.fromIterable(
  Array.map(casesForSplit("all"), (matchingCase) => [matchingCase.id, matchingCase] as const),
);

interface PartnerCheck {
  readonly partners: Option.Option<HashMap.HashMap<string, MemberResult>>;
  readonly minSame: number;
}

const partnerAgrees = ({ partners, minSame }: PartnerCheck, result: MemberResult) =>
  Option.match(partners, {
    onNone: () => true,
    onSome: (byKey) =>
      Option.exists(
        HashMap.get(byKey, memberKey(result)),
        (partner) =>
          partner.picked === result.picked &&
          (partner.jevSignals === null || partner.jevSignals.same >= minSame),
      ),
  });

interface RescoreCaseOptions {
  readonly matchingCase: MatchingCase;
  readonly results: ReadonlyArray<MemberResult>;
  readonly guards: boolean;
  readonly partners: PartnerCheck;
}

const rescoreCase = ({ matchingCase, results, guards, partners }: RescoreCaseOptions) => {
  const context = guardContext(buildMatchRequests(matchingCase));
  const judged = Array.map(results, (result) => {
    const guard = pipe(
      Option.fromNullable(result.picked),
      Option.filter(() => guards),
      Option.flatMap((personId) => guardFor(context, { memberId: result.memberId, personId })),
      Option.getOrNull,
    );
    const vetoed = result.picked !== null && guard === null && !partnerAgrees(partners, result);

    return { result, guard, vetoed };
  });
  const decisions = Array.map(
    judged,
    ({ result, guard, vetoed }) =>
      ({
        memberId: result.memberId,
        personId: guard === null && !vetoed ? result.picked : null,
        confidence: result.confidence ?? "low",
      }) satisfies MatchDecision,
  );
  const suggestedAt = (floor: MatchingFloor) =>
    HashMap.fromIterable(
      Array.map(
        assignSuggestions({ decisions, floor }),
        (suggestion) => [suggestion.memberId, suggestion.personId] as const,
      ),
    );
  const high = suggestedAt("high");
  const medium = suggestedAt("medium");

  return Array.map(judged, ({ result, guard, vetoed }) => ({
    vetoed,
    result: {
      ...result,
      guard,
      suggestedHigh: Option.getOrNull(HashMap.get(high, result.memberId)),
      suggestedMedium: Option.getOrNull(HashMap.get(medium, result.memberId)),
    } satisfies MemberResult,
  }));
};

export const rescoreMembers = ({
  members,
  guards,
  partner,
  partnerMinSame,
}: RescoreMembersOptions) => {
  const partners = {
    partners: Option.map(partner, (results) =>
      HashMap.fromIterable(Array.map(results, (result) => [memberKey(result), result] as const)),
    ),
    minSame: partnerMinSame,
  };
  const groups = Record.toEntries(
    Array.groupBy(members, (result) => `${result.run}|${result.caseId}`),
  );

  return Array.flatMap(groups, ([, results]) =>
    Option.match(HashMap.get(CASES, Array.headNonEmpty(results).caseId), {
      onNone: () => Array.map(results, (result) => ({ vetoed: false, result, missing: true })),
      onSome: (matchingCase) =>
        Array.map(rescoreCase({ matchingCase, results, guards, partners }), (rescored) => ({
          ...rescored,
          missing: false,
        })),
    }),
  );
};

export const rescoreMatchingArtifact = Effect.fn("evals.chatImport.matching.rescore")(function* (
  options: MatchingRescoreOptions,
) {
  const artifact = yield* readJsonFixture(options.artifact, MatchingArtifactSchema);
  const partner = yield* Effect.transposeOption(
    Option.map(options.partner, (path) => readJsonFixture(path, MatchingArtifactSchema)),
  );

  const rescored = rescoreMembers({
    members: artifact.members,
    guards: options.guards,
    partner: Option.map(partner, (other) => other.members),
    partnerMinSame: options.partnerMinSame,
  });
  const runs = Array.map(artifact.runs, (row) =>
    scoreRun({
      run: row.run,
      online: true,
      results: Array.filterMap(rescored, ({ result }) =>
        Option.liftPredicate(result, () => result.run === row.run),
      ),
      durationMs: row.durationMs,
    }),
  );

  return renderRescore({
    options,
    identity: artifact.identity,
    partnerIdentity: Option.map(partner, (other) => other.identity),
    rescored,
    runs,
  });
});
