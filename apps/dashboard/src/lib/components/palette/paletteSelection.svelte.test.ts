import type {
  ActionSearchResult,
  AppObjectSearchResult,
  CallSearchResult,
  CallTurnSearchResult,
  DecisionSearchResult,
  DirectMessageSearchResult,
  FileSearchResult,
  ImportedMessageSearchResult,
  LinkSearchResult,
  PostSearchResult,
  ReplySearchResult,
  SearchResult,
  StorySearchResult,
} from "$lib/search/types";
import FileText from "@lucide/svelte/icons/file-text";
import { afterEach, describe, expect, it, vi } from "vitest";
import { providerConnection } from "$lib/components/ui/settings/parts/agents/connect/providerConnection.svelte";
import { askRow } from "$lib/search/state.svelte";
import { resultKey } from "$lib/search/types";
import { destinationOf, selectionRecordOf, useSelectResult } from "./paletteSelection.svelte";

const mocks = vi.hoisted(() => ({
  capture: vi.fn(),
  close: vi.fn(),
  settle: vi.fn(),
  goto: vi.fn(() => Promise.resolve()),
  mutate: vi.fn(() => Promise.resolve()),
  openUrl: vi.fn(),
  start: vi.fn(() => Promise.resolve("started")),
  toastError: vi.fn(),
}));

vi.mock("svelte-sonner", () => ({ toast: { error: mocks.toastError } }));
vi.mock("$lib/analytics", () => ({ analytics: { capture: mocks.capture } }));

vi.mock("$app/navigation", () => ({ goto: mocks.goto }));
vi.mock("$app/paths", () => ({
  resolve: (path: string, params: Readonly<Record<string, string>> = {}) =>
    `/base${Object.entries(params).reduce(
      (route, [name, value]) => route.replace(`[${name}]`, value),
      path.replace(/\/\([^)]+\)/gu, ""),
    )}`,
}));
vi.mock("@reintersect/zero", () => ({ mutators: { searches: { create: "searches.create" } } }));
vi.mock("$lib/components/zero", () => ({
  useZeroMutation: () => ({ mutate: mocks.mutate }),
}));
vi.mock("$lib/components/agents/hooks/useStartAgentConversation.svelte", () => ({
  useStartAgentConversation: () => ({
    enabled: true,
    hasModel: true,
    ready: true,
    start: mocks.start,
  }),
}));
vi.mock(import("$lib/utils"), async (importOriginal) => ({
  ...(await importOriginal()),
  openUrlInNewContext: mocks.openUrl,
}));
vi.mock("./paletteState.svelte", () => ({ paletteState: { close: mocks.close } }));
vi.mock("$lib/components/dialogHandoff.svelte", () => ({
  dialogHandoff: { settle: mocks.settle },
}));

const post: PostSearchResult = {
  key: resultKey("post", "post-1"),
  kind: "post",
  id: "post-1",
  title: "Launch plan",
  context: "Product",
  teamId: "team-1",
  circleSlug: "product",
  circleEmoji: "🌱",
  circleName: "Product",
  author: { kind: "member", name: "Ada Lovelace", avatarUrl: null },
};

const reply: ReplySearchResult = {
  key: resultKey("reply", "reply-1"),
  kind: "reply",
  id: "reply-1",
  title: "Thursday works",
  context: "Product",
  teamId: "team-1",
  postId: "post-1",
  postTitle: "Launch plan",
  chat: false,
  circleSlug: "product",
  circleEmoji: "🌱",
  circleName: "Product",
  author: { kind: "member", name: "Ada Lovelace", avatarUrl: null },
};

const chatMessage: ReplySearchResult = {
  ...reply,
  key: resultKey("reply", "message-1"),
  id: "message-1",
  postId: undefined,
  postTitle: undefined,
  chat: true,
};

const decision: DecisionSearchResult = {
  key: resultKey("decision", "post-2"),
  kind: "decision",
  id: "post-2",
  title: "Ship on Friday",
  context: "Product",
  teamId: "team-1",
  postId: "post-2",
  circleSlug: "product",
  circleName: "Product",
};

const call: CallSearchResult = {
  key: resultKey("call", "call-1"),
  kind: "call",
  id: "call-1",
  title: "Partner sync",
  context: "Design",
  postId: "post-4",
  circleSlug: "design",
  circleName: "Design",
  startedAt: Date.UTC(2026, 2, 17),
  mirrored: false,
};

const callTurn: CallTurnSearchResult = {
  key: resultKey("callTurn", "callturn_call-1_7"),
  kind: "callTurn",
  id: "callturn_call-1_7",
  title: "We ship the checklist on Friday",
  context: "Partner sync",
  callId: "call-1",
  callTitle: "Partner sync",
  postId: "post-4",
  circleSlug: "design",
  circleName: "Design",
  moment: { part: "turn", seq: 7, speaker: "Ada" },
  saidAt: Date.UTC(2026, 2, 17, 10, 4),
};

const file: FileSearchResult = {
  key: resultKey("file", "upload-1"),
  kind: "file",
  id: "upload-1",
  title: "roadmap.png",
  context: "File",
  mimeType: "image/png",
  assetKind: "image",
  caption: null,
};

const link: LinkSearchResult = {
  key: resultKey("link", "resource-1"),
  kind: "link",
  id: "resource-1",
  title: "Introducing runes",
  context: "Svelte",
  url: "https://svelte.dev/blog/runes",
  host: "svelte.dev",
  siteName: "Svelte",
  webPageId: "page-1",
  connectorResourceId: "resource-1",
};

const appObject: AppObjectSearchResult = {
  key: resultKey("appObject", "object-1"),
  kind: "appObject",
  id: "object-1",
  title: "Ticket 42",
  context: "Tracker",
  url: "https://tracker.example.com/tickets/42",
  subtitle: "Billing",
  appId: "app-1",
  appName: "Tracker",
  appIconAssetId: null,
};

const importedMessage: ImportedMessageSearchResult = {
  key: resultKey("importedMessage", "sam_1"),
  kind: "importedMessage",
  id: "sam_1",
  provider: "slack",
  title: "Deploy is stuck",
  context: "Engineering",
  channelName: "eng",
  circleSlug: "engineering",
  circleEmoji: null,
  circleName: "Engineering",
  author: { kind: "imported", name: "Kai", avatarUrl: null },
  createdAt: Date.UTC(2026, 7, 1),
};

const directMessage: DirectMessageSearchResult = {
  key: resultKey("directMessage", "dm-1"),
  kind: "directMessage",
  id: "dm-1",
  title: "Venue sent the contract back",
  context: "Alex Morgan",
  partnerId: "member-alex",
  mine: false,
  createdAt: Date.UTC(2026, 9, 9),
};

const story: StorySearchResult = {
  key: resultKey("story", "story-1"),
  kind: "story",
  id: "story-1",
  title: "Pricing page refresh",
  context: "Waiting",
  emoji: "💸",
  phase: "waiting",
  whereStands: "Waiting on legal to sign off the copy.",
  lockLabel: null,
};

const action = (run: () => void): ActionSearchResult => ({
  key: resultKey("action", "drafts"),
  kind: "action",
  id: "drafts",
  title: "Drafts",
  context: "Page",
  path: ["Drafts"],
  icon: FileText,
  aliases: [],
  run,
});

const mountSelection = () => {
  const created: { selection?: ReturnType<typeof useSelectResult> } = {};
  const dispose = $effect.root(() => {
    created.selection = useSelectResult();
  });

  if (!created.selection) throw new Error("Expected the selection hook to mount");

  return { selection: created.selection, dispose };
};

afterEach(() => {
  vi.clearAllMocks();
});

describe("destinationOf", () => {
  it.each<[string, SearchResult, string | undefined]>([
    ["post", post, "/base/circles/product/conversation/post-1"],
    ["reply", reply, "/base/circles/product/conversation/post-1#reply-reply-1"],
    ["unfiled chat message", chatMessage, "/circles/product#chat-message-1"],
    ["filed chat message", { ...chatMessage, postId: "post-1" }, "/circles/product#chat-message-1"],
    ["decision", decision, "/base/circles/product/conversation/post-2"],
    ["story", story, "/base/stories/story-1"],
    [
      "file on a conversation",
      { ...file, postId: "post-3", circleSlug: "design" },
      "/base/circles/design/conversation/post-3#asset-upload-1",
    ],
    [
      "file matched on a page",
      {
        ...file,
        postId: "post-3",
        circleSlug: "design",
        part: { kind: "page", number: 3, label: "Page 3" },
      },
      "/base/circles/design/conversation/post-3#asset-upload-1-p3",
    ],
    [
      "file matched on a sheet",
      {
        ...file,
        postId: "post-3",
        circleSlug: "design",
        part: { kind: "sheet", number: 2, label: "Budget" },
      },
      "/base/circles/design/conversation/post-3#asset-upload-1",
    ],
    [
      "file on a reply",
      { ...file, postId: "post-3", circleSlug: "design", commentId: "reply-1" },
      "/base/circles/design/conversation/post-3#reply-reply-1-asset-upload-1",
    ],
    [
      "file on an unfiled chat message",
      { ...file, circleSlug: "design", commentId: "message-1" },
      "/circles/design#chat-message-1",
    ],
    [
      "video on an unfiled chat message",
      { ...file, assetKind: "video", circleSlug: "design", commentId: "message-1" },
      "/circles/design#chat-message-1",
    ],
    [
      "file on a sub-reply",
      {
        ...file,
        postId: "post-3",
        circleSlug: "design",
        commentId: "reply-2",
        commentParentId: "reply-1",
        part: { kind: "slide", number: 4, label: "Slide 4" },
      },
      "/base/circles/design/conversation/post-3#reply-reply-1-subreply-reply-2-asset-upload-1-p4",
    ],
    [
      "video on a conversation",
      { ...file, assetKind: "video", postId: "post-3", circleSlug: "design" },
      "/base/circles/design/conversation/post-3?video=upload-1&t=0",
    ],
    [
      "video on a reply",
      {
        ...file,
        assetKind: "video",
        postId: "post-3",
        circleSlug: "design",
        commentId: "reply-1",
      },
      "/base/circles/design/conversation/post-3?video=upload-1&t=0#reply-reply-1",
    ],
    [
      "video in an agent chat",
      { ...file, assetKind: "video", conversationId: "chat-1" },
      "/base/agents/chat-1",
    ],
    [
      "video moment on a conversation",
      {
        ...file,
        assetKind: "video",
        postId: "post-3",
        circleSlug: "design",
        part: { kind: "segment", number: 3, label: "1:30", startMs: 90_400 },
      },
      "/base/circles/design/conversation/post-3?video=upload-1&t=90",
    ],
    [
      "video moment on a sub-reply",
      {
        ...file,
        assetKind: "video",
        postId: "post-3",
        circleSlug: "design",
        commentId: "reply-2",
        commentParentId: "reply-1",
        part: { kind: "segment", number: 1, label: "0:42", startMs: 42_000 },
      },
      "/base/circles/design/conversation/post-3?video=upload-1&t=42#reply-reply-1-subreply-reply-2",
    ],
    [
      "video moment in an agent chat",
      {
        ...file,
        assetKind: "video",
        conversationId: "chat-1",
        part: { kind: "segment", number: 2, label: "2:05", startMs: 125_000 },
      },
      "/base/agents/chat-1?video=upload-1&t=125",
    ],
    [
      "video moment without a start time",
      {
        ...file,
        assetKind: "video",
        conversationId: "chat-1",
        part: { kind: "segment", number: 1, label: "0:00" },
      },
      "/base/agents/chat-1?video=upload-1&t=0",
    ],
    [
      "reply",
      {
        key: resultKey("reply", "reply-1"),
        kind: "reply" as const,
        id: "reply-1",
        chat: false,
        title: "Sounds good",
        context: "Design",
        teamId: "team-1",
        postId: "post-3",
        postTitle: "Roadmap",
        circleSlug: "design",
        circleEmoji: null,
        circleName: "Design",
        author: { kind: "member", name: "Ada", avatarUrl: null },
      },
      "/base/circles/design/conversation/post-3#reply-reply-1",
    ],
    [
      "sub-reply",
      {
        key: resultKey("reply", "reply-2"),
        kind: "reply" as const,
        id: "reply-2",
        chat: false,
        title: "Agreed",
        context: "Design",
        teamId: "team-1",
        postId: "post-3",
        parentReplyId: "reply-1",
        postTitle: "Roadmap",
        circleSlug: "design",
        circleEmoji: null,
        circleName: "Design",
        author: { kind: "member", name: "Ada", avatarUrl: null },
      },
      "/base/circles/design/conversation/post-3#reply-reply-1-subreply-reply-2",
    ],
    [
      "file in an agent chat",
      { ...file, conversationId: "chat-1" },
      "/base/agents/chat-1#asset-upload-1",
    ],
    ["call", call, "/base/circles/design/conversation/post-4/call/call-1/summary?source=search"],
    [
      "call from a connected workspace",
      { ...call, id: "mirror-1", mirrored: true },
      "/base/circles/design/conversation/post-4?call=mirror-1",
    ],
    [
      "call transcript turn",
      callTurn,
      "/base/circles/design/conversation/post-4/call/call-1/summary?source=search&segment=7&pane=transcript",
    ],
    [
      "call chat message",
      {
        ...callTurn,
        id: "callchat_chat-3",
        moment: { part: "chat", messageId: "chat-3", author: "Sam" },
      },
      "/base/circles/design/conversation/post-4/call/call-1/summary?source=search&pane=chat&message=chat-3",
    ],
    [
      "call summary item",
      {
        ...callTurn,
        id: "callsum_call-1_agreement_0",
        moment: { part: "summary", seq: 2, summaryKind: "agreement" },
      },
      "/base/circles/design/conversation/post-4/call/call-1/summary?source=search&segment=2",
    ],
    [
      "call summary item without a cited segment",
      {
        ...callTurn,
        id: "callsum_call-1_overview_0",
        moment: { part: "summary", seq: null, summaryKind: "overview" },
      },
      "/base/circles/design/conversation/post-4/call/call-1/summary?source=search",
    ],
    ["file without a destination", file, undefined],
    ["post without a circle", { ...post, circleSlug: "" }, undefined],
    ["link", link, "https://svelte.dev/blog/runes"],
    ["app object", appObject, "https://tracker.example.com/tickets/42"],
    ["Slack message", importedMessage, "/base/circles/engineering/slack#message-sam_1"],
    [
      "Discord message",
      { ...importedMessage, provider: "discord" },
      "/base/circles/engineering/discord#message-sam_1",
    ],
    [
      "Slack thread opened as a conversation",
      { ...importedMessage, postId: "post-9" },
      "/base/circles/engineering/conversation/post-9",
    ],
    ["direct message", directMessage, "/base/people/member-alex#message-dm-1"],
    [
      "direct message the viewer wrote",
      { ...directMessage, mine: true },
      "/base/people/member-alex#message-dm-1",
    ],
  ])("routes a %s", (_name, result, expected) => {
    expect(destinationOf(result)).toBe(expected);
  });
});

describe("selectionRecordOf", () => {
  it("records a decision with its post so both sources share a frecency key", () => {
    expect(selectionRecordOf({ ...decision, decisionId: "decision-1" })).toEqual({
      type: "decision",
      postId: "post-2",
      decisionId: "decision-1",
    });
    expect(selectionRecordOf(decision)).toEqual({ type: "decision", postId: "post-2" });
  });

  it("records the conversation a file lives in when it is known", () => {
    expect(selectionRecordOf({ ...file, postId: "post-3" })).toEqual({
      type: "file",
      fileUploadId: "upload-1",
      postId: "post-3",
    });
    expect(selectionRecordOf(file)).toEqual({ type: "file", fileUploadId: "upload-1" });
  });

  it("records a call as the conversation it happened in", () => {
    expect(selectionRecordOf(call)).toEqual({ type: "post", postId: "post-4" });
  });

  it("records any call moment as the conversation its call happened in", () => {
    expect(selectionRecordOf(callTurn)).toEqual({ type: "post", postId: "post-4" });
  });

  it("records a link by its type alone", () => {
    expect(selectionRecordOf(link)).toEqual({ type: "link" });
  });

  it("records an app object with its app", () => {
    expect(selectionRecordOf(appObject)).toEqual({ type: "app_object", appId: "app-1" });
  });

  it("records a Slack message only once it opened as a conversation", () => {
    expect(selectionRecordOf(importedMessage)).toBeNull();
    expect(selectionRecordOf({ ...importedMessage, postId: "post-9" })).toEqual({
      type: "post",
      postId: "post-9",
    });
  });

  it("never records a direct message", () => {
    expect(selectionRecordOf(directMessage)).toBeNull();
  });

  it("never records a story", () => {
    expect(selectionRecordOf(story)).toBeNull();
  });

  it("records a chat message only once it is filed into a conversation", () => {
    expect(selectionRecordOf(chatMessage)).toBeNull();
    expect(selectionRecordOf({ ...chatMessage, postId: "post-1" })).toEqual({
      type: "post",
      postId: "post-1",
    });
  });

  it("never records the ask row", () => {
    expect(selectionRecordOf(askRow("why"))).toBeNull();
  });
});

describe("useSelectResult", () => {
  it("records the pick before navigating, then closes", async () => {
    const { selection, dispose } = mountSelection();

    await selection.select(post, { query: " launch ", phase: "keyword" });

    expect(mocks.mutate).toHaveBeenCalledExactlyOnceWith(
      expect.objectContaining({
        type: "post",
        postId: "post-1",
        query: "launch",
        surface: "palette",
      }),
    );
    expect(mocks.goto).toHaveBeenCalledExactlyOnceWith("/base/circles/product/conversation/post-1");
    expect(mocks.mutate.mock.invocationCallOrder[0]).toBeLessThan(
      mocks.close.mock.invocationCallOrder[0] ?? 0,
    );
    expect(mocks.close.mock.invocationCallOrder[0]).toBeLessThan(
      mocks.goto.mock.invocationCallOrder[0] ?? 0,
    );
    expect(mocks.close).toHaveBeenCalledOnce();
    dispose();
  });

  it("opens a link in a new context, closes, then records the pick", async () => {
    const { selection, dispose } = mountSelection();

    await selection.select(link, { query: "runes", phase: "hybrid" });

    expect(mocks.openUrl).toHaveBeenCalledExactlyOnceWith("https://svelte.dev/blog/runes");
    expect(mocks.goto).not.toHaveBeenCalled();
    expect(mocks.close).toHaveBeenCalledOnce();
    expect(mocks.mutate).toHaveBeenCalledExactlyOnceWith(
      expect.objectContaining({ type: "link", query: "runes", surface: "palette" }),
    );
    expect(mocks.openUrl.mock.invocationCallOrder[0]).toBeLessThan(
      mocks.mutate.mock.invocationCallOrder[0] ?? 0,
    );
    dispose();
  });

  it("opens an app object in a new context instead of navigating", async () => {
    const { selection, dispose } = mountSelection();

    await selection.select(appObject, { query: "ticket", phase: "keyword" });

    expect(mocks.openUrl).toHaveBeenCalledExactlyOnceWith("https://tracker.example.com/tickets/42");
    expect(mocks.goto).not.toHaveBeenCalled();
    expect(mocks.close).toHaveBeenCalledOnce();
    expect(mocks.mutate).toHaveBeenCalledExactlyOnceWith(
      expect.objectContaining({ type: "app_object", appId: "app-1", query: "ticket" }),
    );
    dispose();
  });

  it("opens a Slack message in its circle archive and tracks the archive open", async () => {
    const { selection, dispose } = mountSelection();

    await selection.select(importedMessage, { query: "deploy", phase: "hybrid" });

    expect(mocks.capture).toHaveBeenCalledExactlyOnceWith("import_archive_opened", {
      provider: "slack",
      source: "search",
    });
    expect(mocks.mutate).not.toHaveBeenCalled();
    expect(mocks.goto).toHaveBeenCalledExactlyOnceWith(
      "/base/circles/engineering/slack#message-sam_1",
    );
    dispose();
  });

  it("opens a Discord message in its circle's Discord archive with the provider", async () => {
    const { selection, dispose } = mountSelection();

    await selection.select(
      { ...importedMessage, provider: "discord" },
      { query: "deploy", phase: "hybrid" },
    );

    expect(mocks.capture).toHaveBeenCalledExactlyOnceWith("import_archive_opened", {
      provider: "discord",
      source: "search",
    });
    expect(mocks.goto).toHaveBeenCalledExactlyOnceWith(
      "/base/circles/engineering/discord#message-sam_1",
    );
    dispose();
  });

  it("opens a direct message at that message without recording the search", async () => {
    const { selection, dispose } = mountSelection();

    await selection.select(directMessage, { query: "contract", phase: "keyword" });

    expect(mocks.mutate).not.toHaveBeenCalled();
    expect(mocks.capture).not.toHaveBeenCalled();
    expect(mocks.close).toHaveBeenCalledOnce();
    expect(mocks.goto).toHaveBeenCalledExactlyOnceWith("/base/people/member-alex#message-dm-1");
    dispose();
  });

  it("opens a story at its page and tracks the open from search", async () => {
    const { selection, dispose } = mountSelection();

    await selection.select(story, { query: "pricing", phase: "hybrid" });

    expect(mocks.capture).toHaveBeenCalledExactlyOnceWith("story_opened", {
      story_id: "story-1",
      from: "search",
    });
    expect(mocks.mutate).not.toHaveBeenCalled();
    expect(mocks.close).toHaveBeenCalledOnce();
    expect(mocks.goto).toHaveBeenCalledExactlyOnceWith("/base/stories/story-1");
    dispose();
  });

  it("opens a promoted Slack thread as its conversation without an archive event", async () => {
    const { selection, dispose } = mountSelection();

    await selection.select(
      { ...importedMessage, postId: "post-9" },
      { query: "deploy", phase: "hybrid" },
    );

    expect(mocks.capture).not.toHaveBeenCalled();
    expect(mocks.mutate).toHaveBeenCalledExactlyOnceWith(
      expect.objectContaining({ type: "post", postId: "post-9" }),
    );
    expect(mocks.goto).toHaveBeenCalledExactlyOnceWith(
      "/base/circles/engineering/conversation/post-9",
    );
    dispose();
  });

  it("ignores a second pick while the first is still in flight", async () => {
    const { selection, dispose } = mountSelection();

    const first = selection.select(post, { query: "launch", phase: "keyword" });
    const second = selection.select(post, { query: "launch", phase: "keyword" });

    await Promise.all([first, second]);

    expect(mocks.mutate).toHaveBeenCalledOnce();
    expect(mocks.goto).toHaveBeenCalledOnce();

    await selection.select(askRow("why?"), { query: "why?", phase: "hybrid" });
    await Promise.all([
      selection.select(askRow("why?"), { query: "why?", phase: "hybrid" }),
      selection.select(askRow("why?"), { query: "why?", phase: "hybrid" }),
    ]);

    expect(mocks.start).toHaveBeenCalledTimes(2);
    dispose();
  });

  it("closes before starting the agent and reports a failed start", async () => {
    mocks.start.mockImplementationOnce(() => {
      expect(mocks.close).toHaveBeenCalledOnce();

      return Promise.resolve("failed");
    });
    const { selection, dispose } = mountSelection();

    await selection.select(askRow("why?"), { query: "why?", phase: "hybrid" });

    expect(mocks.toastError).toHaveBeenCalledOnce();
    expect(mocks.goto).not.toHaveBeenCalled();
    dispose();
  });

  it("closes the palette before running an action", async () => {
    const run = vi.fn(() => {
      expect(mocks.close).toHaveBeenCalledOnce();
    });
    const { selection, dispose } = mountSelection();

    await selection.select(action(run), { query: "dra", phase: "instant" });

    expect(run).toHaveBeenCalledOnce();
    expect(mocks.goto).not.toHaveBeenCalled();
    expect(mocks.mutate).toHaveBeenCalledWith(
      expect.objectContaining({ type: "action", actionId: "drafts" }),
    );
    dispose();
  });

  it("hands the question to the agent with the settled search mode", async () => {
    const { selection, dispose } = mountSelection();

    await selection.select(askRow("why did we pick zero?"), {
      query: "why did we pick zero?",
      phase: "hybrid",
    });

    expect(mocks.start).toHaveBeenCalledExactlyOnceWith("why did we pick zero?", "hybrid");
    expect(mocks.mutate).not.toHaveBeenCalled();
    expect(mocks.close).toHaveBeenCalledOnce();
    dispose();
  });

  it("sends a model-less ask to the agent settings", async () => {
    mocks.start.mockResolvedValueOnce("no_model");
    const { selection, dispose } = mountSelection();

    await selection.select(askRow("hi"), { query: "hi", phase: "idle" });

    expect(mocks.start).toHaveBeenCalledWith("hi", "instant");
    expect(mocks.goto).toHaveBeenCalledExactlyOnceWith("/base/agents?prompt=hi");
    expect(providerConnection.open).toBe(true);
    dispose();
  });

  it("opens a new agent chat when the query is empty", async () => {
    const { selection, dispose } = mountSelection();

    await selection.select(askRow(""), { query: "", phase: "idle" });

    expect(mocks.start).not.toHaveBeenCalled();
    expect(mocks.goto).toHaveBeenCalledExactlyOnceWith("/base/agents");
    dispose();
  });
});
