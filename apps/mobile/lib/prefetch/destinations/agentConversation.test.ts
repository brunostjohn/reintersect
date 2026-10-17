/// <reference types="jest" />

// biome-ignore-all lint/correctness/noUndeclaredVariables: the jest object is injected by the jest-expo runtime (typed via the reference above)

import type { Zero } from "@/lib/prefetch/types";
import { agentConversationPrefetchJob } from "./agentConversation";

jest.mock("@reintersect/effect/schema", () => ({
  AGENT_CAPABILITIES: {
    reintersect: { activity: true },
    claudeCode: { activity: true },
    codex: { activity: true },
  },
}));
jest.mock("@reintersect/zero", () => {
  const named = (name: string) => (args: unknown) => ({ name, args });

  return {
    getAgentConversationOpenQueries: ({
      conversationId,
      activity,
    }: {
      conversationId: string;
      activity?: boolean;
    }) => ({
      conversation: named("ai.conversation")({ id: conversationId }),
      firstEventPage: named("ai.conversationEvents")({ conversationId }),
      queuedMessages: named("ai.queuedMessages")({ conversationId }),
      panelTabs: named("panelTabs.forConversation")({ conversationId }),
      tasks: activity === true ? named("ai.conversationTasks")({ conversationId }) : undefined,
      runningTasks:
        activity === true ? named("ai.conversationRunningTasks")({ conversationId }) : undefined,
    }),
    queries: {
      ai: { modelProviders: named("ai.modelProviders") },
      orgs: {
        agentChatAutoShare: named("orgs.agentChatAutoShare"),
        agentChatAutoShareCircles: named("orgs.agentChatAutoShareCircles"),
      },
    },
  };
});

const namesFor = (target: Parameters<typeof agentConversationPrefetchJob>[0]) => {
  const preload = jest.fn((query: { readonly name: string }) => ({ cleanup: jest.fn(), query }));

  agentConversationPrefetchJob(target).run({ preload } as unknown as Zero);

  return preload.mock.calls.map(([query]) => query.name);
};

describe("agentConversationPrefetchJob", () => {
  it("warms the transcript's first frame without knowing the agent kind", () => {
    expect(namesFor({ conversationId: "chat-1" })).toEqual([
      "ai.conversation",
      "ai.conversationEvents",
      "ai.queuedMessages",
      "ai.modelProviders",
      "orgs.agentChatAutoShare",
      "orgs.agentChatAutoShareCircles",
    ]);
  });

  it("adds panel tabs once the kind is known, and tasks for harness agents", () => {
    expect(namesFor({ conversationId: "chat-1", conversationType: "codex" })).toContain(
      "panelTabs.forConversation",
    );
    expect(namesFor({ conversationId: "chat-1", conversationType: "claudeCode" })).toEqual(
      expect.arrayContaining(["ai.conversationTasks", "ai.conversationRunningTasks"]),
    );
    expect(namesFor({ conversationId: "chat-1", conversationType: "reintersect" })).not.toContain(
      "ai.conversationTasks",
    );
  });

  it("keys by conversation only", () => {
    expect(agentConversationPrefetchJob({ conversationId: "chat-1" }, "visible").key).toBe(
      agentConversationPrefetchJob({ conversationId: "chat-1", conversationType: "claudeCode" })
        .key,
    );
  });
});
