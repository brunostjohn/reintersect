import type { StoryHumanEditSession } from "@reintersect/story-doc";
import type { EditedStory } from "./types.ts";
import { describe, expect, it } from "@effect/vitest";
import { circleStoryGate, StoryAudience } from "@reintersect/effect/schema";
import { paragraph, text } from "@reintersect/story-doc/testing";
import { STORY_NODE } from "@reintersect/tiptap/isomorphic/story/attrs";
import { storyEditKey } from "./contract.ts";
import { analyticsRegion } from "./session.ts";
import { editSteerRow, storyEditSteerId } from "./steer.ts";

const ENDED_AT = Date.parse("2026-10-24T09:00:10.000Z");

const STORY: EditedStory = {
  row: {
    id: "story-1",
    organizationId: "org-1",
    emoji: "📱",
    title: "Mobile app",
    audienceKind: "workspace",
    audienceTeamId: null,
    audiencePairAId: null,
    audiencePairBId: null,
    audienceAgentConversationId: null,
    audienceMemberId: null,
  },
  audience: StoryAudience.Workspace(),
};

const session = (overrides: Partial<StoryHumanEditSession> = {}): StoryHumanEditSession => ({
  storyId: "story-1",
  blockId: "b1",
  memberIds: ["member-ada", "member-bo"],
  attribution: "exact",
  sigHash: "sig-1",
  gate: null,
  region: "now",
  startedAt: ENDED_AT - 4000,
  endedAt: ENDED_AT,
  before: paragraph("b1", text("The launch moved to Friday.")),
  after: paragraph("b1", text("The launch moved to Monday.")),
  createdFromScratch: false,
  ...overrides,
});

const rowFor = (edited: StoryHumanEditSession) =>
  editSteerRow({ session: edited, story: STORY, key: storyEditKey(edited) });

describe("editSteerRow", () => {
  it("keys the steer by the session so a retry writes the same row", () => {
    const edited = session();

    expect(rowFor(edited).id).toBe(storyEditSteerId(`story-1-b1-${ENDED_AT}`));
    expect(rowFor(edited)).toStrictEqual(rowFor(session()));
  });

  it("names the first exact editor and stores the texts and the changed words", () => {
    expect(rowFor(session())).toStrictEqual({
      id: storyEditSteerId(`story-1-b1-${ENDED_AT}`),
      organizationId: "org-1",
      storyId: "story-1",
      kind: "edit",
      memberId: "member-ada",
      gateKey: "story",
      blockId: "b1",
      region: "now",
      anchor: { exact: "Monday", prefix: "The launch moved to ", suffix: ".", start: 20 },
      beforeText: "The launch moved to Friday.",
      afterText: "The launch moved to Monday.",
      createdAt: new Date(ENDED_AT),
    });
  });

  it("names nobody when only the view window points at the editors", () => {
    expect(rowFor(session({ attribution: "viewWindow" })).memberId).toBeNull();
  });

  it("files the steer under the block's gate", () => {
    const gate = circleStoryGate("circle-1");

    expect(rowFor(session({ gate })).gateKey).toBe(gate);
  });

  it("keeps a deleted block's text as before with nothing after", () => {
    expect(rowFor(session({ after: null }))).toMatchObject({
      beforeText: "The launch moved to Friday.",
      afterText: null,
      anchor: undefined,
    });
  });

  it("files the steer under the region the owner placed the block in", () => {
    const live = { type: STORY_NODE.live, attrs: { blockId: "b1", kind: "decisions" } };

    expect(rowFor(session({ before: live, after: live, region: "live" })).region).toBe("live");
    expect(rowFor(session({ region: "history" })).region).toBe("history");
  });

  it("files no region when the block was gone when its session closed", () => {
    expect(rowFor(session({ after: null, region: null })).region).toBeNull();
  });
});

describe("analyticsRegion", () => {
  it("reports the block's region, folding live blocks and unplaced ones into the body", () => {
    expect(analyticsRegion(session({ region: "title" }))).toBe("title");
    expect(analyticsRegion(session({ region: "now" }))).toBe("now");
    expect(analyticsRegion(session({ region: "history" }))).toBe("history");
    expect(analyticsRegion(session({ region: "body" }))).toBe("body");
    expect(analyticsRegion(session({ region: "live" }))).toBe("body");
    expect(analyticsRegion(session({ region: null }))).toBe("body");
  });
});
