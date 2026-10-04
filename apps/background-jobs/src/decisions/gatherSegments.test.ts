import type { ProjectedSegment } from "@reintersect/tiptap/isomorphic/projection";
import { describe, expect, it } from "@effect/vitest";
import { getConversationPermalink } from "@reintersect/effect/schema";
import { HashMap, HashSet } from "effect";
import { decisionSegments } from "#decisions/gatherSegments";

const ROADMAP_URL = getConversationPermalink({
  origin: "https://app.reintersect.com",
  postId: "post-roadmap",
  teamSlug: "product",
});

const segments = [
  { type: "text", text: "See " },
  {
    type: "mention",
    attrs: { id: "post-other", itemType: "post", text: "Q3 pricing strategy" },
  },
  { type: "text", text: ", " },
  {
    type: "mention",
    attrs: { id: "chat-1", itemType: "agentConversation", text: "Margin analysis" },
  },
  { type: "text", text: " and " },
  {
    type: "externalReference",
    attrs: {
      provider: "reintersect",
      identifier: "post:post-roadmap",
      url: ROADMAP_URL,
      title: "Private roadmap",
    },
  },
] as unknown as ReadonlyArray<ProjectedSegment>;

const render = (connectedCircle: boolean) =>
  decisionSegments({
    connectedCircle,
    memberIds: HashSet.empty(),
    references: HashMap.empty(),
    resourceRefByUrl: HashMap.empty(),
    segments,
  });

describe("decisionSegments", () => {
  it("names unresolved mentions and Reintersect links by their own titles outside a connection", () => {
    const [segment] = render(false);

    expect(segment).toEqual({
      type: "text",
      text: `See @Q3 pricing strategy, @Margin analysis and Private roadmap (${ROADMAP_URL})`,
    });
  });

  it("shows only what the other side sees in a connected circle", () => {
    const [segment] = render(true);

    expect(segment).toEqual({
      type: "text",
      text: `See a conversation, a chat and Conversation (${ROADMAP_URL})`,
    });
  });
});
