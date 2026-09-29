import type {
  DecisionResourceRead,
  DecisionResourceTarget,
  MaterialOutcome,
  ResourceCandidate,
  ResourceRow,
} from "./types";
import {
  applyResourceBudget,
  DECISION_OBJECT_REFERENCE_CONTEXT_LABEL_MAX_LENGTH,
  DECISION_OBJECT_REFERENCE_LABEL_MAX_LENGTH,
  DECISION_RESOURCE_MATERIAL_MAX_LENGTH,
  DECISION_RESOURCE_PARTS_MAX,
  type DecisionResourceReference,
  type DecisionResourceUnavailableReason,
  truncateText,
} from "@reintersect/decisions";
import { connectorResourceLabel } from "@reintersect/effect/schema";
import { Array, Effect, Match, Option, pipe } from "effect";

const DECISION_RESOURCE_METADATA_RESERVE = 64;

const bounded = (value: string | null | undefined, maxLength: number) => {
  const text = truncateText(value?.trim() ?? "", maxLength);

  return text.length === 0 ? null : text;
};

const objectKindOf = (target: DecisionResourceTarget) =>
  Match.value(target).pipe(
    Match.discriminatorsExhaustive("provider")({
      linear: (linear) => linear.kind ?? ("issue" as const),
      github: (github) => github.kind,
      granola: () => "note" as const,
      web: () => "page" as const,
    }),
  );

const contextLabelOf = (target: DecisionResourceTarget) =>
  Match.value(target).pipe(
    Match.discriminatorsExhaustive("provider")({
      linear: (linear) => `Linear ${linear.kind ?? "issue"}`,
      github: (github) => `GitHub ${github.kind.replace("_", " ")}`,
      granola: () => "Meeting notes",
      web: () => "Web page",
    }),
  );

const timestampOrNull = (value: string | null) =>
  value !== null && !Number.isNaN(Date.parse(value)) ? new Date(value).toISOString() : null;

const unavailableReasonAfterBudget = (
  outcome: MaterialOutcome,
  keptParts: number,
): DecisionResourceUnavailableReason | null => {
  if (outcome.kind === "unavailable") return outcome.reason;
  if (keptParts > 0) return null;

  return outcome.material.parts.length === 0 ? "empty" : "budget";
};

interface BuildReferenceOptions {
  readonly candidate: ResourceCandidate;
  readonly row: Option.Option<ResourceRow>;
  readonly target: Option.Option<DecisionResourceTarget>;
  readonly outcome: MaterialOutcome;
  readonly remaining: number;
  readonly capturedAt: string;
}

const buildReference = ({
  candidate,
  row,
  target,
  outcome,
  remaining,
  capturedAt,
}: BuildReferenceOptions) => {
  const { link, attrs, linkedToPost } = candidate;
  const synced = Option.filter(row, (item) => item.syncedAt !== null);
  const label =
    bounded(
      Option.getOrNull(Option.map(synced, (item) => item.title)),
      DECISION_OBJECT_REFERENCE_LABEL_MAX_LENGTH,
    ) ??
    bounded(attrs?.title, DECISION_OBJECT_REFERENCE_LABEL_MAX_LENGTH) ??
    truncateText(
      connectorResourceLabel(link.externalRef),
      DECISION_OBJECT_REFERENCE_LABEL_MAX_LENGTH,
    );
  const budgeted =
    outcome.kind === "material"
      ? applyResourceBudget({
          parts: Array.map(outcome.material.parts, (part) => ({
            partId: truncateText(part.partId, 200),
            kind: part.kind,
            author: bounded(part.author, DECISION_OBJECT_REFERENCE_CONTEXT_LABEL_MAX_LENGTH),
            bot: part.bot,
            url: bounded(part.url, 4096),
            text: part.text,
            createdAt: timestampOrNull(part.createdAt),
            truncated: part.truncated,
          })),
          limit: remaining,
          textLimit: DECISION_RESOURCE_MATERIAL_MAX_LENGTH,
        })
      : { parts: [], omittedKinds: [], truncated: false, used: 0 };
  const omittedKinds = pipe(
    outcome.kind === "material" ? [...outcome.material.omittedKinds, ...budgeted.omittedKinds] : [],
    Array.dedupe,
  );
  const unavailableReason = unavailableReasonAfterBudget(outcome, budgeted.parts.length);
  const reference: DecisionResourceReference = {
    referenceId: link.externalRef,
    kind: "resource",
    label,
    emoji: null,
    provider: candidate.provider,
    identifier: Option.match(target, {
      onNone: () => truncateText(link.externalRef, 4096),
      onSome: (item) => truncateText(item.identifier, 4096),
    }),
    url: truncateText(
      Option.getOrElse(
        Option.map(row, (item) => item.url),
        () => link.url,
      ),
      4096,
    ),
    contextLabel: Option.getOrNull(Option.map(target, contextLabelOf)),
    objectKind: Option.getOrElse(Option.map(target, objectKindOf), () => "issue" as const),
    state: bounded(
      Option.getOrNull(Option.map(synced, (item) => item.state)),
      DECISION_OBJECT_REFERENCE_CONTEXT_LABEL_MAX_LENGTH,
    ),
    linkedToPost,
    parts: unavailableReason === null ? budgeted.parts : [],
    coverage:
      unavailableReason === null && (budgeted.truncated || omittedKinds.length > 0)
        ? "partial"
        : "complete",
    omittedKinds: unavailableReason === null ? omittedKinds : [],
    capturedAt,
    unavailableReason,
  };

  return { reference, used: unavailableReason === null ? budgeted.used : 0 };
};

export interface BudgetDecisionResourceReferencesOptions {
  readonly resources: readonly DecisionResourceRead[];
  readonly room: number;
  readonly capturedAt: string;
}

export const budgetDecisionResourceReferences = ({
  resources,
  room,
  capturedAt,
}: BudgetDecisionResourceReferencesOptions) => {
  const materialRoom = room - resources.length * DECISION_RESOURCE_METADATA_RESERVE;

  return Array.reduce(
    resources,
    {
      references: [] as readonly DecisionResourceReference[],
      used: 0,
      omittedParts: 0,
      partLimitedResources: 0,
    },
    (state, item) => {
      const built = buildReference({
        ...item,
        remaining: materialRoom - state.used,
        capturedAt,
      });
      const omittedParts =
        item.outcome.kind === "material"
          ? item.outcome.material.parts.length - built.reference.parts.length
          : 0;

      return {
        references: [...state.references, built.reference],
        used: state.used + built.used,
        omittedParts: state.omittedParts + omittedParts,
        partLimitedResources:
          state.partLimitedResources +
          Number(omittedParts > 0 && built.reference.parts.length === DECISION_RESOURCE_PARTS_MAX),
      };
    },
  );
};

export const annotateDecisionResourceBudget = Effect.fn("decision.gatherResources.budget")(
  function* (budgeted: ReturnType<typeof budgetDecisionResourceReferences>) {
    const { references } = budgeted;

    yield* Effect.annotateCurrentSpan({
      "decision.gather.resource_unavailable_count": Array.countBy(
        references,
        (reference) => reference.unavailableReason !== null,
      ),
      "decision.gather.resource_partial_count": Array.countBy(
        references,
        (reference) => reference.coverage === "partial",
      ),
      "decision.gather.resource_truncated_count": Array.countBy(references, (reference) =>
        Array.some(reference.parts, (part) => part.truncated),
      ),
      "decision.gather.resource_material_chars": budgeted.used,
      "decision.gather.resource_part_limit": DECISION_RESOURCE_PARTS_MAX,
      "decision.gather.resource_part_limited_count": budgeted.partLimitedResources,
      "decision.gather.resource_omitted_part_count": budgeted.omittedParts,
    });
  },
);
