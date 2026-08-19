import type { DecidedDecisionExtraction } from "./schemas";
import { Array, HashMap, HashSet, pipe } from "effect";

export const COMPOSITION_BUDGET = {
  maxGoals: 3,
  maxCoreEvidence: 8,
  maxAlternatives: 4,
  maxEvidencePerAlternative: 3,
  maxScopeQuestions: 3,
  maxOptionalContext: 4,
  maxTotalItems: 20,
} as const;

type Evidence = DecidedDecisionExtraction["evidence"][number];
type DecisionOption = DecidedDecisionExtraction["options"][number];
type Goal = DecidedDecisionExtraction["goals"][number];
type Question = DecidedDecisionExtraction["unresolvedQuestions"][number];

export type AlternativeOption = DecisionOption & {
  disposition: Exclude<DecisionOption["disposition"], "chosen">;
};

export const isAlternativeOption = (option: DecisionOption): option is AlternativeOption =>
  option.disposition !== "chosen";

interface Alternative {
  option: DecisionOption;
  reasonEvidence: readonly Evidence[];
}

const byId = <A extends { id: string }>(items: readonly A[]) =>
  HashMap.fromIterable(Array.map(items, (item) => [item.id, item] as const));

const resolve = <A extends { id: string }>(
  ids: readonly string[],
  index: HashMap.HashMap<string, A>,
) => Array.filterMap(ids, (id) => HashMap.get(index, id));

const countItems = (projection: {
  coreEvidence: { goals: readonly Goal[]; evidence: readonly Evidence[] };
  alternatives: readonly Alternative[];
  scope: { unresolvedQuestions: readonly Question[] };
  optionalContext: readonly Evidence[];
}) =>
  projection.coreEvidence.goals.length +
  projection.coreEvidence.evidence.length +
  projection.alternatives.length +
  Array.reduce(
    projection.alternatives,
    0,
    (count, alternative) => count + alternative.reasonEvidence.length,
  ) +
  projection.scope.unresolvedQuestions.length +
  projection.optionalContext.length;

const trimDuplicateAlternativeEvidence = (
  alternatives: readonly Alternative[],
  coreEvidenceIds: HashSet.HashSet<string>,
) =>
  Array.map(alternatives, (alternative) => ({
    ...alternative,
    reasonEvidence: Array.filter(
      alternative.reasonEvidence,
      (item) => !HashSet.has(coreEvidenceIds, item.id),
    ),
  }));

export const buildCompositionProjection = (extraction: DecidedDecisionExtraction) => {
  const evidenceById = byId(extraction.evidence);
  const goalsById = byId(extraction.goals);

  const goals = Array.take(
    resolve(extraction.decision.goalIds, goalsById),
    COMPOSITION_BUDGET.maxGoals,
  );
  const coreEvidence = Array.take(
    resolve(extraction.decision.evidenceIds, evidenceById),
    COMPOSITION_BUDGET.maxCoreEvidence,
  );
  const coreEvidenceIds = HashSet.fromIterable(Array.map(coreEvidence, (item) => item.id));
  const alternatives = pipe(
    extraction.options,
    Array.filter(isAlternativeOption),
    Array.take(COMPOSITION_BUDGET.maxAlternatives),
    Array.map((option) => ({
      option,
      reasonEvidence: Array.take(
        resolve(option.reasonEvidenceIds, evidenceById),
        COMPOSITION_BUDGET.maxEvidencePerAlternative,
      ),
    })),
  );
  const referencedIds = HashSet.union(
    coreEvidenceIds,
    HashSet.fromIterable(
      pipe(
        alternatives,
        Array.flatMap((alternative) => Array.map(alternative.reasonEvidence, (item) => item.id)),
      ),
    ),
  );
  const optionalContext = pipe(
    extraction.evidence,
    Array.filter((item) => !HashSet.has(referencedIds, item.id)),
    Array.take(COMPOSITION_BUDGET.maxOptionalContext),
  );
  const unresolvedQuestions = Array.take(
    extraction.unresolvedQuestions,
    COMPOSITION_BUDGET.maxScopeQuestions,
  );

  const full = {
    members: extraction.members,
    governingDecision: extraction.decision,
    coreEvidence: { goals, evidence: coreEvidence },
    alternatives,
    scope: { unresolvedQuestions },
    optionalContext,
  };

  if (countItems(full) <= COMPOSITION_BUDGET.maxTotalItems) {
    return full;
  }

  const withoutOptional = { ...full, optionalContext: Array.empty<Evidence>() };
  if (countItems(withoutOptional) <= COMPOSITION_BUDGET.maxTotalItems) {
    return withoutOptional;
  }

  const withoutQuestions = {
    ...withoutOptional,
    scope: { unresolvedQuestions: Array.empty<Question>() },
  };
  if (countItems(withoutQuestions) <= COMPOSITION_BUDGET.maxTotalItems) {
    return withoutQuestions;
  }

  const withoutDuplicateEvidence = {
    ...withoutQuestions,
    alternatives: trimDuplicateAlternativeEvidence(withoutQuestions.alternatives, coreEvidenceIds),
  };
  if (countItems(withoutDuplicateEvidence) <= COMPOSITION_BUDGET.maxTotalItems) {
    return withoutDuplicateEvidence;
  }

  return {
    ...withoutDuplicateEvidence,
    coreEvidence: {
      ...withoutDuplicateEvidence.coreEvidence,
      goals: Array.take(withoutDuplicateEvidence.coreEvidence.goals, 1),
    },
  };
};

export type DecisionCompositionProjection = ReturnType<typeof buildCompositionProjection>;
