import type { StartAgentConversationOutcome } from "$lib/components/agents/hooks/useStartAgentConversation.svelte";
import { m } from "@reintersect/copy/messages";
import { Match } from "effect";
import { toast } from "svelte-sonner";
import { analytics } from "$lib/analytics";
import { useStartAgentConversation } from "$lib/components/agents/hooks/useStartAgentConversation.svelte";
import { providerConnection } from "$lib/components/ui/settings/parts/agents/connect/providerConnection.svelte";

interface RecapFollowUpOptions {
  readonly callId: () => string;
  readonly enabled: () => boolean;
}

export const useRecapFollowUp = ({ callId, enabled }: RecapFollowUpOptions) => {
  const agent = useStartAgentConversation({ enabled });

  let pending = $state(false);

  const settle = (outcome: StartAgentConversationOutcome) =>
    Match.value(outcome).pipe(
      Match.when("started", () =>
        analytics.capture("call_followup_requested", { call_id: callId() }),
      ),
      Match.when("no_model", () => {
        providerConnection.open = true;
      }),
      Match.when("failed", () => {
        toast.error(m.calls_recap_followup_failed());
      }),
      Match.when("rejected", () => undefined),
      Match.exhaustive,
    );

  const request = async (message: string) => {
    if (pending) return;

    pending = true;

    const outcome = await agent.start(message).catch((): StartAgentConversationOutcome => "failed");

    pending = false;
    settle(outcome);
  };

  return {
    get enabled() {
      return enabled() && agent.enabled === true;
    },
    get pending() {
      return pending;
    },
    request,
  };
};
