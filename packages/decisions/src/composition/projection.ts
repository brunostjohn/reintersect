import type { Handle } from "@reintersect/effect/utils/handleRegistry";
import type { DecisionObjectReference } from "#conversation/schemas";
import type { PreparedDecisionConversation } from "#conversation/types";
import type { DecidedDecisionExtraction } from "#schemas";
import { createHandleRegistry } from "@reintersect/effect/utils/handleRegistry";
import { Array, HashSet, Option, pipe } from "effect";
import { projectDecisionObjectReference } from "#conversation/referenceProjection";
import { decisionObjectReferenceKey, memberPromptName } from "#conversation/types";
import { isMessageSource, isResourceSource } from "#extraction/sources";
import { decisionGraphNodeSourceGroups } from "./graph";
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
    reference: { prefix: "r" },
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

const internReference = (registry: CompositionHandleRegistry, reference: DecisionObjectReference) =>
  registry.intern({
    kind: "reference",
    identity: decisionObjectReferenceKey(reference),
    value: { reference },
  });

interface ReferenceCandidateFieldsOptions {
  readonly conversation: PreparedDecisionConversation | undefined;
  readonly registry: CompositionHandleRegistry;
  readonly node: DecisionGraphNode["value"];
  readonly always?: readonly Handle[];
}

const referenceCandidateFields = ({
  conversation,
  registry,
  node,
  always = [],
}: ReferenceCandidateFieldsOptions) => {
  if (conversation === undefined) return {};

  const sources = Array.flatMap(decisionGraphNodeSourceGroups(node), (group) => group.sources);
  const citedMessageReferences = pipe(
    sources,
    Array.filter(isMessageSource),
    Array.flatMap((source) =>
      pipe(conversation.index.messages.get(source.messageId), Option.toArray),
    ),
    Array.flatMap((message) =>
      message.kind === "post"
        ? [...conversation.conversation.title, ...message.content]
        : message.content,
    ),
    Array.filterMap((segment) =>
      segment.type === "reference"
        ? registry.handleFor("reference", decisionObjectReferenceKey(segment))
        : Option.none(),
    ),
  );
  const citedResources = pipe(
    sources,
    Array.filter(isResourceSource),
    Array.filterMap((source) =>
      registry.handleFor(
        "reference",
        decisionObjectReferenceKey({ kind: "resource", referenceId: source.referenceId }),
      ),
    ),
  );
  const referenceCandidates = Array.dedupe([
    ...citedMessageReferences,
    ...citedResources,
    ...always,
  ]);

  return referenceCandidates.length === 0 ? {} : { referenceCandidates };
};

interface CompactProjectionOptions {
  readonly conversation: PreparedDecisionConversation | undefined;
  readonly registry: CompositionHandleRegistry;
  readonly selected: SelectedCompositionProjection;
}

const compactProjection = ({ conversation, registry, selected }: CompactProjectionOptions) => {
  const references = conversation?.index.references.values() ?? [];

  for (const member of selected.members) {
    registry.intern({
      kind: "member",
      identity: member.memberId,
      value: { persistentId: member.memberId },
    });
  }

  for (const reference of references) {
    internReference(registry, reference);
  }

  const compactEvidence = (value: Evidence) => ({
    id: internNode(registry, "evidence", value.id),
    kind: value.kind,
    statement: value.statement,
    contributors: compactContributors(registry, value.contributors),
    ...referenceCandidateFields({ conversation, registry, node: value }),
  });
  const sharedResources = pipe(
    references,
    Array.filter((reference) => reference.kind === "resource"),
    Array.map((reference) => internReference(registry, reference)),
  );
  const governingDecision = {
    id: internNode(registry, "decision", selected.governingDecision.id),
    statement: selected.governingDecision.statement,
    contributors: compactContributors(registry, selected.governingDecision.contributors),
    ...referenceCandidateFields({
      conversation,
      registry,
      node: selected.governingDecision,
      always: sharedResources,
    }),
  };
  const goals = Array.map(selected.coreEvidence.goals, (value) => ({
    id: internNode(registry, "goal", value.id),
    statement: value.statement,
    contributors: compactContributors(registry, value.contributors),
    successCriteria: value.successCriteria,
    ...referenceCandidateFields({
      conversation,
      registry,
      node: value,
    }),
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
      displayName: memberPromptName(member),
    })),
    references: Array.map(references, (reference) =>
      projectDecisionObjectReference({
        reference,
        referenceId: internReference(registry, reference),
      }),
    ),
    governingDecision,
    coreEvidence: { goals, evidence },
    alternatives: Array.map(selected.alternatives, ({ option, reasonEvidence }) => ({
      option: {
        id: internNode(registry, "option", option.id),
        statement: option.statement,
        disposition: option.disposition,
        dispositionReason: option.dispositionReason,
        contributors: compactContributors(registry, option.contributors),
        ...referenceCandidateFields({
          conversation,
          registry,
          node: option,
        }),
      },
      reasonEvidence: Array.map(reasonEvidence, compactEvidence),
    })),
    scope: {
      unresolvedQuestions: Array.map(selected.scope.unresolvedQuestions, (value) => ({
        id: internNode(registry, "unresolved_question", value.id),
        statement: value.statement,
        contributors: compactContributors(registry, value.contributors),
        ...referenceCandidateFields({ conversation, registry, node: value }),
      })),
    },
    optionalContext: Array.map(selected.optionalContext, compactEvidence),
  };

  registry.seal();

  return projection;
};

interface BuildCompositionProjectionOptions {
  readonly conversation?: PreparedDecisionConversation;
  readonly extraction: DecidedDecisionExtraction;
  readonly graph: DecisionGraphIndex;
}

export const buildCompositionProjection = ({
  conversation,
  extraction,
  graph,
}: BuildCompositionProjectionOptions) => {
  const handles = createCompositionHandleRegistry();
  const selected = selectCompositionProjection({ extraction, graph });
  const projection = compactProjection({
    conversation,
    registry: handles,
    selected,
  });

  return { handles, projection };
};

export type DecisionCompositionProjection = ReturnType<
  typeof buildCompositionProjection
>["projection"];
