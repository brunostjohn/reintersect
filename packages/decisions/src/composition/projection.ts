import type { DecidedDecisionExtraction } from "#schemas";
import type { Handle } from "#transport/types";
import { Array, HashSet, Option, pipe } from "effect";
import { createHandleRegistry } from "#transport/handleRegistry";
import {
  type CompositionHandleRegistry,
  CompositionMemberNotRegisteredError,
  type DecisionGraphIndex,
  type DecisionGraphNode,
} from "./types";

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

export type AlternativeOption = Exclude<DecisionOption, { readonly disposition: "chosen" }>;

export const isAlternativeOption = (option: DecisionOption): option is AlternativeOption =>
  option.disposition !== "chosen";

interface SelectedAlternative {
  option: AlternativeOption;
  reasonEvidence: readonly Evidence[];
}

interface SelectedCompositionProjection {
  members: DecidedDecisionExtraction["members"];
  governingDecision: DecidedDecisionExtraction["decision"];
  coreEvidence: { goals: readonly Goal[]; evidence: readonly Evidence[] };
  alternatives: readonly SelectedAlternative[];
  scope: { unresolvedQuestions: readonly Question[] };
  optionalContext: readonly Evidence[];
}

const countItems = (projection: SelectedCompositionProjection) =>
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
  alternatives: readonly SelectedAlternative[],
  coreEvidenceIds: HashSet.HashSet<string>,
) =>
  Array.map(alternatives, (alternative) => ({
    ...alternative,
    reasonEvidence: Array.filter(
      alternative.reasonEvidence,
      (item) => !HashSet.has(coreEvidenceIds, item.id),
    ),
  }));

interface SelectCompositionProjectionOptions {
  readonly extraction: DecidedDecisionExtraction;
  readonly graph: DecisionGraphIndex;
}

const selectCompositionProjection = ({
  extraction,
  graph,
}: SelectCompositionProjectionOptions): SelectedCompositionProjection => {
  const goals = Array.take(
    Array.filterMap(extraction.decision.goalIds, graph.goals.get),
    COMPOSITION_BUDGET.maxGoals,
  );
  const coreEvidence = Array.take(
    Array.filterMap(extraction.decision.evidenceIds, graph.evidence.get),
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
        Array.filterMap(option.reasonEvidenceIds, graph.evidence.get),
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

const createCompositionHandleRegistry = (): CompositionHandleRegistry =>
  createHandleRegistry({
    decision: { prefix: "d", singleton: true },
    goal: { prefix: "g" },
    evidence: { prefix: "e" },
    option: { prefix: "o" },
    unresolved_question: { prefix: "q" },
    member: { prefix: "m" },
  });

const requiredMemberHandle = (registry: CompositionHandleRegistry, memberId: string) =>
  Option.getOrThrowWith(
    registry.handleFor("member", memberId),
    () => new CompositionMemberNotRegisteredError({ memberId }),
  );

const compactContributors = <A extends { readonly memberId: string }>(
  registry: CompositionHandleRegistry,
  contributors: readonly A[],
) =>
  Array.map(contributors, (contributor) => ({
    ...contributor,
    memberId: requiredMemberHandle(registry, contributor.memberId),
  }));

const internNode = (
  registry: CompositionHandleRegistry,
  kind: DecisionGraphNode["type"],
  id: string,
) => registry.intern({ kind, identity: id, value: { persistentId: id } });

interface CompactProjectionOptions {
  readonly registry: CompositionHandleRegistry;
  readonly selected: SelectedCompositionProjection;
}

const compactProjection = ({ registry, selected }: CompactProjectionOptions) => {
  for (const member of selected.members) {
    registry.intern({
      kind: "member",
      identity: member.memberId,
      value: { persistentId: member.memberId },
    });
  }

  const compactEvidence = (value: Evidence) => ({
    id: internNode(registry, "evidence", value.id),
    kind: value.kind,
    statement: value.statement,
    contributors: compactContributors(registry, value.contributors),
  });
  const governingDecision = {
    id: internNode(registry, "decision", selected.governingDecision.id),
    statement: selected.governingDecision.statement,
    contributors: compactContributors(registry, selected.governingDecision.contributors),
  };
  const goals = Array.map(selected.coreEvidence.goals, (value) => ({
    id: internNode(registry, "goal", value.id),
    statement: value.statement,
    contributors: compactContributors(registry, value.contributors),
    successCriteria: value.successCriteria,
  }));
  const evidence = Array.map(selected.coreEvidence.evidence, compactEvidence);
  const projection = {
    requiredNodes: [
      governingDecision.id,
      ...Array.map(goals, (value) => value.id),
      ...Array.map(evidence, (value) => value.id),
    ] satisfies readonly Handle[],
    members: Array.map(selected.members, (member) => ({
      memberId: requiredMemberHandle(registry, member.memberId),
      displayName: member.displayName,
    })),
    governingDecision,
    coreEvidence: { goals, evidence },
    alternatives: Array.map(selected.alternatives, ({ option, reasonEvidence }) => ({
      option: {
        id: internNode(registry, "option", option.id),
        statement: option.statement,
        disposition: option.disposition,
        dispositionReason: option.dispositionReason,
        contributors: compactContributors(registry, option.contributors),
      },
      reasonEvidence: Array.map(reasonEvidence, compactEvidence),
    })),
    scope: {
      unresolvedQuestions: Array.map(selected.scope.unresolvedQuestions, (value) => ({
        id: internNode(registry, "unresolved_question", value.id),
        statement: value.statement,
        contributors: compactContributors(registry, value.contributors),
      })),
    },
    optionalContext: Array.map(selected.optionalContext, compactEvidence),
  };

  registry.seal();

  return projection;
};

interface BuildCompositionProjectionOptions {
  readonly extraction: DecidedDecisionExtraction;
  readonly graph: DecisionGraphIndex;
}

export const buildCompositionProjection = ({
  extraction,
  graph,
}: BuildCompositionProjectionOptions) => {
  const handles = createCompositionHandleRegistry();
  const selected = selectCompositionProjection({ extraction, graph });
  const projection = compactProjection({ registry: handles, selected });

  return { handles, projection };
};

export type DecisionCompositionProjection = ReturnType<
  typeof buildCompositionProjection
>["projection"];
