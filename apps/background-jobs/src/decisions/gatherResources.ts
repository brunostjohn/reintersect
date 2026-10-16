import type { DecisionResourceUnavailableReason } from "@reintersect/decisions";
import type { ConnectorResourceLink } from "@reintersect/effect/schema";
import type { ProjectedSegment } from "@reintersect/tiptap/isomorphic/projection";
import type {
  DecisionResourceRead,
  DecisionResourceTarget,
  MaterialOutcome,
  ResourceCandidate,
  ResourceRow,
} from "./types";
import { targetOfConnectorResource } from "@reintersect/effect/schema";
import { DecisionSourceMaterial } from "@reintersect/effect/services";
import {
  Array,
  Clock,
  Duration,
  Effect,
  HashMap,
  HashSet,
  Match,
  Option,
  pipe,
  Record,
} from "effect";
import { loadDecisionResourceCandidates } from "./gatherResourceCandidates";

const DECISION_RESOURCE_READ_CONCURRENCY = 2;
const DECISION_RESOURCE_READ_DEADLINE = Duration.seconds(90);

export interface LoadDecisionResourceReferencesOptions {
  readonly connectedCircle: boolean;
  readonly organizationId: string;
  readonly postId: string;
  readonly projectedSegments: readonly ProjectedSegment[];
}

const unavailableReasonOf = (
  error:
    | Effect.Effect.Error<ReturnType<DecisionSourceMaterial["read"]>>
    | { readonly _tag: "TimeoutException" },
) =>
  Match.value(error).pipe(
    Match.tag("SourceMaterialUnavailable", ({ reason }) => reason),
    Match.tag("SourceMaterialUnsupported", (): DecisionResourceUnavailableReason => "unsupported"),
    Match.tag("ExternalReferenceNotFound", (): DecisionResourceUnavailableReason => "gone"),
    Match.tag(
      "ExternalReferenceDisconnected",
      (): DecisionResourceUnavailableReason => "disconnected",
    ),
    Match.orElse((): DecisionResourceUnavailableReason => "provider_error"),
  );

const decisionTarget = (link: ConnectorResourceLink) =>
  targetOfConnectorResource(link).pipe(
    Option.filter(
      (target) => target.provider !== "reintersect" && target.provider !== "integration",
    ),
  );

interface ReadMaterialOptions {
  readonly deadlineAt: number;
  readonly organizationId: string;
  readonly target: Option.Option<DecisionResourceTarget>;
  readonly gone: boolean;
}

const readMaterial = Effect.fn("decision.gatherResources.read")(function* ({
  deadlineAt,
  organizationId,
  target,
  gone,
}: ReadMaterialOptions) {
  const material = yield* DecisionSourceMaterial;

  if (gone) return { kind: "unavailable", reason: "gone" } satisfies MaterialOutcome;
  if (Option.isNone(target)) {
    return { kind: "unavailable", reason: "unsupported" } satisfies MaterialOutcome;
  }

  const now = yield* Clock.currentTimeMillis;
  const remaining = deadlineAt - now;

  if (remaining <= 0) return { kind: "unavailable", reason: "budget" } satisfies MaterialOutcome;

  return yield* material.read({ orgId: organizationId, target: target.value }).pipe(
    Effect.timeout(Duration.millis(remaining)),
    Effect.map((read): MaterialOutcome => ({ kind: "material", material: read })),
    Effect.catchAll((error) =>
      Effect.logWarning("Decision resource material is unavailable", {
        cause: error._tag,
        provider: target.value.provider,
      }).pipe(
        Effect.as({
          kind: "unavailable",
          reason: unavailableReasonOf(error),
        } satisfies MaterialOutcome),
      ),
    ),
  );
});

const CONNECTED_CIRCLE_UNREAD: MaterialOutcome = { kind: "unavailable", reason: "unsupported" };

interface ResourceReadOptions {
  readonly candidate: ResourceCandidate;
  readonly row: Option.Option<ResourceRow>;
  readonly target: Option.Option<DecisionResourceTarget>;
  readonly outcome: MaterialOutcome;
}

const resourceRead = ({ candidate, row, target, outcome }: ResourceReadOptions) => {
  const canonical = outcome.kind === "material" ? outcome.material.canonicalLink : undefined;

  return {
    originalRef: candidate.link.externalRef,
    candidate: canonical === undefined ? candidate : { ...candidate, link: canonical },
    row:
      canonical === undefined
        ? row
        : Option.map(row, (stored) => ({ ...stored, url: canonical.url })),
    target: canonical === undefined ? target : decisionTarget(canonical),
    outcome,
  } satisfies DecisionResourceRead;
};

export const loadDecisionResourceReferences = Effect.fn("decision.gatherResources")(function* ({
  connectedCircle,
  organizationId,
  postId,
  projectedSegments,
}: LoadDecisionResourceReferencesOptions) {
  const { candidates, dismissed, inlineCount, linkedCount, refByUrl } =
    yield* loadDecisionResourceCandidates({
      connectedCircle,
      organizationId,
      postId,
      projectedSegments,
    });
  const now = yield* Clock.currentTimeMillis;
  const deadlineAt = now + Duration.toMillis(DECISION_RESOURCE_READ_DEADLINE);
  const read = yield* Effect.forEach(
    candidates,
    ({ candidate, row }) => {
      const target = decisionTarget({
        ...candidate.link,
        url: Option.getOrElse(
          Option.map(row, (item) => item.url),
          () => candidate.link.url,
        ),
      });

      return Effect.if(connectedCircle && candidate.provider !== "web", {
        onTrue: () =>
          Effect.succeed(
            resourceRead({
              candidate,
              row: Option.map(row, (stored) => ({ ...stored, syncedAt: null })),
              target,
              outcome: CONNECTED_CIRCLE_UNREAD,
            }),
          ),
        onFalse: () =>
          readMaterial({
            deadlineAt,
            organizationId,
            target,
            gone: Option.exists(row, (item) => item.goneAt !== null),
          }).pipe(Effect.map((outcome) => resourceRead({ candidate, row, target, outcome }))),
      });
    },
    { concurrency: DECISION_RESOURCE_READ_CONCURRENCY },
  );
  const unique = pipe(
    read,
    Array.filter(({ candidate }) => !HashSet.has(dismissed, candidate.link.externalRef)),
    Array.groupBy(({ candidate }) => candidate.link.externalRef),
    Record.values,
    Array.map((group) => {
      const item = Option.getOrElse(
        Array.findFirst(
          group,
          ({ outcome, originalRef, candidate }) =>
            outcome.kind === "material" && originalRef === candidate.link.externalRef,
        ).pipe(
          Option.orElse(() => Array.findFirst(group, ({ outcome }) => outcome.kind === "material")),
        ),
        () => group[0],
      );

      return {
        ...item,
        candidate: {
          ...item.candidate,
          linkedToPost: Array.some(group, ({ candidate }) => candidate.linkedToPost),
        },
      };
    }),
  );
  const aliases = HashMap.fromIterable(
    Array.map(
      read,
      ({ originalRef, candidate }) => [originalRef, candidate.link.externalRef] as const,
    ),
  );
  const included = HashSet.fromIterable(
    Array.map(unique, ({ candidate }) => candidate.link.externalRef),
  );

  yield* Effect.annotateCurrentSpan({
    "decision.gather.resource_count": unique.length,
    "decision.gather.resource_inline_count": inlineCount,
    "decision.gather.resource_linked_count": linkedCount,
  });

  return {
    resources: unique,
    refByUrl: HashMap.filterMap(refByUrl, (ref) =>
      HashMap.get(aliases, ref).pipe(
        Option.filter((canonical) => HashSet.has(included, canonical)),
      ),
    ),
  };
});
