import type { DecisionExtractionWire } from "#schemas";
import type { DecisionValidationIssue, DecisionValidationPath } from "#shared/types";
import type { ExtractionHandleRegistry, SourceReference } from "./types";
import { Array, Either, Option, pipe } from "effect";
import { makeDecisionValidationIssue } from "#shared/validation";
import { isResourceSource } from "./sources";

type DecidedExtractionWire = Extract<DecisionExtractionWire, { outcome: "decided" }>;

interface ResolvedSources<A extends SourceReference> {
  readonly sources: readonly A[];
  readonly issues: readonly DecisionValidationIssue[];
}

interface Resolved<A> {
  readonly node: A;
  readonly issues: readonly DecisionValidationIssue[];
}

const collect = <A>(results: readonly Resolved<A>[]) => ({
  nodes: Array.map(results, (result) => result.node),
  issues: Array.flatMap(results, (result) => result.issues),
});

export const resolveWireReferenceHandles = (
  registry: ExtractionHandleRegistry,
  wire: DecidedExtractionWire,
) => {
  const resolveHandle = (path: DecisionValidationPath, handle: string) =>
    pipe(
      registry.resolve("reference", handle),
      Option.flatMap((resolution) =>
        resolution.kind === "reference" && resolution.reference.kind === "resource"
          ? Option.some(resolution.reference.referenceId)
          : Option.none(),
      ),
      Either.fromOption(() =>
        makeDecisionValidationIssue({
          code: "unknown_reference",
          path,
          message: `Unknown resource handle "${handle}"; a resource source must name a resource entry from the references directory.`,
        }),
      ),
    );

  const resolveSources = <A extends SourceReference>(
    path: DecisionValidationPath,
    sources: readonly A[],
  ): ResolvedSources<A> => {
    const results = Array.map(sources, (source, index) =>
      isResourceSource(source)
        ? pipe(
            resolveHandle([...path, index, "referenceId"], source.referenceId),
            Either.map((referenceId): A => ({ ...source, referenceId })),
          )
        : Either.right(source),
    );

    return {
      sources: Array.zipWith(results, sources, (result, original) =>
        Either.getOrElse(result, () => original),
      ),
      issues: Array.filterMap(results, Either.getLeft),
    };
  };

  const decisionSources = resolveSources(["decision", "sources"], wire.decision.sources);
  const entities = collect(
    Array.map(
      wire.entities,
      (entity, index): Resolved<DecidedExtractionWire["entities"][number]> => {
        const resolved = resolveSources(["entities", index, "sources"], entity.sources);

        return { node: { ...entity, sources: resolved.sources }, issues: resolved.issues };
      },
    ),
  );
  const evidence = collect(
    Array.map(wire.evidence, (item, index): Resolved<DecidedExtractionWire["evidence"][number]> => {
      const resolved = resolveSources(["evidence", index, "sources"], item.sources);

      return { node: { ...item, sources: resolved.sources }, issues: resolved.issues };
    }),
  );
  const unresolvedQuestions = collect(
    Array.map(
      wire.unresolvedQuestions,
      (item, index): Resolved<DecidedExtractionWire["unresolvedQuestions"][number]> => {
        const resolved = resolveSources(["unresolvedQuestions", index, "sources"], item.sources);

        return { node: { ...item, sources: resolved.sources }, issues: resolved.issues };
      },
    ),
  );
  const reviewTriggers = collect(
    Array.map(
      wire.reviewTriggers,
      (item, index): Resolved<DecidedExtractionWire["reviewTriggers"][number]> => {
        const resolved = resolveSources(["reviewTriggers", index, "sources"], item.sources);

        return { node: { ...item, sources: resolved.sources }, issues: resolved.issues };
      },
    ),
  );
  const goals = collect(
    Array.map(wire.goals, (goal, index): Resolved<DecidedExtractionWire["goals"][number]> => {
      const own = resolveSources(["goals", index, "sources"], goal.sources);
      const criteria =
        goal.successCriteriaSources === null
          ? null
          : resolveSources(["goals", index, "successCriteriaSources"], goal.successCriteriaSources);

      return {
        node: {
          ...goal,
          sources: own.sources,
          successCriteriaSources: criteria === null ? null : criteria.sources,
        },
        issues: [...own.issues, ...(criteria === null ? [] : criteria.issues)],
      };
    }),
  );
  const options = collect(
    Array.map(wire.options, (option, index): Resolved<DecidedExtractionWire["options"][number]> => {
      const own = resolveSources(["options", index, "sources"], option.sources);

      if (option.disposition === "chosen") {
        return { node: { ...option, sources: own.sources }, issues: own.issues };
      }

      const disposition = resolveSources(
        ["options", index, "dispositionSources"],
        option.dispositionSources,
      );

      return {
        node: { ...option, sources: own.sources, dispositionSources: disposition.sources },
        issues: [...own.issues, ...disposition.issues],
      };
    }),
  );

  return {
    wire: {
      ...wire,
      decision: { ...wire.decision, sources: decisionSources.sources },
      entities: entities.nodes,
      evidence: evidence.nodes,
      goals: goals.nodes,
      options: options.nodes,
      unresolvedQuestions: unresolvedQuestions.nodes,
      reviewTriggers: reviewTriggers.nodes,
    } satisfies DecidedExtractionWire,
    issues: [
      ...decisionSources.issues,
      ...entities.issues,
      ...evidence.issues,
      ...goals.issues,
      ...options.issues,
      ...unresolvedQuestions.issues,
      ...reviewTriggers.issues,
    ],
  };
};
