import type { ActivitySignalKind } from "@reintersect/effect/schema";
import type { ActivityClassification, ActivityFacts } from "#lib/notifications/types";
import type { ActivitySignalInput } from "./recordSignals";
import { legacyRequestIdentity, legacyRequestMode } from "@reintersect/effect/schema";
import { Option } from "effect";

export interface BridgedEvent {
  readonly memberId: string;
  readonly classification: ActivityClassification;
  readonly sourceKey: string;
  readonly actorId: string | null;
}

interface BridgeSignalOptions {
  readonly kind: ActivitySignalKind;
  readonly facts: ActivityFacts;
  readonly deleteKeys: ReadonlyArray<string>;
  readonly occurredAt: number;
}

export const bridgeSignal =
  ({ kind, facts, deleteKeys, occurredAt }: BridgeSignalOptions) =>
  ({ memberId, classification, sourceKey, actorId }: BridgedEvent): ActivitySignalInput => ({
    signal: {
      kind,
      memberId,
      subject: { kind: classification.subjectKind, id: classification.subjectId },
      occurrenceKey: sourceKey,
      position: null,
      actorId,
      occurredAt,
      readThroughKey: null,
      repliedThroughKey: null,
      readAt: null,
      repliedAt: null,
      watching: false,
      reason: classification.reason,
      tier: classification.tier,
      verb: classification.verb,
      target: classification.target,
      request:
        classification.tier === "needsYou"
          ? {
              identity: legacyRequestIdentity({
                subjectKind: classification.subjectKind,
                subjectId: classification.subjectId,
                reason: classification.reason,
                target: classification.target,
                sourceKey,
                at: occurredAt,
              }),
              mode: legacyRequestMode(classification.reason),
            }
          : null,
    },
    context: {
      circleId: Option.getOrNull(facts.circleId),
      cardId: Option.getOrNull(facts.cardId),
      title: Option.getOrNull(facts.title),
      titleByMachine: facts.titleByMachine,
      agentKind: Option.getOrNull(facts.agentKind),
    },
    deleteKeys,
  });
