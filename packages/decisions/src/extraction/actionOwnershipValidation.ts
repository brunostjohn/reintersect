import type { ConversationIndex, IndexedMessage } from "#conversation/index";
import type { DecisionExtractionWire } from "#schemas";
import type { DecisionValidationIssue, DecisionValidationPath } from "#shared/types";
import type { ResolvedMessageSource } from "./types";
import { Array, Option, Order, pipe } from "effect";
import { makeDecisionValidationIssue } from "#shared/validation";
import { resolveSources, validateSourceQuotes } from "./fieldValidation";

type ActionItem = Extract<DecisionExtractionWire, { outcome: "decided" }>["actionItems"][number];
type OwnershipRole = ActionItem["ownershipSources"][number]["role"];

interface ValidateActionOwnershipOptions {
  actionItem: ActionItem;
  index: ConversationIndex;
  path: DecisionValidationPath;
}

interface RoleRequirement {
  ownerRoles: readonly OwnershipRole[];
  assignerRoles: readonly OwnershipRole[];
  requiresOrder: boolean;
}

const REQUIREMENTS: Record<ActionItem["ownershipKind"], RoleRequirement> = {
  self_committed: {
    ownerRoles: ["commitment"],
    assignerRoles: [],
    requiresOrder: false,
  },
  directly_assigned: {
    ownerRoles: ["confirmation"],
    assignerRoles: ["assignment"],
    requiresOrder: false,
  },
  requested_and_accepted: {
    ownerRoles: ["acceptance"],
    assignerRoles: ["request"],
    requiresOrder: true,
  },
};

const byCreatedAt = Order.mapInput(Order.number, (message: IndexedMessage) =>
  Date.parse(message.createdAt),
);

const ownershipIssue = (path: DecisionValidationPath, message: string) =>
  makeDecisionValidationIssue({ code: "ownership_mismatch", path, message });

const unknownMemberIssue = (path: DecisionValidationPath) =>
  makeDecisionValidationIssue({
    code: "unknown_reference",
    path,
    message: "Unknown member reference",
  });

const actionOwnershipInvariantIssues = (
  options: ValidateActionOwnershipOptions,
  ownershipSources: readonly ResolvedMessageSource<ActionItem["ownershipSources"][number]>[],
): readonly DecisionValidationIssue[] => {
  const { actionItem, path } = options;
  const requirement = REQUIREMENTS[actionItem.ownershipKind];
  const authoredBy = (memberId: string, roles: readonly OwnershipRole[]) =>
    pipe(
      ownershipSources,
      Array.filter(({ source }) => Array.contains(roles, source.role)),
      Array.filter(({ message }) => message.authorMemberId === memberId),
      Array.map(({ message }) => message),
    );
  const sourceIsAuthoredBy = (
    source: ResolvedMessageSource<ActionItem["ownershipSources"][number]>,
    memberId: string,
  ) => source.message.authorMemberId === memberId;

  const ownerMessages = authoredBy(actionItem.ownerMemberId, requirement.ownerRoles);

  if (actionItem.ownershipKind === "self_committed") {
    if (!options.index.members.has(actionItem.ownerMemberId)) return [];

    const sourcesMatchOwnership = Array.every(
      ownershipSources,
      (resolvedSource) =>
        resolvedSource.source.role === "commitment" &&
        sourceIsAuthoredBy(resolvedSource, actionItem.ownerMemberId),
    );

    if (
      actionItem.assignedByMemberId !== null ||
      ownerMessages.length === 0 ||
      !sourcesMatchOwnership
    ) {
      return [
        ownershipIssue(
          [...path, "ownershipKind"],
          "Self-committed work requires a commitment quote authored by the owner, no assigner",
        ),
      ];
    }
    return [];
  }

  const { assignedByMemberId } = actionItem;
  if (assignedByMemberId === null || assignedByMemberId === actionItem.ownerMemberId) {
    return [
      ownershipIssue(
        [...path, "assignedByMemberId"],
        "Assigned work requires a different conversation member as the assigner",
      ),
    ];
  }
  if (
    !(
      options.index.members.has(actionItem.ownerMemberId) &&
      options.index.members.has(assignedByMemberId)
    )
  ) {
    return [];
  }

  const sourcesMatchOwnership = Array.every(ownershipSources, (resolvedSource) => {
    if (Array.contains(requirement.ownerRoles, resolvedSource.source.role)) {
      return sourceIsAuthoredBy(resolvedSource, actionItem.ownerMemberId);
    }

    return (
      Array.contains(requirement.assignerRoles, resolvedSource.source.role) &&
      sourceIsAuthoredBy(resolvedSource, assignedByMemberId)
    );
  });

  if (!sourcesMatchOwnership) {
    return [
      ownershipIssue(
        [...path, "ownershipSources"],
        `${actionItem.ownershipKind} ownership source roles and authors must match the ownership kind`,
      ),
    ];
  }

  const assignerMessages = authoredBy(assignedByMemberId, requirement.assignerRoles);
  if (assignerMessages.length === 0) {
    return [
      ownershipIssue(
        [...path, "ownershipSources"],
        `${actionItem.ownershipKind} work requires a ${requirement.assignerRoles.join(" or ")} quote authored by the assigner`,
      ),
    ];
  }

  if (!requirement.requiresOrder) {
    return [];
  }

  if (ownerMessages.length === 0) {
    return [
      ownershipIssue(
        [...path, "ownershipSources"],
        "Requested work requires an acceptance quote authored by the owner",
      ),
    ];
  }

  const accepted = Array.some(ownerMessages, (acceptance) =>
    Array.some(assignerMessages, (request) => Order.lessThan(byCreatedAt)(request, acceptance)),
  );

  if (!accepted) {
    return [
      ownershipIssue(
        [...path, "ownershipSources"],
        "Requested work requires the owner's acceptance after the request",
      ),
    ];
  }

  return [];
};

export const validateActionOwnership = (
  options: ValidateActionOwnershipOptions,
): readonly DecisionValidationIssue[] => {
  const sourcePath = [...options.path, "ownershipSources"];
  const resolvedSources = resolveSources({
    index: options.index,
    path: sourcePath,
    sources: options.actionItem.ownershipSources,
  });
  const quoteIssues = validateSourceQuotes({ path: sourcePath, sources: resolvedSources.value });
  const ownerIssues = options.index.members.has(options.actionItem.ownerMemberId)
    ? []
    : [unknownMemberIssue([...options.path, "ownerMemberId"])];
  const assignerIssues = pipe(
    Option.fromNullable(options.actionItem.assignedByMemberId),
    Option.filter((memberId) => !options.index.members.has(memberId)),
    Option.match({
      onNone: () => [],
      onSome: () => [unknownMemberIssue([...options.path, "assignedByMemberId"])],
    }),
  );
  const messageSources = Array.filterMap(resolvedSources.value, (resolved) =>
    resolved.kind === "message" ? Option.some(resolved) : Option.none(),
  );
  const invariantIssues =
    messageSources.length === options.actionItem.ownershipSources.length
      ? actionOwnershipInvariantIssues(options, messageSources)
      : [];

  return [
    ...resolvedSources.issues,
    ...quoteIssues,
    ...ownerIssues,
    ...assignerIssues,
    ...invariantIssues,
  ];
};
