import { PrismaService } from "@reintersect/database";
import { connectorResourceStateOf } from "@reintersect/effect/schema";
import { Effect } from "effect";
import { ConnectorScheduling } from "#memory/connectorScheduling";

export interface ConnectorResourceStatus {
  readonly details: unknown;
  readonly state: string | null;
}

export const connectorResourceTerminal = (status: ConnectorResourceStatus) =>
  connectorResourceStateOf(status).terminal;

export interface ConnectorResourceChangeOptions {
  readonly externalRef: string;
  readonly next: ConnectorResourceStatus;
  readonly now: Date;
  readonly organizationId: string;
  readonly previous: ConnectorResourceStatus;
}

export const recordConnectorResourceChange = Effect.fn("memory.connectorResources.change")(
  function* ({ externalRef, next, now, organizationId, previous }: ConnectorResourceChangeOptions) {
    const db = yield* PrismaService;
    const scheduling = yield* ConnectorScheduling;

    if (connectorResourceTerminal(previous) || !connectorResourceTerminal(next)) return;

    const { count } = yield* db.agentMemory.updateMany({
      where: {
        organizationId,
        forgottenAt: null,
        retiredAt: null,
        supersededAt: null,
        provenance: { some: { sourceKind: "connector", externalRef } },
      },
      data: { updatedAt: now },
    });

    if (count === 0) return;

    yield* scheduling.scheduleMemoryConsolidation({ organizationId });
    yield* Effect.logInfo("Queued consolidation for the memories a closed connector item sourced", {
      externalRef,
      memories: count,
      organizationId,
      state: next.state,
    });
  },
);
