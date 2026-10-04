// i18n-ignore-file: story fixture content stands in for user-authored posts, names and files
import type {
  ViewConversation,
  ViewConversationSummary,
  ViewReply,
  ViewReplyRow,
  ViewResources,
  ViewWebPreview,
} from "./types";
import {
  connectViewMentionKey,
  connectViewQuoteKey,
  connectViewReferenceKey,
} from "@reintersect/effect/schema/connectView";
import { FILE_PREVIEW_FIXTURES } from "@reintersect/ui/file-preview/fixtures";
import { EMPTY_VIEWER_RESOURCES } from "./viewerResources";
import { AARON, MARA, STORY_HREF, storyReaction } from "./viewerStoryFixtures";

const MUX_DEMO_PLAYBACK_ID = "DS00Spx1CV902MCtPj5WknGlR102V5HFkDe";

const NOTES = FILE_PREVIEW_FIXTURES.md;

const picsum = (seed: string) => `https://picsum.photos/seed/${seed}/1200/800`;

const emojiImage = (fill: string, glyph: string) =>
  `data:image/svg+xml;utf8,${encodeURIComponent(
    `<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 64 64"><rect width="64" height="64" rx="14" fill="${fill}"/><text x="32" y="43" font-size="30" text-anchor="middle" fill="white" font-family="sans-serif">${glyph}</text></svg>`,
  )}`;

const text = (value: string) => ({ type: "text", text: value });

const paragraph = (...content: ReadonlyArray<Record<string, unknown>>) => ({
  type: "paragraph",
  content,
});

const mention = (id: string, label: string, itemType: string) => ({
  type: "mention",
  attrs: {
    id,
    text: label,
    itemType,
    emoji: itemType === "post" ? "🚀" : null,
    contextLabel: null,
  },
});

const anchor = (exact: string, start: number) => ({ exact, prefix: "", suffix: "", start });

const GITHUB = {
  provider: "github",
  identifier: "acme/repo#123",
  url: "https://github.com/acme/repo/pull/123",
  title: "Fix the TTL sweep",
};

const WEB = {
  provider: "web",
  identifier: "https://www.example.com/blog/why-sync-engines-stall",
  url: "https://www.example.com/blog/why-sync-engines-stall",
  title: "Why sync engines stall under load",
};

export const CRAWLED_LINK = {
  provider: "web",
  identifier: "https://www.example.com/blog/replicator-0-25",
  url: "https://www.example.com/blog/replicator-0-25",
  title: "replicator-0-25",
};

export const SCREEN_STUDIO_SHARE_ID = "ZwyKdN4t";

export const SCREEN_STUDIO_EMBED = {
  provider: "web",
  identifier: `https://screen.studio/share/${SCREEN_STUDIO_SHARE_ID}`,
  url: `https://screen.studio/share/${SCREEN_STUDIO_SHARE_ID}`,
  title: "Sweep timing walkthrough",
};

export const YOUTUBE_EMBED = {
  provider: "web",
  identifier: "https://www.youtube.com/watch?v=dQw4w9WgXcQ",
  url: "https://www.youtube.com/watch?v=dQw4w9WgXcQ",
  title: "Replicator upgrade walkthrough",
};

const tableCell = (
  type: "tableHeader" | "tableCell",
  ...content: ReadonlyArray<Record<string, unknown>>
) => ({
  type,
  attrs: { colspan: 1, rowspan: 1, colwidth: null, align: null },
  content: [paragraph(...content)],
});

const tableRow = (...cells: ReadonlyArray<object>) => ({ type: "tableRow", content: cells });

export const RICH_RESOURCES: ViewResources = {
  ...EMPTY_VIEWER_RESOURCES,
  files: {
    filetrace: {
      kind: "image",
      name: "trace.png",
      mimeType: "image/png",
      size: 182_004,
      width: 1200,
      height: 800,
      url: picsum("viewer-trace"),
    },
    filegraph: {
      kind: "image",
      name: "lag-graph.png",
      mimeType: "image/png",
      size: 96_120,
      width: 1200,
      height: 800,
      url: picsum("viewer-graph"),
    },
    file_notes: {
      kind: "file",
      name: NOTES.fileName,
      mimeType: NOTES.mimeType,
      size: NOTES.size,
      url: NOTES.url,
    },
    file_repro: {
      kind: "video",
      name: "repro.mp4",
      mimeType: "video/mp4",
      size: 8_400_000,
      width: 1280,
      height: 720,
      url: `${picsum("viewer-repro")}?download=1`,
      thumbnailUrl: picsum("viewer-repro"),
    },
  },
  videos: {
    file_repro: {
      status: "Ready",
      playbackId: MUX_DEMO_PLAYBACK_ID,
      tokens: { playback: "", thumbnail: "", storyboard: "" },
      expiresAt: null,
      posterUrl: picsum("viewer-repro"),
      aspectRatio: "16:9",
      durationMs: 65_000,
      viewerPath: STORY_HREF,
    },
  },
  customEmoji: {
    emoji_shipit: {
      name: "shipit",
      src: emojiImage("#0f766e", "⛵"),
      srcset: "",
      deletedAt: null,
    },
  },
  mentions: {
    [connectViewMentionKey({ itemType: "person", id: "member_mara" })]: {
      kind: "person",
      name: MARA.name,
      avatarUrl: MARA.avatarUrl,
    },
    [connectViewMentionKey({ itemType: "person", id: "member_gone" })]: {
      kind: "hidden",
      label: "@Former teammate",
    },
    [connectViewMentionKey({ itemType: "post", id: "post_rollout" })]: {
      kind: "post",
      title: "0.25 rollout plan",
      viewerPath: STORY_HREF,
      author: AARON,
      replyCount: 4,
      createdAt: "2026-09-18T09:30:00.000Z",
    },
    [connectViewMentionKey({ itemType: "circle", id: "team_story" })]: {
      kind: "circle",
      name: "Rocicorp",
    },
  },
  quotes: {
    [connectViewQuoteKey({ kind: "reply", id: "reply_quoted" })]: {
      visible: true,
      authorName: AARON.name,
      authorAvatarUrl: AARON.avatarUrl,
      viewerPath: STORY_HREF,
      sourceKind: "reply",
      content: {
        type: "doc",
        content: [paragraph(text("The replicator restarts cleanly after the sweep, every time."))],
      },
      createdAt: "2026-09-24T16:20:00.000Z",
      editedAt: null,
    },
    [connectViewQuoteKey({ kind: "video", id: "file_repro", timeMs: 12_000 })]: {
      visible: true,
      authorName: MARA.name,
      authorAvatarUrl: MARA.avatarUrl,
      viewerPath: STORY_HREF,
      sourceKind: "video",
      content: null,
      createdAt: null,
      editedAt: null,
    },
  },
  references: {
    [connectViewReferenceKey(GITHUB)]: { ...GITHUB, kind: "pull_request" },
    [connectViewReferenceKey(WEB)]: { ...WEB, kind: "page" },
  },
  textReactions: {
    post_rich: [
      {
        key: "anchor_ship",
        anchor: anchor("Looping in", 0),
        reactions: [storyReaction("👍", 3), storyReaction("custom:emoji_shipit", 2)],
      },
    ],
  },
  slack: { post_rich: { originChannelName: "rocicorp-partners" } },
};

export const RICH_CONVERSATION: ViewConversation = {
  id: "post_rich",
  title: "Upgrade window for the 0.25 replicator",
  author: MARA,
  createdAt: "2026-09-25T11:00:00.000Z",
  lastActivityAt: "2026-09-26T08:05:00.000Z",
  replyCount: 2,
  decision: null,
  reactions: [
    storyReaction("🎉", 4),
    storyReaction("custom:emoji_shipit", 2),
    storyReaction("custom:emoji_gone", 1),
    storyReaction("👀", 24),
  ],
  editedAt: null,
  content: {
    type: "doc",
    content: [
      paragraph(
        text("Looping in "),
        mention("member_mara", "Mara Quinn", "person"),
        text(" on the "),
        mention("post_rollout", "0.25 rollout plan", "post"),
        text(" for "),
        mention("team_story", "Rocicorp", "circle"),
        text(". Ship it "),
        { type: "customEmoji", attrs: { id: "emoji_shipit", name: "shipit" } },
      ),
      paragraph(
        text("Earlier notes came from "),
        mention("member_gone", "Former teammate", "person"),
        text("."),
      ),
      {
        type: "quote",
        attrs: {
          source: { kind: "reply", id: "reply_quoted" },
          anchor: anchor("restarts cleanly", 15),
        },
        content: [paragraph(text("The replicator restarts cleanly after the sweep."))],
      },
      {
        type: "image",
        attrs: {
          id: "filetrace",
          src: "filetrace",
          title: "trace.png",
          width: 1200,
          height: 800,
        },
      },
      {
        type: "image",
        attrs: {
          id: "filegraph",
          src: "filegraph",
          title: "lag-graph.png",
          width: 1200,
          height: 800,
        },
      },
      {
        type: "file",
        attrs: {
          id: "file_notes",
          title: NOTES.fileName,
          size: NOTES.size,
          type: NOTES.mimeType,
          preview: "# Stall notes\n\nThe sweep holds the lock for 40 seconds under load.",
        },
      },
      {
        type: "video",
        attrs: {
          id: "file_repro",
          title: "repro.mp4",
          size: 8_400_000,
          type: "video/mp4",
          durationMs: 65_000,
          aspectRatio: "16:9",
        },
      },
      paragraph(
        text("The stall starts at "),
        { type: "videoMoment", attrs: { assetId: "file_repro", timeMs: 12_000, label: "stall" } },
        text("."),
      ),
      {
        type: "quote",
        attrs: {
          source: { kind: "video", id: "file_repro", timeMs: 12_000, label: "stall" },
          anchor: anchor("lag climbs", 0),
        },
        content: [paragraph(text("The lag climbs as soon as the sweep kicks in."))],
      },
      paragraph(text("Tracking it in "), { type: "externalReference", attrs: GITHUB }, text(".")),
      { type: "referenceBlock", attrs: WEB },
      { type: "agentBlock", attrs: { kind: "run", id: "run_internal" } },
    ],
  },
  fileIds: ["filetrace", "filegraph", "file_notes", "file_repro"],
  callIds: [],
  participants: [AARON],
  resources: RICH_RESOURCES,
};

export const LINKED_PREVIEW_SUMMARY: ViewConversationSummary = {
  id: "post_linked",
  title: "Runbook for the Thursday upgrade",
  author: MARA,
  createdAt: "2026-09-24T15:00:00.000Z",
  editedAt: null,
  lastActivityAt: "2026-09-25T10:00:00.000Z",
  replyCount: 0,
  decision: null,
  reactions: [],
  preview: {
    type: "doc",
    content: [
      paragraph(
        text("Read "),
        {
          type: "text",
          text: "the runbook",
          marks: [{ type: "link", attrs: { href: "https://www.example.com/runbook" } }],
        },
        text(" before "),
        mention("post_rollout", "0.25 rollout plan", "post"),
        text(" ships, and track "),
        { type: "externalReference", attrs: GITHUB },
        text("."),
      ),
    ],
  },
  participants: [],
};

const richReply = (reply: Omit<ViewReply, "kind" | "reactions" | "editedAt">): ViewReply => ({
  kind: "reply",
  reactions: [],
  editedAt: null,
  ...reply,
});

export const RICH_REPLIES: ReadonlyArray<ViewReplyRow> = [
  richReply({
    id: "reply_rich",
    author: AARON,
    content: {
      type: "doc",
      content: [
        paragraph(mention("member_mara", "Mara Quinn", "person"), text(" works for us.")),
        paragraph(text("Shipping Thursday "), {
          type: "customEmoji",
          attrs: { id: "emoji_shipit", name: "shipit" },
        }),
      ],
    },
    createdAt: "2026-09-26T09:00:00.000Z",
    repliesToId: null,
    fileIds: [],
    sortPath: "0001",
    depth: 0,
    rootReplyId: "reply_rich",
  }),
  richReply({
    id: "reply_rich_image",
    author: MARA,
    content: {
      type: "doc",
      content: [
        paragraph(text("Here's the graph after the patch.")),
        {
          type: "image",
          attrs: {
            id: "filegraph",
            src: "filegraph",
            title: "lag-graph.png",
            width: 1200,
            height: 800,
          },
        },
      ],
    },
    createdAt: "2026-09-26T09:30:00.000Z",
    repliesToId: "reply_rich",
    fileIds: ["filegraph"],
    sortPath: "0001.0001",
    depth: 1,
    rootReplyId: "reply_rich",
  }),
];

export const BLOCK_REPLIES: ReadonlyArray<ViewReplyRow> = [
  richReply({
    id: "reply_table",
    author: MARA,
    content: {
      type: "doc",
      content: [
        paragraph(text("Upgrade order for Thursday:")),
        {
          type: "table",
          content: [
            tableRow(
              tableCell("tableHeader", text("Step")),
              tableCell("tableHeader", text("Owner")),
            ),
            tableRow(
              tableCell("tableCell", text("Drain the sweep queue")),
              tableCell("tableCell", mention("member_mara", "Mara Quinn", "person")),
            ),
            tableRow(
              tableCell("tableCell", text("Roll the replicator to 0.25")),
              tableCell("tableCell", text("Rocicorp on call")),
            ),
          ],
        },
      ],
    },
    createdAt: "2026-09-26T10:00:00.000Z",
    repliesToId: null,
    fileIds: [],
    sortPath: "0001",
    depth: 0,
    rootReplyId: "reply_table",
  }),
  richReply({
    id: "reply_embed",
    author: AARON,
    content: {
      type: "doc",
      content: [
        paragraph(text("Recorded the walkthrough:")),
        { type: "referenceBlock", attrs: YOUTUBE_EMBED },
      ],
    },
    createdAt: "2026-09-26T10:30:00.000Z",
    repliesToId: null,
    fileIds: [],
    sortPath: "0002",
    depth: 0,
    rootReplyId: "reply_embed",
  }),
];

export const BROKEN_REPLIES: ReadonlyArray<ViewReplyRow> = [
  richReply({
    id: "reply_broken",
    author: AARON,
    content: { type: "doc", content: [{ type: "notANodeTheViewerKnows" }] },
    createdAt: "2026-09-26T09:00:00.000Z",
    repliesToId: null,
    fileIds: [],
    sortPath: "0001",
    depth: 0,
    rootReplyId: "reply_broken",
  }),
  richReply({
    id: "reply_fine",
    author: MARA,
    content: { type: "doc", content: [paragraph(text("This one still shows."))] },
    createdAt: "2026-09-26T09:05:00.000Z",
    repliesToId: null,
    fileIds: [],
    sortPath: "0002",
    depth: 0,
    rootReplyId: "reply_fine",
  }),
];

export const EMPTY_BODY_CONVERSATION: ViewConversation = {
  ...RICH_CONVERSATION,
  id: "post_empty_body",
  replyCount: 0,
  reactions: [],
  content: { type: "doc", content: [] },
  fileIds: [],
  resources: EMPTY_VIEWER_RESOURCES,
};

export const PREVIEW_CONVERSATION: ViewConversation = {
  ...RICH_CONVERSATION,
  id: "post_previews",
  content: { type: "doc", content: [paragraph(text("Links from this week's upgrade."))] },
  fileIds: [],
};

export const CRAWLED_PREVIEW = {
  webPageId: "web_page_release",
  title: "Replicator 0.25: shorter sweeps and a quieter cache",
  description:
    "The sweep now yields every 50 ms, so reads keep flowing while it runs. Upgrade notes inside.",
  siteName: "Rocicorp blog",
  image: { width: 1200, height: 630, url: picsum("viewer-release"), variants: [] },
} satisfies ViewWebPreview;

export const CRAWLED_WHY = {
  line: "Explains the upgrade window Aaron asked about: the sweep now yields every 50 ms, so reads keep flowing during the rollout.",
  quote: "The sweep now yields every 50 ms, so reads keep flowing while it runs.",
};

export const PREVIEW_RESOURCES: ViewResources = {
  ...RICH_RESOURCES,
  references: {
    ...RICH_RESOURCES.references,
    [connectViewReferenceKey(CRAWLED_LINK)]: {
      ...CRAWLED_LINK,
      kind: "page",
      preview: CRAWLED_PREVIEW,
    },
    [connectViewReferenceKey(SCREEN_STUDIO_EMBED)]: { ...SCREEN_STUDIO_EMBED, kind: "page" },
  },
  referenceWhy: { reply_crawled: { [connectViewReferenceKey(CRAWLED_LINK)]: CRAWLED_WHY } },
  screenStudio: {
    [SCREEN_STUDIO_SHARE_ID]: {
      videoUrl: "https://interactive-examples.mdn.mozilla.net/media/cc0-videos/flower.mp4",
      posterUrl: picsum("viewer-screen-studio"),
    },
  },
};

export const PREVIEW_REPLIES: ReadonlyArray<ViewReplyRow> = [
  richReply({
    id: "reply_crawled",
    author: AARON,
    content: {
      type: "doc",
      content: [
        paragraph(text("Release notes are up:")),
        { type: "referenceBlock", attrs: CRAWLED_LINK },
      ],
    },
    createdAt: "2026-09-26T11:00:00.000Z",
    repliesToId: null,
    fileIds: [],
    sortPath: "0001",
    depth: 0,
    rootReplyId: "reply_crawled",
  }),
  richReply({
    id: "reply_screen_studio",
    author: MARA,
    content: {
      type: "doc",
      content: [
        paragraph(text("Recorded the sweep timing:")),
        { type: "referenceBlock", attrs: SCREEN_STUDIO_EMBED },
      ],
    },
    createdAt: "2026-09-26T11:30:00.000Z",
    repliesToId: null,
    fileIds: [],
    sortPath: "0002",
    depth: 0,
    rootReplyId: "reply_screen_studio",
  }),
  richReply({
    id: "reply_uncrawled",
    author: AARON,
    content: {
      type: "doc",
      content: [paragraph(text("Background reading:")), { type: "referenceBlock", attrs: WEB }],
    },
    createdAt: "2026-09-26T12:00:00.000Z",
    repliesToId: null,
    fileIds: [],
    sortPath: "0003",
    depth: 0,
    rootReplyId: "reply_uncrawled",
  }),
];
