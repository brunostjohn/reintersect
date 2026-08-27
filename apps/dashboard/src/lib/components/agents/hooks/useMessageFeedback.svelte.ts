import type { AgentMessageFeedbackRating } from "@reintersect/effect/schema";
import { mutators } from "@reintersect/zero";
import { useZero } from "@reintersect/zero-svelte";
import { captureException } from "@sentry/sveltekit";

export interface SetMessageFeedbackOptions {
  assistantMessageId: string;
  id: string;
  rating: AgentMessageFeedbackRating;
  reason: string | null;
}

export interface MessageFeedbackApi {
  clear: (id: string) => Promise<void>;
  set: (options: SetMessageFeedbackOptions) => Promise<void>;
}

export const useMessageFeedback = (
  getConversationId: () => string | undefined,
): MessageFeedbackApi => {
  const z = useZero();

  const settle = async (server: Promise<{ type: "success" | "error" }>) => {
    const result = await server.catch((error: unknown) => ({ type: "error" as const, error }));

    if (result.type === "error") captureException(result);
  };

  return {
    clear: (id) => settle(z.mutate(mutators.ai.clearMessageFeedback({ id })).server),
    set: (options) => {
      const conversationId = getConversationId();

      if (conversationId === undefined) return Promise.resolve();

      return settle(
        z.mutate(mutators.ai.setMessageFeedback({ ...options, conversationId })).server,
      );
    },
  };
};
