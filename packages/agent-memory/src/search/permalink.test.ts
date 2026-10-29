import type { MemoryProvenanceLink } from "./permalink";
import { Option } from "effect";
import { describe, expect, it } from "vitest";
import {
  memorySourceLabel,
  memorySourceLinkKind,
  memorySourcePermalink,
  storyPassagePermalink,
} from "./permalink";

const CONVERSATION_ID = "ltcvsharedactive";
const POST_ID = "luhvy7bjek4hkhsqgbslzfm0";
const CALL_ID = "call_3f9";

const CALL = {
  id: CALL_ID,
  title: null,
  post: { id: POST_ID, aiGeneratedTitle: "Launch checklist", team: { slug: "all-hands" } },
} as const;

const link = (overrides: Partial<MemoryProvenanceLink>): MemoryProvenanceLink => ({
  sourceKind: "agentConversation",
  codingSession: null,
  conversation: null,
  post: null,
  reply: null,
  call: null,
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

  it("links an unfiled chat message to its place in the circle's chat", () => {
    const permalink = memorySourcePermalink(
      link({
        sourceKind: "reply",
        reply: { id: "chat_7", repliesToId: null, team: { slug: "all-hands" } },
      }),
    );

    expect(Option.getOrThrow(permalink)).toMatch(/\/circles\/all-hands#chat-chat_7$/);
  });

  it("links a call citation to the recap at the cited segment", () => {
    const permalink = new URL(
      Option.getOrThrow(
        memorySourcePermalink(link({ sourceKind: "call", call: CALL, callSegmentSeq: 14 })),
      ),
    );

    expect(permalink.pathname).toBe(
      `/circles/all-hands/conversation/${POST_ID}/call/${CALL_ID}/summary`,
    );
    expect(permalink.searchParams.get("source")).toBe("citation");
    expect(permalink.searchParams.get("segment")).toBe("14");
  });

  it("links a call without a cited segment to the recap summary", () => {
    const permalink = new URL(
      Option.getOrThrow(
        memorySourcePermalink(link({ sourceKind: "call", call: CALL, callSegmentSeq: null })),
      ),
    );

    expect(permalink.searchParams.get("source")).toBe("citation");
    expect(permalink.searchParams.has("segment")).toBe(false);
  });

  it("links a document to the reply that carries it", () => {
    const permalink = memorySourcePermalink(
      link({
        sourceKind: "fileUpload",
        post: { id: POST_ID, team: { slug: "all-hands" } },
        reply: { id: "reply_3", repliesToId: null },
      }),
    );

    expect(Option.getOrThrow(permalink)).toContain(`/circles/all-hands/conversation/${POST_ID}#`);
    expect(Option.getOrThrow(permalink)).toContain("reply_3");
  });

  it("links a document to the agent conversation that carries it", () => {
    const permalink = memorySourcePermalink(
      link({ sourceKind: "fileUpload", conversation: { id: CONVERSATION_ID, title: null } }),
    );

    expect(Option.getOrThrow(permalink).endsWith(`/agents/${CONVERSATION_ID}`)).toBe(true);
  });

  it("links a connector source straight to the tool", () => {
    const permalink = memorySourcePermalink(
      link({
        sourceKind: "connector",
        externalRef: "github:pr:reintersect/reintersect#12",
        externalUrl: "https://github.com/reintersect/reintersect/pull/12",
      }),
    );

    expect(Option.getOrThrow(permalink)).toBe("https://github.com/reintersect/reintersect/pull/12");
  });

  it("has no link for a source that lives outside the dashboard", () => {
    expect(memorySourcePermalink(link({ sourceKind: "codingCommand" }))).toStrictEqual(
      Option.none(),
    );
    expect(memorySourcePermalink(link({ sourceKind: "codingSession" }))).toStrictEqual(
      Option.none(),
    );
  });
});

describe("memorySourcePermalink of a connector record", () => {
  it("prefers the url of a synchronized record over the recorded one", () => {
    const permalink = memorySourcePermalink(
      link({
        sourceKind: "connector",
        externalRef: "github:pr:reintersect/reintersect#12",
        externalUrl: "https://github.com/reintersect/reintersect/pull/12/files",
        connectorResource: {
          state: "merged",
          syncedAt: new Date("2026-09-21T12:00:00.000Z"),
          title: "Cap the memory window",
          url: "https://github.com/reintersect/reintersect/pull/12",
        },
      }),
    );

    expect(Option.getOrThrow(permalink)).toBe("https://github.com/reintersect/reintersect/pull/12");
  });

  it("falls back to the recorded url while the record has never been read", () => {
    const permalink = memorySourcePermalink(
      link({
        sourceKind: "connector",
        externalRef: "github:pr:reintersect/reintersect#12",
        externalUrl: "https://github.com/reintersect/reintersect/pull/12/files",
        connectorResource: {
          state: null,
          syncedAt: null,
          title: "Pull request reintersect/reintersect#12",
          url: "https://github.com/reintersect/reintersect/pull/12",
        },
      }),
    );

    expect(Option.getOrThrow(permalink)).toBe(
      "https://github.com/reintersect/reintersect/pull/12/files",
    );
  });
});

describe("app sources", () => {
  const appLink = link({
    sourceKind: "app",
    externalUrl: "https://tracker.example.com/tickets/42",
    externalTitle: "Ticket 42",
    appInstall: { app: { name: "Tracker" } },
  });

  it("links the page the app named", () => {
    expect(Option.getOrThrow(memorySourcePermalink(appLink))).toBe(
      "https://tracker.example.com/tickets/42",
    );
    expect(Option.isNone(memorySourcePermalink(link({ sourceKind: "app" })))).toBe(true);
  });

  it("keeps app sources apart from connectors so recall can fence their text", () => {
    expect(memorySourceLinkKind("app")).toBe("app");
    expect(memorySourceLinkKind("connector")).toBe("connector");
  });

  it("names the source and the app it came through", () => {
    expect(memorySourceLabel(appLink)).toBe("Ticket 42 via Tracker");
    expect(
      memorySourceLabel(link({ sourceKind: "app", appInstall: { app: { name: "Tracker" } } })),
    ).toBe("Remembered via Tracker");
    expect(memorySourceLabel(link({ sourceKind: "app", appInstall: null }))).toBe(
      "Remembered via an app",
    );
  });
});

describe("story edit sources", () => {
  const STORY = { id: "story_2", emoji: "🚀", title: "Launch" };
  const passage = storyPassagePermalink({ storyId: STORY.id, blockId: "b1" });

  it("builds a story link with the corrected passage as its anchor", () => {
    expect(passage.endsWith("/stories/story_2#block-b1")).toBe(true);
    expect(
      storyPassagePermalink({ storyId: STORY.id, blockId: null }).endsWith("/stories/story_2"),
    ).toBe(true);
  });

  it("links the passage the person corrected", () => {
    expect(
      Option.getOrThrow(
        memorySourcePermalink(
          link({ sourceKind: "storyEdit", story: STORY, externalUrl: passage }),
        ),
      ),
    ).toBe(passage);
  });

  it("falls back to the story when the passage is unknown", () => {
    expect(
      Option.getOrThrow(memorySourcePermalink(link({ sourceKind: "storyEdit", story: STORY }))),
    ).toBe(storyPassagePermalink({ storyId: STORY.id, blockId: null }));
  });

  it("links nothing once the story is gone", () => {
    expect(
      Option.isNone(
        memorySourcePermalink(link({ sourceKind: "storyEdit", story: null, externalUrl: passage })),
      ),
    ).toBe(true);
  });

  it("keeps story sources apart from conversations", () => {
    expect(memorySourceLinkKind("storyEdit")).toBe("story");
  });

  it("names the story the correction was made in", () => {
    expect(memorySourceLabel(link({ sourceKind: "storyEdit", story: STORY }))).toBe(
      "Story · 🚀 Launch",
    );
    expect(
      memorySourceLabel(
        link({ sourceKind: "storyEdit", story: { id: STORY.id, emoji: null, title: "  " } }),
      ),
    ).toBe("Story · Untitled story");
    expect(memorySourceLabel(link({ sourceKind: "storyEdit", story: null }))).toBe("Story");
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
    expect(memorySourceLabel(link({ sourceKind: "call" }))).toBe("Call");
    expect(memorySourceLabel(link({ sourceKind: "codingCommand" }))).toBe("Command output");
    expect(memorySourceLabel(link({ sourceKind: "fileUpload" }))).toBe("Document");
  });

  it("names a call by its title, then its conversation, with the cited moment", () => {
    expect(
      memorySourceLabel(
        link({
          sourceKind: "call",
          call: { ...CALL, title: "Weekly sync" },
          callSegmentStartMs: 83_400,
        }),
      ),
    ).toBe("Call · Weekly sync · 1:23");
    expect(
      memorySourceLabel(link({ sourceKind: "call", call: CALL, callSegmentStartMs: null })),
    ).toBe("Call · Launch checklist");
    expect(
      memorySourceLabel(
        link({
          sourceKind: "call",
          call: { ...CALL, post: { ...CALL.post, aiGeneratedTitle: null } },
          callSegmentStartMs: 3_725_000,
        }),
      ),
    ).toBe("Call · Conversation · 1:02:05");
  });

  it("names the host and the repository of a coding session", () => {
    expect(
      memorySourceLabel(
        link({
          sourceKind: "codingSession",
          codingSession: { host: "claudeCode", repositoryFullName: "reintersect/reintersect" },
        }),
      ),
    ).toBe("Claude Code session in reintersect/reintersect");
    expect(
      memorySourceLabel(
        link({
          sourceKind: "codingSession",
          codingSession: { host: "codex", repositoryFullName: null },
        }),
      ),
    ).toBe("Codex session");
  });

  it("names the pull request, the issue or the meeting a connector fact came from", () => {
    expect(
      memorySourceLabel(
        link({ sourceKind: "connector", externalRef: "github:pr:reintersect/reintersect#12" }),
      ),
    ).toBe("Pull request reintersect/reintersect#12");
    expect(
      memorySourceLabel(link({ sourceKind: "connector", externalRef: "linear:issue:ABC-123" })),
    ).toBe("Linear issue ABC-123");
    expect(
      memorySourceLabel(
        link({ sourceKind: "connector", externalRef: "granola:meeting:note_1:2026-09-17" }),
      ),
    ).toBe("Meeting on 2026-09-17");
    expect(
      memorySourceLabel(link({ sourceKind: "connector", externalRef: "granola:note:note_1" })),
    ).toBe("Meeting notes");
    expect(memorySourceLabel(link({ sourceKind: "connector" }))).toBe("Connector");
  });

  it("reads the title and the state of a synchronized connector record", () => {
    expect(
      memorySourceLabel(
        link({
          sourceKind: "connector",
          externalRef: "github:pr:reintersect/reintersect#12",
          connectorResource: {
            state: "merged",
            syncedAt: new Date("2026-09-21T12:00:00.000Z"),
            title: "Cap the memory window",
            url: "https://github.com/reintersect/reintersect/pull/12",
          },
        }),
      ),
    ).toBe("Cap the memory window (merged)");
  });

  it("keeps the reference while a connector record has never been read", () => {
    expect(
      memorySourceLabel(
        link({
          sourceKind: "connector",
          externalRef: "linear:issue:ABC-123",
          connectorResource: {
            state: "Todo",
            syncedAt: null,
            title: "A placeholder title no reader should see",
            url: "https://linear.app/reintersect/issue/ABC-123",
          },
        }),
      ),
    ).toBe("Linear issue ABC-123");
  });
});
