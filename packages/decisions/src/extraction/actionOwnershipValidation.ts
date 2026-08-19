import type { DecisionExtractionWire, DecisionMember, DecisionMessage } from "#schemas";
import { Array, Effect, HashMap, HashSet, Option, Order, pipe } from "effect";
import { requireDecisionReference } from "#shared/referenceValidation";
import { DecisionExtractionShapeError } from "#shared/validationError";
import { validateSourceQuotes, validateSources } from "./fieldValidation";

type ActionItem = Extract<DecisionExtractionWire, { outcome: "decided" }>["actionItems"][number];
type OwnershipRole = ActionItem["ownershipSources"][number]["role"];

interface ValidateActionOwnershipOptions {
  actionItem: ActionItem;
  members: HashMap.HashMap<string, DecisionMember>;
  field: string;
  messages: HashMap.HashMap<string, DecisionMessage>;
  messageIds: HashSet.HashSet<string>;
  messageText: HashMap.HashMap<string, string>;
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

const byCreatedAt = Order.mapInput(Order.number, (message: DecisionMessage) =>
  Date.parse(message.createdAt),
);

export const validateActionOwnership = Effect.fn("decision.validateActionOwnership")(function* (
  options: ValidateActionOwnershipOptions,
) {
  const { actionItem, field } = options;
  const requirement = REQUIREMENTS[actionItem.ownershipKind];

  yield* validateSources({
    messageIds: options.messageIds,
    field: `${field}.ownershipSources`,
    sourceMessageIds: Array.map(actionItem.ownershipSources, (source) => source.messageId),
  });

  yield* validateSourceQuotes({
    field: `${field}.ownershipSources`,
    messageText: options.messageText,
    sources: actionItem.ownershipSources,
  });

  const memberIds = HashSet.fromIterable(HashMap.keys(options.members));
  yield* requireDecisionReference({
    references: memberIds,
    field: `${field}.ownerMemberId`,
    value: actionItem.ownerMemberId,
  });

  const authoredBy = (memberId: string, roles: readonly OwnershipRole[]) =>
    pipe(
      actionItem.ownershipSources,
      Array.filter((source) => Array.contains(roles, source.role)),
      Array.filterMap((source) => HashMap.get(options.messages, source.messageId)),
      Array.filter((message) => message.authorMemberId === memberId),
    );
  const sourceIsAuthoredBy = (source: ActionItem["ownershipSources"][number], memberId: string) =>
    HashMap.get(options.messages, source.messageId).pipe(
      Option.exists((message) => message.authorMemberId === memberId),
    );

  const ownerMessages = authoredBy(actionItem.ownerMemberId, requirement.ownerRoles);

  if (actionItem.ownershipKind === "self_committed") {
    const sourcesMatchOwnership = Array.every(
      actionItem.ownershipSources,
      (source) =>
        source.role === "commitment" && sourceIsAuthoredBy(source, actionItem.ownerMemberId),
    );

    if (
      actionItem.assignedByMemberId !== null ||
      ownerMessages.length === 0 ||
      !sourcesMatchOwnership
    ) {
      return yield* new DecisionExtractionShapeError({
        field: `${field}.ownershipKind`,
        reason:
          "Self-committed work requires a commitment quote authored by the owner, no assigner",
      });
    }
    return;
  }

  const { assignedByMemberId } = actionItem;
  if (assignedByMemberId === null || assignedByMemberId === actionItem.ownerMemberId) {
    return yield* new DecisionExtractionShapeError({
      field: `${field}.assignedByMemberId`,
      reason: "Assigned work requires a different conversation member as the assigner",
    });
  }
  yield* requireDecisionReference({
    references: memberIds,
    field: `${field}.assignedByMemberId`,
    value: assignedByMemberId,
  });

  const sourcesMatchOwnership = Array.every(actionItem.ownershipSources, (source) => {
    if (Array.contains(requirement.ownerRoles, source.role)) {
      return sourceIsAuthoredBy(source, actionItem.ownerMemberId);
    }

    return (
      Array.contains(requirement.assignerRoles, source.role) &&
      sourceIsAuthoredBy(source, assignedByMemberId)
    );
  });

  if (!sourcesMatchOwnership) {
    return yield* new DecisionExtractionShapeError({
      field: `${field}.ownershipSources`,
      reason: `${actionItem.ownershipKind} ownership source roles and authors must match the ownership kind`,
    });
  }

  const assignerMessages = authoredBy(assignedByMemberId, requirement.assignerRoles);
  if (assignerMessages.length === 0) {
    return yield* new DecisionExtractionShapeError({
      field: `${field}.ownershipSources`,
      reason: `${actionItem.ownershipKind} work requires a ${requirement.assignerRoles.join(" or ")} quote authored by the assigner`,
    });
  }

  if (!requirement.requiresOrder) {
    return;
  }

  if (ownerMessages.length === 0) {
    return yield* new DecisionExtractionShapeError({
      field: `${field}.ownershipSources`,
      reason: "Requested work requires an acceptance quote authored by the owner",
    });
  }

  const accepted = Array.some(ownerMessages, (acceptance) =>
    Array.some(assignerMessages, (request) => Order.lessThan(byCreatedAt)(request, acceptance)),
  );

  if (!accepted) {
    return yield* new DecisionExtractionShapeError({
      field: `${field}.ownershipSources`,
      reason: "Requested work requires the owner's acceptance after the request",
    });
  }
});
