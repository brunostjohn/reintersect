import type { AgentUIMessage } from "@reintersect/background-jobs/ai";
import type { ConversationType } from "@reintersect/database/browser";
import type { mutators } from "@reintersect/zero";

export type PendingSendMutation =
  | { readonly kind: "start"; readonly args: Parameters<typeof mutators.ai.startGeneration>[0] }
  | { readonly kind: "queue"; readonly args: Parameters<typeof mutators.ai.enqueueMessage>[0] }
  | { readonly kind: "steer"; readonly args: Parameters<typeof mutators.ai.steerGeneration>[0] };

export interface PendingSend {
  readonly id: string;
  readonly conversationId: string;
  readonly conversationType: ConversationType;
  readonly message: AgentUIMessage;
  readonly mutation: PendingSendMutation;
  readonly status: "sending" | "failed";
  readonly startedAt: number;
}
