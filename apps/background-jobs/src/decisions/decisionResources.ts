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
import { Array, Effect, HashMap, Option, Order, pipe } from "effect";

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
