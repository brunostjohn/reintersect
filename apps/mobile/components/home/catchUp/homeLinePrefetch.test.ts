/// <reference types="jest" />

// biome-ignore-all lint/correctness/noUndeclaredVariables: the jest object is injected by the jest-expo runtime (typed via the reference above)

import type { HomeJobOptions } from "@/components/home/homeTargetPrefetch";
import { homeHrefPrefetchJob } from "./homeLinePrefetch";

function mockJob(name: string) {
  return (target: unknown, priority: unknown = "intent") => ({
    key: name,
    priority,
    run: () => [],
    target,
  });
}

jest.mock("@/lib/routes", () => ({
  trustedRedirectUrl: (href: string) => new URL(href, "https://reintersect.invalid"),
}));
jest.mock("@/components/activity/activityTabPrefetch", () => ({
  activityNeedsYouPrefetchJob: (priority: unknown) => mockJob("needsYou")(undefined, priority),
  activitySubjectPrefetchJob: mockJob("subject"),
}));
jest.mock("@/components/calls/recap/callRecapPrefetch", () => ({
  callRecapPrefetchJob: mockJob("recap"),
}));
jest.mock("@/components/circleChat/circleChatPrefetchJobs", () => ({
  circleChatPrefetchJob: mockJob("circleChatMessage"),
  dmPrefetchJob: mockJob("dm"),
}));
jest.mock("@/components/home/homeTargetPrefetch", () => ({
  homeCircleChatJob: (signal: unknown) => mockJob("circleChat")(signal),
  homeConversationJob: (target: unknown) => mockJob("conversation")(target),
}));
jest.mock("@/lib/prefetch/destinations/agentConversation", () => ({
  agentConversationPrefetchJob: mockJob("agent"),
}));

const LAUNCH = {
  teamId: "team-launch",
  team: { slug: "launch", kind: "chat", external: false },
};

const OPTIONS = {
  context: {
    chatEnabled: true,
    myMemberId: "member-ada",
    circleSignals: [LAUNCH],
    now: 0,
  },
  priority: "likely",
} as unknown as HomeJobOptions;

const jobOf = (href: string) =>
  homeHrefPrefetchJob(href, OPTIONS) as unknown as {
    readonly key: string;
    readonly target: unknown;
  } | null;

describe("homeHrefPrefetchJob", () => {
  it("opens the Activity tab, landing on the brief's subject when it names one", () => {
    expect(jobOf("/activity?from=home_needs_line")?.key).toBe("needsYou");
    expect(jobOf("/activity?subject=chat%3Am1&from=home_brief")).toMatchObject({
      key: "subject",
      target: { subjectKey: "chat:m1", chatEnabled: true },
    });
  });

  it("resolves a conversation's circle from the Home signals", () => {
    expect(jobOf("/circles/launch/conversation/post-7")).toMatchObject({
      key: "conversation",
      target: { postId: "post-7", teamId: "team-launch" },
    });
  });

  it("warms agent conversations and people", () => {
    expect(jobOf("/agents/chat-1")).toMatchObject({
      key: "agent",
      target: { conversationId: "chat-1" },
    });
    expect(jobOf("/people/member-kai")).toMatchObject({ key: "dm", target: "member-kai" });
  });

  it("ignores links it can't place", () => {
    expect(jobOf("https://example.com/elsewhere")).toBeNull();
    expect(jobOf("/settings/billing")).toBeNull();
  });
});
