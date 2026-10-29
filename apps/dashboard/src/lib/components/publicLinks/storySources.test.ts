import { Option } from "effect";
import { describe, expect, it } from "vitest";
import { type StoryLinkRow, storyPublicLinkSource, storyShareRefusal } from "./storySources";

const VIEWER = "member-1";

const story = (overrides: Partial<StoryLinkRow> = {}): StoryLinkRow => ({
  id: "story-1",
  audienceKind: "workspace",
  audienceTeamId: null,
  audienceAgentConversationId: null,
  audienceMemberId: null,
  dismissedAt: null,
  mergedIntoStoryId: null,
  archivedAt: null,
  state: { docRevision: 14 },
  ...overrides,
});

const CHAT_STORY = story({ audienceKind: "agentChat", audienceAgentConversationId: "chat-1" });

const sourceOf = (row: StoryLinkRow, chat?: { id: string; memberId: string }) =>
  Option.getOrUndefined(storyPublicLinkSource({ story: row, chat }));

const OPEN_TARGET = {
  kind: "story",
  audience: "workspace",
  circle: null,
  ownerMemberId: null,
  viewerMemberId: VIEWER,
  closed: false,
} as const;

describe("story public link source", () => {
  it("shares a workspace story with no circle, no owner and its document revision", () => {
    expect(sourceOf(story())).toEqual({
      kind: "story",
      storyId: "story-1",
      teamId: null,
      audience: "workspace",
      ownerMemberId: null,
      closed: false,
      docRevision: 14,
    });
  });

  it("names the audience circle of a circle story and counts a story without state as new", () => {
    expect(
      sourceOf(story({ audienceKind: "circle", audienceTeamId: "team-1", state: undefined })),
    ).toMatchObject({ audience: "circle", teamId: "team-1", docRevision: 0 });
  });

  it("waits for an agent chat story's chat, then names its owner", () => {
    expect(sourceOf(CHAT_STORY)).toBeUndefined();
    expect(sourceOf(CHAT_STORY, { id: "chat-other", memberId: VIEWER })).toBeUndefined();
    expect(sourceOf(CHAT_STORY, { id: "chat-1", memberId: "member-2" })).toMatchObject({
      audience: "agentChat",
      ownerMemberId: "member-2",
    });
  });

  it("makes a member story its member's own", () => {
    expect(sourceOf(story({ audienceKind: "member", audienceMemberId: VIEWER }))).toMatchObject({
      audience: "member",
      ownerMemberId: VIEWER,
    });
  });

  it("marks a dismissed, merged or archived story closed", () => {
    expect(sourceOf(story({ dismissedAt: 1000 }))?.closed).toBe(true);
    expect(sourceOf(story({ mergedIntoStoryId: "story-2" }))?.closed).toBe(true);
    expect(sourceOf(story({ archivedAt: 1000 }))?.closed).toBe(true);
  });
});

describe("story share refusal", () => {
  it("lets anyone who can read a workspace or circle story share it", () => {
    expect(storyShareRefusal(OPEN_TARGET)).toBeNull();
    expect(
      storyShareRefusal({
        ...OPEN_TARGET,
        audience: "circle",
        circle: { external: false, connected: false },
      }),
    ).toBeNull();
    expect(storyShareRefusal({ ...OPEN_TARGET, ownerMemberId: VIEWER })).toBeNull();
  });

  it("has no story reason for other kinds or before the gate is known", () => {
    expect(storyShareRefusal(undefined)).toBeNull();
    expect(
      storyShareRefusal({ kind: "agentChat", ownerMemberId: "member-2", viewerMemberId: VIEWER }),
    ).toBeNull();
  });

  it("names why a story can't be shared, closed first as the server checks it", () => {
    expect(storyShareRefusal({ ...OPEN_TARGET, closed: true, audience: "pair" })).toBe(
      "story_closed",
    );
    expect(storyShareRefusal({ ...OPEN_TARGET, audience: "pair" })).toBe("pair_story");
    expect(
      storyShareRefusal({ ...OPEN_TARGET, audience: "agentChat", ownerMemberId: "member-2" }),
    ).toBe("not_owner");
    expect(
      storyShareRefusal({
        ...OPEN_TARGET,
        audience: "circle",
        circle: { external: true, connected: false },
      }),
    ).toBe("external_circle");
    expect(
      storyShareRefusal({
        ...OPEN_TARGET,
        audience: "circle",
        circle: { external: false, connected: true },
      }),
    ).toBe("external_circle");
  });
});
