import type { ConnectorMemoryEvent } from "@reintersect/effect/schema";
import { sourceKey } from "@reintersect/agent-memory";
import { PrismaService } from "@reintersect/database";
import { Effect, Option } from "effect";

export interface ConnectorRevisionOptions {
  readonly event: ConnectorMemoryEvent;
  readonly organizationId: string;
}

export const connectorRevisionKey = (event: ConnectorMemoryEvent) =>
  sourceKey({
    sourceKind: "connector",
    externalRef: event.externalRef,
    eventId: event.eventId,
    externalUrl: event.url,
  });

export const connectorRevisionExtracted = Effect.fn("memory.connectorRevision.extracted")(
  function* ({ event, organizationId }: ConnectorRevisionOptions) {
    const db = yield* PrismaService;

    const recorded = yield* db.agentMemoryProvenance
      .findFirst({
        where: {
          externalRef: event.externalRef,
          memory: { organizationId },
          sourceKey: connectorRevisionKey(event),
        },
        select: { id: true },
      })
      .pipe(Effect.map(Option.fromNullable));

    return Option.isSome(recorded);
  },
);
