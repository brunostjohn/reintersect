import type { ConversationType } from "@reintersect/database/browser";
import type { PrefetchJob, PrefetchPriority } from "@/lib/prefetch/types";
import { AGENT_CAPABILITIES } from "@reintersect/effect/schema";
import { getAgentConversationOpenQueries, queries } from "@reintersect/zero";
import { PREFETCH_TTL } from "@/lib/prefetch/types";

export interface AgentConversationTarget {
  readonly conversationId: string;
  readonly conversationType?: ConversationType | null;
}

const hasHarnessActivity = (type: ConversationType) =>
  type !== "reintersect" && AGENT_CAPABILITIES[type].activity;

export const agentConversationPrefetchJob = (
  { conversationId, conversationType }: AgentConversationTarget,
  priority: PrefetchPriority = "intent",
): PrefetchJob => ({
  key: `agent:${conversationId}`,
  priority,
  run: (zero) => {
    const options = { ttl: PREFETCH_TTL[priority] };
    const known = conversationType ?? undefined;
    const open = getAgentConversationOpenQueries({
      conversationId,
      activity: known !== undefined && hasHarnessActivity(known),
    });

    return [
      zero.preload(open.conversation, options),
      zero.preload(open.firstEventPage, options),
      zero.preload(open.queuedMessages, options),
      zero.preload(queries.ai.modelProviders({}), options),
      zero.preload(queries.orgs.agentChatAutoShare(), options),
      zero.preload(queries.orgs.agentChatAutoShareCircles(), options),
      ...(known === undefined ? [] : [zero.preload(open.panelTabs, options)]),
      ...(open.tasks === undefined ? [] : [zero.preload(open.tasks, options)]),
      ...(open.runningTasks === undefined ? [] : [zero.preload(open.runningTasks, options)]),
    ];
  },
});
