import type { ConversationIndex } from "#conversation/index";
import type { ExtractionHandleRegistry, ExtractionHandleResolution } from "#extraction/types";
import type { DecisionExtractionWire } from "#schemas";
import type { DecisionValidationIssue, DecisionValidationPath } from "#shared/types";
import { createHandleRegistry } from "@reintersect/effect/utils/handleRegistry";
import { Array, Either, Option, pipe, Schema } from "effect";
import { decisionObjectReferenceKey } from "#conversation/types";
import { makeDecisionValidationIssue } from "#shared/validation";

type DecidedExtractionWire = Extract<DecisionExtractionWire, { outcome: "decided" }>;

interface MemberReference {
  readonly memberId: string;
}

interface ContributedNode {
  readonly contributors: readonly MemberReference[];
}

export const createExtractionHandleRegistry = (index: ConversationIndex) => {
  const registry = createHandleRegistry<"member" | "reference", ExtractionHandleResolution>({
    member: { prefix: "m" },
    reference: { prefix: "r" },
  });

  for (const member of index.members.values()) {
    registry.intern({
      kind: "member",
      identity: member.memberId,
      value: { kind: "member", memberId: member.memberId },
    });
  }

  for (const reference of index.references.values()) {
    registry.intern({
      kind: "reference",
      identity: decisionObjectReferenceKey(reference),
      value: { kind: "reference", reference },
    });
  }

  registry.seal();
  return registry;
};

const validHandlesClause = (handles: readonly string[]) =>
  pipe(
    Option.all({ first: Array.head(handles), last: Array.last(handles) }),
    Option.match({
      onNone: () => "The member directory is empty.",
      onSome: ({ first, last }) =>
        first === last
          ? `The only valid member handle is "${first}".`
          : `Valid member handles are ${first} through ${last}.`,
    }),
  );

export const resolveWireMemberHandles = (
  registry: ExtractionHandleRegistry,
  wire: DecidedExtractionWire,
) => {
  const resolveId = (
    path: DecisionValidationPath,
    handle: string,
  ): Either.Either<string, DecisionValidationIssue> =>
    pipe(
      registry.resolve("member", handle),
      Option.flatMap((resolution) =>
        resolution.kind === "member" ? Option.some(resolution) : Option.none(),
      ),
      Option.match({
        onNone: () => {
          const message = Schema.is(registry.schema("member"))(handle)
            ? `Unknown member handle "${handle}".`
            : "Unknown member reference outside the member handle namespace.";

          return Either.left(
            makeDecisionValidationIssue({
              code: "unknown_reference",
              path,
              message: `${message} ${validHandlesClause(registry.handles("member"))}`,
            }),
          );
        },
        onSome: (resolution) => Either.right(resolution.memberId),
      }),
    );

  const resolveContributors = <A extends MemberReference>(
    path: DecisionValidationPath,
    contributors: readonly A[],
  ) => {
    const results = Array.map(contributors, (contributor, index) =>
      pipe(
        resolveId([...path, "contributors", index, "memberId"], contributor.memberId),
        Either.map((memberId) => ({ ...contributor, memberId })),
      ),
    );

    return {
      contributors: Array.zipWith(results, contributors, (result, original) =>
        Either.getOrElse(result, () => original),
      ),
      issues: Array.filterMap(results, Either.getLeft),
    };
  };

  const resolveNode = <A extends ContributedNode>(path: DecisionValidationPath, node: A) => {
    const resolved = resolveContributors(path, node.contributors);

    return {
      node: { ...node, contributors: resolved.contributors },
      issues: resolved.issues,
    };
  };

  const resolveNodes = <A extends ContributedNode>(
    path: DecisionValidationPath,
    nodes: readonly A[],
  ) => {
    const results = Array.map(nodes, (node, index) => resolveNode([...path, index], node));

    return {
      nodes: Array.map(results, (result) => result.node),
      issues: Array.flatMap(results, (result) => result.issues),
    };
  };

  const resolveActionItems = (items: DecidedExtractionWire["actionItems"]) => {
    const results = Array.map(items, (item, index) => {
      const path = ["actionItems", index] as const;
      const owner = resolveId([...path, "ownerMemberId"], item.ownerMemberId);
      const assignedBy: Either.Either<string | null, DecisionValidationIssue> =
        item.assignedByMemberId === null
          ? Either.right(null)
          : resolveId([...path, "assignedByMemberId"], item.assignedByMemberId);

      return {
        item: {
          ...item,
          ownerMemberId: Either.getOrElse(owner, () => item.ownerMemberId),
          assignedByMemberId: Either.getOrElse(assignedBy, () => item.assignedByMemberId),
        },
        issues: Array.filterMap([owner, assignedBy], Either.getLeft),
      };
    });

    return {
      items: Array.map(results, (result) => result.item),
      issues: Array.flatMap(results, (result) => result.issues),
    };
  };

  const decision = resolveNode(["decision"], wire.decision);
  const goals = resolveNodes(["goals"], wire.goals);
  const evidence = resolveNodes(["evidence"], wire.evidence);
  const options = resolveNodes(["options"], wire.options);
  const unresolvedQuestions = resolveNodes(["unresolvedQuestions"], wire.unresolvedQuestions);
  const actionItems = resolveActionItems(wire.actionItems);

  return {
    wire: {
      ...wire,
      decision: decision.node,
      goals: goals.nodes,
      evidence: evidence.nodes,
      options: options.nodes,
      unresolvedQuestions: unresolvedQuestions.nodes,
      actionItems: actionItems.items,
    },
    issues: [
      ...decision.issues,
      ...goals.issues,
      ...evidence.issues,
      ...options.issues,
      ...unresolvedQuestions.issues,
      ...actionItems.issues,
    ],
  };
};
