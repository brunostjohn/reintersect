import type { Hit } from "meilisearch";
import type { CirclesById } from "./hitAdapters";
import { describe, expect, it } from "vitest";
import { hitsToResults } from "./hitAdapters";
import { STORY_HIGHLIGHT_POST_TAG, STORY_HIGHLIGHT_PRE_TAG } from "./storiesHits";

const circle = {
  id: "circle-1",
  name: "Launch",
  slug: "launch",
  emoji: "🚀",
  description: "Shipping things",
  orgId: "org-1",
};

const author = { id: "member-1", name: "Ada Lovelace", avatar: "https://avatar/ada.png" };

const postHit: Hit = {
  id: "post-1",
  titleWithoutMarkdown: "Launch plan",
  betterTitle: "Better launch plan",
  contentWithoutMarkdown: "We ship the launch on Friday",
  decisionTitle: "Ship on Friday",
  author,
  circle,
  _matchesPosition: { contentWithoutMarkdown: [{ start: 12, length: 6 }] },
  _federation: { indexUid: "posts", queriesPosition: 0, weightedRankingScore: 0.8 },
  _rankingScore: 0.4,
};

const decisionHit: Hit = {
  id: "decision-1",
  postId: "post-1",
  title: "Ship on Friday",
  summary: "Agreed to ship on Friday",
  context: "Release timing",
  circle,
  _matchesPosition: { summary: [{ start: 10, length: 4 }] },
  _rankingScore: 0.7,
};

const assetHit: Hit = {
  id: "asset-1",
  kind: "image",
  fileName: "launch.png",
  mimeType: "image/png",
  caption: "",
  source: "agent_conversation",
  conversationId: "conversation-1",
  _matchesPosition: { fileName: [{ start: 0, length: 6 }] },
  _rankingScore: 0.5,
};

const agentConversationHit: Hit = {
  id: "conversation-1",
  title: "Launch rollout plan",
  summary: "We agreed to launch behind the flag first",
  agentKind: "reintersect",
  purpose: "chat",
  messageCount: 4,
  ownerMemberId: "member-1",
  updatedAt: 1_700_000_000,
  _matchesPosition: { summary: [{ start: 13, length: 6 }] },
  _rankingScore: 0.62,
};

const linkHit: Hit = {
  id: "link_abc",
  connectorResourceId: "resource-1",
  webPageId: "page-1",
  url: "https://svelte.dev/blog/runes",
  host: "svelte.dev",
  title: "Introducing runes",
  siteName: "Svelte",
  description: "Rethinking rethinking reactivity",
  excerpt: "Runes are symbols that influence the compiler.",
  thumbnailUrl: "https://api.example.com/link/thumb/page-1/token",
  _matchesPosition: { description: [{ start: 11, length: 10 }] },
  _rankingScore: 0.55,
};

const adapt = (hit: Hit, indexUid: string, circles?: CirclesById) =>
  hitsToResults({
    hits: [
      {
        ...hit,
        _federation: {
          indexUid,
          queriesPosition: 0,
          weightedRankingScore: hit._federation?.weightedRankingScore ?? hit._rankingScore ?? 0,
        },
      },
    ],
    circles,
  })[0] ?? null;

describe("hitsToResults per index", () => {
  it("adapts a hydrated post with a snippet and the weighted score", () => {
    expect(adapt(postHit, "posts")).toEqual({
      key: "post:post-1",
      kind: "post",
      id: "post-1",
      title: "Launch plan",
      context: "Launch",
      teamId: "circle-1",
      circleSlug: "launch",
      circleEmoji: "🚀",
      circleName: "Launch",
      author: { kind: "member", name: "Ada Lovelace", avatarUrl: "https://avatar/ada.png" },
      derived: false,
      decidedAt: undefined,
      meiliScore: 0.8,
      snippet: [
        { text: "We ship the ", highlighted: false },
        { text: "launch", highlighted: true },
        { text: " on Friday", highlighted: false },
      ],
    });
  });

  it("carries an app author's name and avatar url from a post hit", () => {
    const { author: _, ...appPostHit } = postHit;

    expect(
      adapt(
        {
          ...appPostHit,
          authorKind: "app",
          authorName: " Deploy bot ",
          authorAvatarUrl: "https://cdn.example.com/deploy.png",
        },
        "posts",
      ),
    ).toMatchObject({
      author: { kind: "app", name: "Deploy bot", avatarUrl: "https://cdn.example.com/deploy.png" },
    });
    expect(
      adapt({ ...appPostHit, authorKind: "app", authorName: "Alerts" }, "posts"),
    ).toMatchObject({ author: { kind: "app", name: "Alerts", avatarUrl: null } });
  });

  it("carries an external author's workspace name from a post hit", () => {
    const { author: _, ...externalPostHit } = postHit;

    expect(
      adapt(
        {
          ...externalPostHit,
          authorKind: "external",
          authorName: "Aaron Boodman",
          authorAvatarUrl: "https://avatars.slack-edge.com/aaron.png",
          authorWorkspaceName: " Rocicorp ",
        },
        "posts",
      ),
    ).toMatchObject({
      author: {
        kind: "external",
        name: "Aaron Boodman",
        avatarUrl: "https://avatars.slack-edge.com/aaron.png",
        workspaceName: "Rocicorp",
        peerKind: null,
      },
    });
  });

  it("reads a post hit without an author kind as a member", () => {
    const { author: _, ...namedPostHit } = postHit;

    expect(adapt({ ...namedPostHit, authorName: "Ada" }, "posts")).toMatchObject({
      author: { kind: "member", name: "Ada", avatarUrl: null },
    });
    expect(adapt(namedPostHit, "posts")).toMatchObject({ author: null });
  });

  it("titles a conversation derived from chat by its machine title and drops the byline", () => {
    const { author: _, ...derivedPostHit } = postHit;

    expect(
      adapt(
        {
          ...derivedPostHit,
          titleWithoutMarkdown: "",
          betterTitle: "Weekly planning call moved to Tuesday at 10am",
          authorKind: "agent",
          authorName: "Reintersect",
        },
        "posts",
      ),
    ).toMatchObject({
      title: "Weekly planning call moved to Tuesday at 10am",
      author: null,
      derived: true,
      circleName: "Launch",
    });
  });

  it("falls back to the untitled label when a post hit has neither title", () => {
    expect(
      adapt({ ...postHit, titleWithoutMarkdown: "  ", betterTitle: "" }, "posts"),
    ).toMatchObject({ title: "Untitled conversation" });
  });

  it("drops a post without hydrated relations", () => {
    expect(adapt({ ...postHit, author: "member-1", circle: "circle-1" }, "posts")).toBeNull();
  });

  it("adapts a decision keyed by its post", () => {
    expect(adapt(decisionHit, "decisions")).toEqual({
      key: "decision:post-1",
      kind: "decision",
      id: "post-1",
      title: "Ship on Friday",
      context: "Launch",
      teamId: "circle-1",
      postId: "post-1",
      decisionId: "decision-1",
      circleSlug: "launch",
      circleName: "Launch",
      meiliScore: 0.7,
      snippet: [
        { text: "Agreed to ", highlighted: false },
        { text: "ship", highlighted: true },
        { text: " on Friday", highlighted: false },
      ],
    });
  });

  it("drops a decision without a hydrated circle", () => {
    expect(adapt({ ...decisionHit, circle: "circle-1" }, "decisions")).toBeNull();
  });

  it("adapts a member", () => {
    expect(adapt({ ...author, subtitle: "Engineer", _rankingScore: 0.9 }, "members")).toEqual({
      key: "member:member-1",
      kind: "member",
      id: "member-1",
      title: "Ada Lovelace",
      context: "Engineer",
      subtitle: "Engineer",
      meiliScore: 0.9,
      snippet: undefined,
    });
  });

  it("adapts a circle", () => {
    expect(adapt({ ...circle, _rankingScore: 0.3 }, "circles")).toEqual({
      key: "circle:circle-1",
      kind: "circle",
      id: "circle-1",
      title: "Launch",
      context: "Shipping things",
      slug: "launch",
      emoji: "🚀",
      meiliScore: 0.3,
      snippet: undefined,
    });
  });

  it("adapts an agent chat asset with an empty caption", () => {
    expect(adapt(assetHit, "assets")).toEqual({
      key: "file:asset-1",
      kind: "file",
      id: "asset-1",
      title: "launch.png",
      context: "Agent chat",
      mimeType: "image/png",
      assetKind: "image",
      caption: null,
      postId: undefined,
      commentId: undefined,
      commentParentId: undefined,
      conversationId: "conversation-1",
      circleSlug: undefined,
      circleName: undefined,
      thumbnailUrl: undefined,
      durationMs: undefined,
      meiliScore: 0.5,
      snippet: undefined,
    });
  });

  it("decodes a document asset kind", () => {
    const documentHit: Hit = {
      ...assetHit,
      id: "asset-2",
      kind: "document",
      fileName: "brief.docx",
      mimeType: "application/vnd.openxmlformats-officedocument.wordprocessingml.document",
    };

    expect(adapt(documentHit, "assets")).toMatchObject({
      key: "file:asset-2",
      title: "brief.docx",
      assetKind: "document",
    });
  });

  it("adapts a link keyed by its connector resource", () => {
    expect(adapt(linkHit, "links")).toEqual({
      key: "link:resource-1",
      kind: "link",
      id: "resource-1",
      title: "Introducing runes",
      context: "Svelte",
      url: "https://svelte.dev/blog/runes",
      host: "svelte.dev",
      siteName: "Svelte",
      excerpt: "Rethinking rethinking reactivity",
      webPageId: "page-1",
      connectorResourceId: "resource-1",
      thumbnailUrl: "https://api.example.com/link/thumb/page-1/token",
      meiliScore: 0.55,
      snippet: [
        { text: "Rethinking ", highlighted: false },
        { text: "rethinking", highlighted: true },
        { text: " reactivity", highlighted: false },
      ],
    });
  });

  it("snippets a link from its cropped excerpt when only the excerpt matched", () => {
    const result = adapt(
      {
        ...linkHit,
        description: "",
        siteName: "",
        thumbnailUrl: undefined,
        _matchesPosition: { excerpt: [{ start: 22, length: 9 }] },
        _formatted: { excerpt: "…influence the compiler." },
      },
      "links",
    );

    expect(result).toMatchObject({
      context: "svelte.dev",
      siteName: "svelte.dev",
      excerpt: "Runes are symbols that influence the compiler.",
      thumbnailUrl: undefined,
      snippet: [{ text: "…influence the compiler.", highlighted: false }],
    });
  });

  it("drops a link hit missing its connector resource", () => {
    expect(adapt({ ...linkHit, connectorResourceId: undefined }, "links")).toBeNull();
  });

  it("adapts an agent conversation with a summary snippet and a millisecond timestamp", () => {
    expect(adapt(agentConversationHit, "agentConversations")).toEqual({
      key: "agentConversation:conversation-1",
      kind: "agentConversation",
      id: "conversation-1",
      title: "Launch rollout plan",
      context: "Agent chat",
      lastMessageAt: 1_700_000_000_000,
      meiliScore: 0.62,
      snippet: [
        { text: "We agreed to ", highlighted: false },
        { text: "launch", highlighted: true },
        { text: " behind the flag first", highlighted: false },
      ],
    });
  });

  it("falls back to the untitled chat label and a null timestamp", () => {
    expect(
      adapt(
        { ...agentConversationHit, title: "", summary: undefined, updatedAt: undefined },
        "agentConversations",
      ),
    ).toMatchObject({ title: "Untitled chat", lastMessageAt: null, snippet: undefined });
  });

  it("adapts a reply into a row that opens the conversation at the reply", () => {
    const commentHit: Hit = {
      id: "reply-1",
      postId: "post-1",
      contentWithoutMarkdown: "We should ship the palette behind the flag first.",
      author: { id: "member-2", name: "Grace Hopper" },
      circle: { id: "circle-1", name: "Launch", slug: "launch", emoji: "🚀" },
      post: { id: "post-1", titleWithoutMarkdown: "Launch plan" },
      _matchesPosition: { contentWithoutMarkdown: [{ start: 15, length: 7 }] },
      _rankingScore: 0.7,
    };

    expect(adapt(commentHit, "comments")).toMatchObject({
      key: "reply:reply-1",
      kind: "reply",
      id: "reply-1",
      title: "We should ship the palette behind the flag first.",
      postId: "post-1",
      postTitle: "Launch plan",
      teamId: "circle-1",
      circleSlug: "launch",
      circleEmoji: "🚀",
      author: { kind: "member", name: "Grace Hopper", avatarUrl: null },
      meiliScore: 0.7,
    });
    expect(adapt({ ...commentHit, parentId: "reply-0" }, "comments")).toMatchObject({
      parentReplyId: "reply-0",
    });

    const { author: _, ...appReplyHit } = commentHit;

    expect(
      adapt(
        {
          ...appReplyHit,
          authorKind: "app",
          authorName: "Deploy bot",
          authorAvatarUrl: "https://cdn.example.com/deploy.png",
        },
        "comments",
      ),
    ).toMatchObject({
      kind: "reply",
      author: { kind: "app", name: "Deploy bot", avatarUrl: "https://cdn.example.com/deploy.png" },
    });
  });

  it("names a reply's conversation by its machine title when nobody wrote one", () => {
    const filedHit: Hit = {
      id: "reply-3",
      postId: "post-derived",
      contentWithoutMarkdown: "Tuesday at 10 works for me.",
      author: { id: "member-2", name: "Grace Hopper" },
      circle: { id: "circle-1", name: "Launch", slug: "launch", emoji: "🚀" },
      post: {
        id: "post-derived",
        titleWithoutMarkdown: "",
        betterTitle: "Weekly planning call moved to Tuesday at 10am",
      },
      _rankingScore: 0.7,
    };

    expect(adapt(filedHit, "comments")).toMatchObject({
      postTitle: "Weekly planning call moved to Tuesday at 10am",
      author: { kind: "member", name: "Grace Hopper", avatarUrl: null },
    });
    expect(
      adapt({ ...filedHit, post: { id: "post-derived", titleWithoutMarkdown: "" } }, "comments"),
    ).toMatchObject({ postTitle: "Untitled conversation" });
  });

  it("adapts an agent reply exactly as the worker indexes it, with no avatar", () => {
    const agentReplyHit: Hit = {
      id: "reply-agent",
      postId: "post-1",
      contentWithoutMarkdown: "The deploy gate moved to Thursday.",
      authorKind: "agent",
      authorName: "Reintersect",
      circle: { id: "circle-1", name: "Launch", slug: "launch", emoji: "🚀" },
      post: { id: "post-1", titleWithoutMarkdown: "Launch plan" },
      _rankingScore: 0.6,
    };

    expect(adapt(agentReplyHit, "comments")).toMatchObject({
      kind: "reply",
      id: "reply-agent",
      author: { kind: "agent", name: "Reintersect", avatarUrl: null },
    });
    expect(
      adapt({ ...agentReplyHit, authorAvatarUrl: "https://cdn.example.com/stray.png" }, "comments"),
    ).toMatchObject({ author: { kind: "agent", name: "Reintersect", avatarUrl: null } });
  });

  it("still drops a reply whose author kind is unknown", () => {
    expect(
      adapt(
        {
          id: "reply-bot",
          postId: "post-1",
          contentWithoutMarkdown: "Beep.",
          authorKind: "bot",
          authorName: "Bot",
          circle: { id: "circle-1", name: "Launch", slug: "launch", emoji: "🚀" },
          post: { id: "post-1", titleWithoutMarkdown: "Launch plan" },
        },
        "comments",
      ),
    ).toBeNull();
  });

  it("adapts chat messages, filed or not, into rows that open in the chat", () => {
    const chatHit: Hit = {
      id: "message-1",
      postId: null,
      kind: "chat",
      streamKey: "01JCHAT",
      smallTalk: false,
      contentWithoutMarkdown: "Can we ship the palette on Thursday?",
      author: { id: "member-2", name: "Grace Hopper" },
      circle: { id: "circle-1", name: "Launch", slug: "launch", emoji: "🚀" },
      _rankingScore: 0.5,
    };

    expect(adapt(chatHit, "comments")).toMatchObject({
      kind: "reply",
      id: "message-1",
      chat: true,
      postId: undefined,
      postTitle: undefined,
      circleSlug: "launch",
    });
    expect(
      adapt(
        {
          ...chatHit,
          postId: "post-1",
          post: { id: "post-1", titleWithoutMarkdown: "Launch plan" },
        },
        "comments",
      ),
    ).toMatchObject({ chat: true, postId: "post-1", postTitle: "Launch plan" });
  });

  it("treats a comment indexed without a conversation or kind as a chat message", () => {
    const untypedHit: Hit = {
      id: "message-2",
      contentWithoutMarkdown: "Small talk stays searchable.",
      author: { id: "member-2", name: "Grace Hopper" },
      circle: { id: "circle-1", name: "Launch", slug: "launch", emoji: "🚀" },
    };

    expect(adapt(untypedHit, "comments")).toMatchObject({ chat: true, postId: undefined });
  });

  it("keeps a filed reply in its conversation and drops one whose conversation is gone", () => {
    const replyHit: Hit = {
      id: "reply-2",
      postId: "post-1",
      kind: "reply",
      contentWithoutMarkdown: "We should ship the palette behind the flag first.",
      author: { id: "member-2", name: "Grace Hopper" },
      circle: { id: "circle-1", name: "Launch", slug: "launch", emoji: "🚀" },
      post: { id: "post-1", titleWithoutMarkdown: "Launch plan" },
    };
    const { post: _, ...orphaned } = replyHit;

    expect(adapt(replyHit, "comments")).toMatchObject({ chat: false, postId: "post-1" });
    expect(adapt(orphaned, "comments")).toBeNull();
  });

  it("links a reply asset to the reply, including a sub-reply hash", () => {
    const replyHit = {
      ...assetHit,
      source: "reply",
      conversationId: undefined,
      teamId: "circle-1",
      postId: {
        id: "post-1",
        circle: { id: "circle-1", name: "Launch", slug: "launch", emoji: null },
      },
      commentId: "reply-1",
    };

    expect(adapt(replyHit, "assets")).toMatchObject({
      commentId: "reply-1",
      postId: "post-1",
      circleSlug: "launch",
    });
    expect(adapt({ ...replyHit, commentParentId: "reply-0" }, "assets")).toMatchObject({
      commentId: "reply-1",
      commentParentId: "reply-0",
    });
  });

  it("never repeats the file name as the snippet and falls back to the extracted text", () => {
    expect(
      adapt(
        {
          ...assetHit,
          thumbnailUrl: "https://thumbs/asset-1.webp",
          _matchesPosition: { fileName: [{ start: 0, length: 6 }], extractedText: [] },
          _formatted: { extractedText: "…the launch checklist for Friday…" },
        },
        "assets",
      ),
    ).toMatchObject({
      snippet: [{ text: "…the launch checklist for Friday…", highlighted: false }],
      thumbnailUrl: "https://thumbs/asset-1.webp",
    });
  });

  it("carries a video asset's duration", () => {
    expect(
      adapt(
        {
          ...assetHit,
          kind: "video",
          mimeType: "video/mp4",
          fileName: "demo.mp4",
          durationMs: 83_000,
        },
        "assets",
      ),
    ).toMatchObject({ assetKind: "video", durationMs: 83_000 });
  });

  it("links a post asset through its hydrated circle", () => {
    expect(
      adapt(
        {
          ...assetHit,
          caption: "Launch banner",
          source: "post",
          conversationId: undefined,
          postId: { id: "post-1", circle },
        },
        "assets",
      ),
    ).toMatchObject({
      caption: "Launch banner",
      postId: "post-1",
      circleSlug: "launch",
      circleName: "Launch",
      context: "Launch",
    });
  });

  it("resolves an unhydrated post circle through the member's circles", () => {
    const hit = {
      ...assetHit,
      source: "reply",
      conversationId: undefined,
      postId: { id: "post-1", circle: "circle-1" },
      teamId: "circle-1",
    };

    expect(
      adapt(hit, "assets", new Map([["circle-1", { slug: "launch", name: "Launch" }]])),
    ).toMatchObject({
      circleSlug: "launch",
      context: "Launch",
    });
    expect(adapt(hit, "assets")).toMatchObject({
      postId: "post-1",
      circleSlug: undefined,
    });
  });

  it("keeps a video asset", () => {
    expect(
      adapt({ ...assetHit, kind: "video", fileName: "demo.mp4", mimeType: "video/mp4" }, "assets"),
    ).toMatchObject({ assetKind: "video" });
  });

  it("drops an asset with an unknown kind", () => {
    expect(adapt({ ...assetHit, kind: "archive" }, "assets")).toBeNull();
  });

  it("adapts an imported Slack message into a one-line row with its Slack time", () => {
    const slackHit: Hit = {
      id: "sam_1",
      teamId: "circle-1",
      provider: "slack",
      circle,
      sourceChannelName: "eng",
      authorName: " Kai ",
      authorKind: "imported",
      authorAvatarUrl: "https://cdn.example.com/kai.png",
      kind: "message",
      text: "Deploy is stuck on the launch migration",
      replyCount: 0,
      createdAt: 1_785_578_400,
      _matchesPosition: { text: [{ start: 23, length: 6 }] },
      _rankingScore: 0.66,
    };

    expect(adapt(slackHit, "importedMessages")).toEqual({
      key: "importedMessage:sam_1",
      kind: "importedMessage",
      id: "sam_1",
      provider: "slack",
      title: "Deploy is stuck on the launch migration",
      context: "Launch",
      channelName: "eng",
      circleSlug: "launch",
      circleEmoji: "🚀",
      circleName: "Launch",
      author: { kind: "imported", name: "Kai", avatarUrl: "https://cdn.example.com/kai.png" },
      createdAt: 1_785_578_400_000,
      postId: undefined,
      meiliScore: 0.66,
      snippet: [
        { text: "Deploy is stuck on the ", highlighted: false },
        { text: "launch", highlighted: true },
        { text: " migration", highlighted: false },
      ],
    });
  });

  it("carries a promoted Slack thread's conversation and falls back for an empty message", () => {
    const promotedHit: Hit = {
      id: "sam_2",
      provider: "slack",
      circle,
      sourceChannelName: "eng",
      authorName: "",
      text: "  ",
      postId: "post-9",
      createdAt: 1_785_578_400,
      _rankingScore: 0.4,
    };

    expect(adapt(promotedHit, "importedMessages")).toMatchObject({
      title: "Slack message",
      author: null,
      postId: "post-9",
      snippet: undefined,
    });
  });

  it("drops a Slack message without a hydrated circle", () => {
    expect(
      adapt(
        { id: "sam_3", sourceChannelName: "eng", text: "hi", createdAt: 1 },
        "importedMessages",
      ),
    ).toBeNull();
  });

  it("drops hits from unknown indexes", () => {
    expect(adapt(circle, "comments")).toBeNull();
  });
});

describe("hitsToResults", () => {
  it("routes by federation index and drops unusable hits", () => {
    const results = hitsToResults({
      hits: [
        postHit,
        {
          ...circle,
          _federation: { indexUid: "circles", queriesPosition: 1, weightedRankingScore: 0.2 },
        },
        {
          id: "orphan",
          _federation: { indexUid: "members", queriesPosition: 2, weightedRankingScore: 0.1 },
        },
        { ...circle },
      ],
    });

    expect(results.map((result) => result.key)).toEqual(["post:post-1", "circle:circle-1"]);
  });

  const partHit = (overrides: Partial<Hit>): Hit => ({
    id: "asset-3_2",
    fileUploadId: "asset-3",
    kind: "page",
    number: 3,
    label: "Page 3",
    fileName: "pricing.pdf",
    mimeType: "application/pdf",
    source: "post",
    teamId: "circle-1",
    postId: "post-1",
    _formatted: { text: "  …the team tier moves to annual billing…  " },
    _federation: { indexUid: "assetParts", queriesPosition: 1, weightedRankingScore: 0.7 },
    ...overrides,
  });

  it("adapts a part hit into its file with the part and its excerpt", () => {
    const [result] = hitsToResults({
      hits: [partHit({})],
      circles: new Map([["circle-1", { slug: "launch", name: "Launch" }]]),
    });

    expect(result).toEqual({
      key: "file:asset-3",
      kind: "file",
      id: "asset-3",
      title: "pricing.pdf",
      context: "Launch",
      mimeType: "application/pdf",
      assetKind: "pdf",
      caption: null,
      postId: "post-1",
      commentId: undefined,
      commentParentId: undefined,
      conversationId: undefined,
      circleSlug: "launch",
      circleName: "Launch",
      part: { kind: "page", number: 3, label: "Page 3" },
      meiliScore: 0.7,
      snippet: [{ text: "…the team tier moves to annual billing…", highlighted: false }],
    });
  });

  it("keeps one row per file, the best part and the file hit's own fields", () => {
    const results = hitsToResults({
      hits: [
        partHit({}),
        postHit,
        partHit({
          id: "asset-3_6",
          number: 7,
          label: "Page 7",
          _federation: { indexUid: "assetParts", queriesPosition: 1, weightedRankingScore: 0.4 },
        }),
        {
          ...assetHit,
          id: "asset-3",
          kind: "pdf",
          fileName: "pricing.pdf",
          mimeType: "application/pdf",
          caption: "Pricing review",
          thumbnailUrl: "https://thumbs/asset-3.webp",
          _federation: { indexUid: "assets", queriesPosition: 0, weightedRankingScore: 0.5 },
        },
      ],
    });

    expect(results.map((result) => result.key)).toEqual(["file:asset-3", "post:post-1"]);
    expect(results[0]).toMatchObject({
      caption: "Pricing review",
      thumbnailUrl: "https://thumbs/asset-3.webp",
      part: { kind: "page", number: 3, label: "Page 3" },
      meiliScore: 0.7,
      snippet: [{ text: "…the team tier moves to annual billing…", highlighted: false }],
    });
  });

  it("drops a part hit with an unknown part kind", () => {
    expect(hitsToResults({ hits: [partHit({ kind: "chapter" })] })).toEqual([]);
  });
});

describe("hitsToResults for stories", () => {
  const WHERE = "Waiting on legal to sign off the copy.";
  const marked = (text: string) => `${STORY_HIGHLIGHT_PRE_TAG}${text}${STORY_HIGHLIGHT_POST_TAG}`;
  const circles: CirclesById = new Map([["circle-1", { slug: "launch", name: "Launch" }]]);

  const storyHit = (overrides: Partial<Hit> = {}): Hit => ({
    id: "story-1",
    storyId: "story-1",
    gate: null,
    emoji: "💸",
    title: "Pricing page refresh",
    phase: "waiting",
    whereStands: WHERE,
    lastActivityAt: 1_791_200_000,
    _formatted: { text: "…the annual plans ship with the new page…", whereStands: WHERE },
    _federation: { indexUid: "stories", queriesPosition: 0, weightedRankingScore: 0.9 },
    ...overrides,
  });

  const storyOf = (hit: Hit) => hitsToResults({ hits: [hit], circles })[0];

  it("adapts a story keyed by its story with its phase and where it stands", () => {
    expect(storyOf(storyHit())).toStrictEqual({
      key: "story:story-1",
      kind: "story",
      id: "story-1",
      title: "Pricing page refresh",
      context: "Waiting",
      emoji: "💸",
      phase: "waiting",
      whereStands: WHERE,
      lockLabel: null,
      meiliScore: 0.9,
      snippet: [{ text: WHERE, highlighted: false }],
    });
  });

  it("keys a private part's hit by its story so the row opens the story", () => {
    expect(
      storyOf(storyHit({ id: "story-1_member:member-1", gate: "member:member-1" })),
    ).toMatchObject({ key: "story:story-1", id: "story-1" });
  });

  it("shows the passage that matched when the match is in the story's text", () => {
    const hit = storyHit({
      _formatted: {
        text: `…keep the annual ${marked("pricing")} toggle on the left…`,
        whereStands: WHERE,
      },
    });

    expect(storyOf(hit)?.snippet).toStrictEqual([
      { text: "…keep the annual ", highlighted: false },
      { text: "pricing", highlighted: true },
      { text: " toggle on the left…", highlighted: false },
    ]);
  });

  it("keeps where it stands when that line matched too", () => {
    const hit = storyHit({
      _formatted: {
        text: `…the ${marked("legal")} review…`,
        whereStands: `Waiting on ${marked("legal")} to sign off the copy.`,
      },
    });

    expect(storyOf(hit)?.snippet).toStrictEqual([
      { text: "Waiting on ", highlighted: false },
      { text: "legal", highlighted: true },
      { text: " to sign off the copy.", highlighted: false },
    ]);
  });

  it("leaves only the phase when nothing matched in the text and nothing is written yet", () => {
    const hit = storyHit({
      whereStands: null,
      _formatted: { text: "…first words…", whereStands: null },
    });

    expect(storyOf(hit)).toMatchObject({ whereStands: null, snippet: undefined });
  });

  it("names an untitled story and keeps a story without an emoji", () => {
    expect(storyOf(storyHit({ title: "  ", emoji: null }))).toMatchObject({
      title: "Untitled story",
      emoji: null,
    });
  });

  it("locks a hit from a private part and says who can see it when that is known", () => {
    const lockOf = (gate: string) => {
      const result = storyOf(storyHit({ gate }));

      return result?.kind === "story" ? result.lockLabel : undefined;
    };

    expect(lockOf("circle:circle-1")).toBe("Only people in Launch can see this");
    expect(lockOf("member:member-1")).toBe("Only you can see this");
    expect(lockOf("circle:circle-unknown")).toBe("Only some people can see this");
    expect(lockOf("pair:member-1:member-2")).toBe("Only some people can see this");
    expect(lockOf("not a gate")).toBe("Only some people can see this");
  });

  it("drops a story hit with an unknown phase or without its story", () => {
    expect(hitsToResults({ hits: [storyHit({ phase: "agreed" })] })).toEqual([]);
    expect(hitsToResults({ hits: [storyHit({ storyId: undefined })] })).toEqual([]);
  });
});
