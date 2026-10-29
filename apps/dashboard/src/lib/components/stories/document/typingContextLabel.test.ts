import { STORY_PARITY_GATES, STORY_PARITY_STORIES } from "@reintersect/database/storyAccessParity";
import { formatStoryGate, type StoryGateKind } from "@reintersect/effect/schema";
import { Array, Option } from "effect";
import { describe, expect, it } from "vitest";
import { type StoryAudienceRow, storyAudienceGate, storyTypingText } from "./typingContextLabel";

const label = (kind: StoryGateKind, text: string) => ({
  kind,
  label: text,
  people: [],
  peopleCount: 0,
});

const typing = (gateLabel: ReturnType<typeof label> | undefined) =>
  storyTypingText({ gated: true, gateLabel, workspaceName: "Acme" });

const NO_AUDIENCE: StoryAudienceRow = {
  audienceKind: "workspace",
  audienceTeamId: null,
  audiencePairAId: null,
  audiencePairBId: null,
  audienceAgentConversationId: null,
  audienceMemberId: null,
};

describe("storyTypingText", () => {
  it("names the workspace when what you type is visible to everyone in the story", () => {
    expect(storyTypingText({ gated: false, gateLabel: undefined, workspaceName: "Acme" })).toBe(
      "Everyone in Acme can see this",
    );
  });

  it("names who can see each gate kind", () => {
    expect(typing(label("circle", "#design"))).toBe("Only people in #design can see this");
    expect(typing(label("pair", "Grace"))).toBe("Only you and Grace can see this");
    expect(typing(label("agentChat", "Pricing research"))).toBe(
      "Only people in Pricing research can see this",
    );
    expect(typing(label("member", "you"))).toBe("Only you can see this");
  });

  it("stays private without naming anyone while the gate label loads", () => {
    expect(typing(undefined)).toBe("Only some people can see this");
  });
});

describe("storyAudienceGate", () => {
  it("treats a workspace story as ungated", () => {
    expect(storyAudienceGate(NO_AUDIENCE)).toBeNull();
  });

  it("turns each private audience into its gate", () => {
    expect(
      storyAudienceGate({ ...NO_AUDIENCE, audienceKind: "circle", audienceTeamId: "team-1" }),
    ).toBe("circle:team-1");
    expect(
      storyAudienceGate({
        ...NO_AUDIENCE,
        audienceKind: "pair",
        audiencePairAId: "member-z",
        audiencePairBId: "member-a",
      }),
    ).toBe("pair:member-a:member-z");
    expect(
      storyAudienceGate({
        ...NO_AUDIENCE,
        audienceKind: "agentChat",
        audienceAgentConversationId: "chat-1",
      }),
    ).toBe("agentChat:chat-1");
    expect(
      storyAudienceGate({ ...NO_AUDIENCE, audienceKind: "member", audienceMemberId: "member-a" }),
    ).toBe("member:member-a");
  });

  it("gives no gate when the audience row is missing its id", () => {
    expect(storyAudienceGate({ ...NO_AUDIENCE, audienceKind: "circle" })).toBeNull();
  });

  it("gives every story in the parity matrix the gate the story audience rule gives it", () => {
    const dashboardGates = Array.filterMap(STORY_PARITY_STORIES, ({ row }) =>
      Option.fromNullable(storyAudienceGate(row)),
    );

    expect(dashboardGates).toEqual(Array.map(STORY_PARITY_GATES, formatStoryGate));
  });
});
