import type { JSONContent } from "@tiptap/core";
import { PrismaService } from "@reintersect/database";
import {
  countResourceCitationsByRef,
  type PreparedDecisionConversation,
} from "@reintersect/decisions";
import {
  connectorResourceProviderOfTarget,
  connectorResourceRefDetails,
} from "@reintersect/effect/schema";
import { Array, Effect, HashMap, HashSet, Option, Order, pipe, Schema } from "effect";

class DecisionCallUnavailableError extends Schema.TaggedError<DecisionCallUnavailableError>()(
  "DecisionCallUnavailableError",
  { callId: Schema.String, message: Schema.String },
) {}

interface CreateDecisionResourcesOptions {
  decisionId: string;
  teamId: string;
  conversation: PreparedDecisionConversation;
  document: JSONContent;
}

const byCitationCountDesc = Order.reverse(
  Order.mapInput(Order.number, (row: { citationCount: number }) => row.citationCount),
);

export const createDecisionResourcesInTransaction = Effect.fn("decision.createResources")(
  function* ({ decisionId, teamId, conversation, document }: CreateDecisionResourcesOptions) {
    const db = yield* PrismaService;
    const references = Array.filter(
      conversation.conversation.references ?? [],
      (reference) => reference.kind === "resource",
    );

    if (references.length === 0) return 0;

    const team = yield* db.team.findUniqueOrThrow({
      where: { id: teamId },
      select: { orgId: true },
    });
    const callReferences = Array.filter(
      references,
      (reference) => reference.provider === "reintersect" && reference.objectKind === "call",
    );

    if (callReferences.length > 0) {
      const callsWithParts = Array.filter(callReferences, ({ parts }) => parts.length > 0);
      const calls = yield* db.call.findMany({
        where: {
          id: { in: Array.map(callReferences, ({ callId }) => callId) },
          organizationId: team.orgId,
          teamId,
          postId: conversation.conversation.conversationId,
          status: "ended",
          recapDeletedAt: null,
        },
        select: {
          id: true,
          transcriptSegments: {
            where: {
              transcriptVersion: {
                in: Array.map(callsWithParts, ({ transcriptVersion }) => transcriptVersion),
              },
            },
            select: { transcriptVersion: true },
          },
        },
      });
      const availableCallIds = HashSet.fromIterable(Array.map(calls, ({ id }) => id));
      const availableVersions = HashSet.fromIterable(
        Array.flatMap(calls, ({ id, transcriptSegments }) =>
          Array.map(transcriptSegments, ({ transcriptVersion }) => `${id}:${transcriptVersion}`),
        ),
      );
      const missing = Array.findFirst(
        callReferences,
        ({ callId, transcriptVersion, parts }) =>
          !HashSet.has(availableCallIds, callId) ||
          (parts.length > 0 && !HashSet.has(availableVersions, `${callId}:${transcriptVersion}`)),
      );

      if (Option.isSome(missing)) {
        return yield* new DecisionCallUnavailableError({
          callId: missing.value.callId,
          message: "A cited call transcript is unavailable",
        });
      }
    }

    yield* db.connectorResource.createMany({
      data: Array.map(references, (reference) => {
        const link = {
          provider: connectorResourceProviderOfTarget(reference.provider),
          externalRef: reference.referenceId,
          url: reference.url,
        };

        return {
          ...link,
          organizationId: team.orgId,
          title: reference.label,
          description: "",
          details: connectorResourceRefDetails(link),
          goneAt: reference.unavailableReason === "gone" ? new Date(reference.capturedAt) : null,
        };
      }),
      skipDuplicates: true,
    });
    const stored = yield* db.connectorResource.findMany({
      where: {
        organizationId: team.orgId,
        externalRef: { in: Array.map(references, (reference) => reference.referenceId) },
      },
      select: { id: true, externalRef: true },
    });
    const ids = HashMap.fromIterable(
      Array.map(stored, (row) => [row.externalRef, row.id] as const),
    );
    const citations = countResourceCitationsByRef(document);
    const data = pipe(
      references,
      Array.map((reference) => ({
        provider: connectorResourceProviderOfTarget(reference.provider),
        externalRef: reference.referenceId,
        connectorResourceId: Option.getOrNull(HashMap.get(ids, reference.referenceId)),
        label: reference.label,
        url: reference.url,
        citationCount: Option.getOrElse(HashMap.get(citations, reference.referenceId), () => 0),
        coverage: reference.coverage,
        unavailableReason: reference.unavailableReason,
      })),
      Array.sortBy(byCitationCountDesc),
      Array.map((row, index) => ({
        ...row,
        decisionId,
        organizationId: team.orgId,
        rank: index + 1,
      })),
    );

    yield* db.teamMessageBoardPostDecisionResource.createMany({ data, skipDuplicates: true });
    yield* Effect.annotateCurrentSpan({
      "decision.resource_count": data.length,
      "decision.resource_cited_count": Array.countBy(data, (row) => row.citationCount > 0),
    });

    return data.length;
  },
);
