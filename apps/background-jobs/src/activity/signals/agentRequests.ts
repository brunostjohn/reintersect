import type { ActivitySignalBuilderInput } from "#activity/notificationSignals";
import type { AgentPlacement } from "./agentChat";
import { PrismaService } from "@reintersect/database";
import { Clock, Effect, Option } from "effect";
import { agentRequestSignals, loadAgentChat } from "./agentChat";
import { runAttentionSignals } from "./agents";

interface AttentionPayload {
  readonly conversationId: string;
  readonly approvalId?: string | undefined;
  readonly inputRequestId?: string | undefined;
  readonly streamId?: string | undefined;
  readonly runEventId?: string | undefined;
}

interface GateRequestOptions {
  readonly conversationId: string;
  readonly memberIds: ReadonlyArray<string>;
  readonly identity: string;
  readonly occurredAt: number;
  readonly placement: Pick<AgentPlacement, "reason" | "verb">;
}

const gateRequestSignals = Effect.fn("activity.signals.agentGateRequest")(function* ({
  conversationId,
  memberIds,
  identity,
  occurredAt,
  placement,
}: GateRequestOptions) {
  const chat = yield* loadAgentChat({ conversationId, memberIds });

  return Option.match(chat, {
    onNone: () => [],
    onSome: (found) =>
      agentRequestSignals({
        kind: "agent-needs-attention",
        chat: found,
        occurrenceKey: identity,
        occurredAt,
        starterId: null,
        memberIds,
        placementOf: () => ({ ...placement, tier: "needsYou", target: null, request: identity }),
      }),
  });
});

export const needsAttentionSignals = Effect.fn("activity.signals.needsAttention")(function* (
  input: ActivitySignalBuilderInput<AttentionPayload>,
) {
  const db = yield* PrismaService;

  const { conversationId, approvalId, inputRequestId } = input.payload;

  if (approvalId !== undefined) {
    const approval = yield* db.agentToolApproval.findUnique({
      where: { id: approvalId },
      select: { createdAt: true },
    });

    if (approval === null) return [];

    return yield* gateRequestSignals({
      conversationId,
      memberIds: input.memberIds,
      identity: `approval:${approvalId}`,
      occurredAt: approval.createdAt.getTime(),
      placement: { reason: "agentApproval", verb: "approve" },
    });
  }

  if (inputRequestId !== undefined) {
    return yield* gateRequestSignals({
      conversationId,
      memberIds: input.memberIds,
      identity: `input:${inputRequestId}`,
      occurredAt: yield* Clock.currentTimeMillis,
      placement: { reason: "agentNeedsInput", verb: "answer" },
    });
  }

  return yield* runAttentionSignals(input);
});
