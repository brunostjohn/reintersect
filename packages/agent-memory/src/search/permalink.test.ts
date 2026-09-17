import type { MemoryProvenanceLink } from "./permalink";
import { Option } from "effect";
import { describe, expect, it } from "vitest";
import { memorySourceLabel, memorySourceLinkKind, memorySourcePermalink } from "./permalink";

const CONVERSATION_ID = "ltcvsharedactive";
const POST_ID = "luhvy7bjek4hkhsqgbslzfm0";

const link = (overrides: Partial<MemoryProvenanceLink>): MemoryProvenanceLink => ({
  sourceKind: "agentConversation",
  conversation: null,
  post: null,
  reply: null,
  ...overrides,
});

describe("memorySourcePermalink", () => {
  it("links an agent conversation", () => {
    const permalink = memorySourcePermalink(
      link({ conversation: { id: CONVERSATION_ID, title: "Retro prep" } }),
    );

    expect(Option.getOrThrow(permalink).endsWith(`/agents/${CONVERSATION_ID}`)).toBe(true);
  });

  it("links a circle conversation", () => {
    const permalink = memorySourcePermalink(
      link({ sourceKind: "post", post: { id: POST_ID, team: { slug: "all-hands" } } }),
    );

    expect(
      Option.getOrThrow(permalink).endsWith(`/circles/all-hands/conversation/${POST_ID}`),
    ).toBe(true);
  });

  it("links a reply inside its conversation", () => {
    const permalink = memorySourcePermalink(
      link({
        sourceKind: "reply",
        post: { id: POST_ID, team: { slug: "all-hands" } },
        reply: { id: "reply_3", repliesToId: null },
      }),
    );

    expect(Option.getOrThrow(permalink)).toContain(`/circles/all-hands/conversation/${POST_ID}#`);
    expect(Option.getOrThrow(permalink)).toContain("reply_3");
  });

  it("has no link for a source that lives outside the dashboard", () => {
    expect(memorySourcePermalink(link({ sourceKind: "codingCommand" }))).toStrictEqual(
      Option.none(),
    );
  });
});

describe("memorySourceLabel", () => {
  it("names the conversation a fact came from", () => {
    expect(
      memorySourceLabel(link({ conversation: { id: CONVERSATION_ID, title: "Retro prep" } })),
    ).toBe("Retro prep");
  });

  it("falls back to a generic label for an untitled conversation", () => {
    expect(memorySourceLabel(link({ conversation: { id: CONVERSATION_ID, title: null } }))).toBe(
      "Conversation",
    );
  });

  it("labels the other sources", () => {
    expect(memorySourceLabel(link({ sourceKind: "reply" }))).toBe("Reply");
    expect(memorySourceLabel(link({ sourceKind: "decision" }))).toBe("Decision");
    expect(memorySourceLabel(link({ sourceKind: "codingCommand" }))).toBe("Command output");
  });
});

describe("memorySourceLinkKind", () => {
  it("maps every stored source kind onto a surface kind", () => {
    expect(memorySourceLinkKind("agentConversation")).toBe("conversation");
    expect(memorySourceLinkKind("manual")).toBe("conversation");
    expect(memorySourceLinkKind("codingCommand")).toBe("command");
    expect(memorySourceLinkKind("post")).toBe("post");
    expect(memorySourceLinkKind("reply")).toBe("reply");
    expect(memorySourceLinkKind("decision")).toBe("decision");
  });
});
