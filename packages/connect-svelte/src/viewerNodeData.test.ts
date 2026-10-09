import type { ViewResources, ViewVideoResource } from "./types";
import type { ViewMentionOf } from "./viewerNodeData";
import { Option } from "effect";
import { describe, expect, it } from "vitest";
import { ENDED_CALL, LIVE_CALL } from "./viewerCallFixtures";
import {
  assetDownloadUrl,
  assetInlineUrl,
  assetVariantUrl,
  callOf,
  callQuoteSourceData,
  callSummarySourceData,
  circleMentionData,
  citationSourceData,
  customEmojiByName,
  customEmojiRecord,
  customEmojiSource,
  mentionOf,
  momentPath,
  personMentionData,
  postMentionData,
  quoteOf,
  textReactionGroup,
  videoAssetData,
  videoPlayback,
  videoPosterSources,
} from "./viewerNodeData";
import { EMPTY_VIEWER_RESOURCES } from "./viewerResources";
import { ACTIVE_CIRCLE, MARA } from "./viewerStoryFixtures";

const HOME = "/connect/conn_story/key";

const BACKEND = "https://shared.test/__api";

const ASSET = "/connect/asset/conn_story/asset-key/file_1";

const AVATAR = "/connect/avatar/actor_mara/key";

const VIDEO: ViewVideoResource = {
  status: "Ready",
  playbackId: "playback_1",
  tokens: { playback: "play", thumbnail: "thumb", storyboard: "board" },
  expiresAt: 1_900_000_000_000,
  posterUrl: `${ASSET}?w=1280&f=webp`,
  aspectRatio: "16:9",
  durationMs: 42_000,
  viewerPath: `${HOME}/c/post_1#reply-reply_1`,
};

const POST_CREATED_AT = "2026-09-20T10:00:00.000Z";

const POST_MENTION: ViewMentionOf<"post"> = {
  kind: "post",
  title: "Upgrade window",
  viewerPath: `${HOME}/c/post_2`,
  author: { ...MARA, avatarUrl: AVATAR },
  replyCount: 3,
  createdAt: POST_CREATED_AT,
};

const QUOTED_REPLY = {
  type: "doc",
  content: [{ type: "paragraph", content: [{ type: "text", text: "Ship it Thursday" }] }],
};

const RESOURCES: ViewResources = {
  ...EMPTY_VIEWER_RESOURCES,
  mentions: {
    "person:member_1": { kind: "person", name: "Mara Quinn", avatarUrl: "https://cdn.test/m.png" },
    "person:member_2": { kind: "hidden", label: "@Former member" },
    "post:post_2": POST_MENTION,
    "circle:team_1": { kind: "circle", name: "Rocicorp" },
  },
  quotes: {
    "reply:reply_1": {
      visible: true,
      authorName: "Aaron Boodman",
      authorAvatarUrl: null,
      viewerPath: `${HOME}/c/post_1#reply-reply_1`,
      sourceKind: "reply",
      content: QUOTED_REPLY,
      createdAt: "2026-09-26T09:00:00.000Z",
      editedAt: "2026-09-26T09:05:00.000Z",
    },
    "post:post_hidden": { visible: false },
    "video:file_1@12000": {
      visible: true,
      authorName: "Aaron Boodman",
      authorAvatarUrl: null,
      viewerPath: `${HOME}/c/post_1?v=file_1&t=12000`,
      sourceKind: "video",
      content: null,
      createdAt: null,
      editedAt: null,
    },
  },
  videos: { file_1: VIDEO },
};

describe("mentionOf", () => {
  it("resolves a shared mention of the asked kind", () => {
    expect(mentionOf({ resources: RESOURCES, kind: "person", id: "member_1" })).toEqual({
      kind: "person",
      name: "Mara Quinn",
      avatarUrl: "https://cdn.test/m.png",
    });
    expect(mentionOf({ resources: RESOURCES, kind: "post", id: "post_2" })?.title).toBe(
      "Upgrade window",
    );
  });

  it("settles a hidden or unknown mention as missing", () => {
    expect(mentionOf({ resources: RESOURCES, kind: "person", id: "member_2" })).toBeUndefined();
    expect(mentionOf({ resources: RESOURCES, kind: "circle", id: "team_9" })).toBeUndefined();
  });
});

describe("mention data", () => {
  it("shapes a person without a profile link", () => {
    expect(
      personMentionData({
        mention: { kind: "person", name: "Mara Quinn", avatarUrl: null },
        backendUrl: BACKEND,
      }),
    ).toStrictEqual({
      name: "Mara Quinn",
      imageUrl: undefined,
      imageSrcset: undefined,
      href: undefined,
      role: null,
      subtitle: null,
      timeZone: null,
    });
  });

  it("points a keyed avatar at the backend and leaves an outside image alone", () => {
    const person = (avatarUrl: string) =>
      personMentionData({
        mention: { kind: "person", name: "Mara Quinn", avatarUrl },
        backendUrl: BACKEND,
      }).imageUrl;

    expect(person(AVATAR)).toBe(`${BACKEND}${AVATAR}`);
    expect(person("https://cdn.test/m.png")).toBe("https://cdn.test/m.png");
  });

  it("links a post to its viewer page inside this circle", () => {
    const post = postMentionData({
      mention: POST_MENTION,
      circle: ACTIVE_CIRCLE,
      homeHref: HOME,
      backendUrl: BACKEND,
    });

    expect(post.href).toBe(`${HOME}/c/post_2`);
    expect(post.title).toEqual({
      type: "doc",
      content: [{ type: "paragraph", content: [{ type: "text", text: "Upgrade window" }] }],
    });
    expect(post.circle).toEqual({
      id: ACTIVE_CIRCLE.connectionId,
      name: ACTIVE_CIRCLE.circleName,
      emoji: ACTIVE_CIRCLE.circleEmoji,
      href: HOME,
    });
  });

  it("leaves a post off this page unlinked", () => {
    const post = postMentionData({
      mention: { ...POST_MENTION, viewerPath: "" },
      circle: ACTIVE_CIRCLE,
      homeHref: HOME,
      backendUrl: BACKEND,
    });

    expect(post.href).toBeUndefined();
  });

  it("gives the post card its author, visible reply count and date", () => {
    const post = postMentionData({
      mention: POST_MENTION,
      circle: ACTIVE_CIRCLE,
      homeHref: HOME,
      backendUrl: BACKEND,
    });

    expect(post.author).toStrictEqual({
      id: MARA.id,
      kind: "member",
      name: MARA.name,
      imageUrl: `${BACKEND}${AVATAR}`,
      imageSrcset: undefined,
      href: undefined,
    });
    expect(post.replyCount).toBe(3);
    expect(post.createdAt).toBe(Date.parse(POST_CREATED_AT));
  });

  it("leaves the author face to initials when the author has no avatar", () => {
    const post = postMentionData({
      mention: { ...POST_MENTION, author: MARA },
      circle: ACTIVE_CIRCLE,
      homeHref: HOME,
      backendUrl: BACKEND,
    });

    expect(post.author.imageUrl).toBeUndefined();
  });

  it("links the circle to the viewer home", () => {
    expect(
      circleMentionData({
        mention: { kind: "circle", name: "Rocicorp" },
        circle: ACTIVE_CIRCLE,
        homeHref: HOME,
      }),
    ).toStrictEqual({
      name: "Rocicorp",
      emoji: ACTIVE_CIRCLE.circleEmoji,
      description: ACTIVE_CIRCLE.circleDescription,
      href: HOME,
    });
  });
});

describe("quotes", () => {
  it("resolves a visible quote with the quoted text and its times", () => {
    const quote = quoteOf({ resources: RESOURCES, kind: "reply", ref: "reply_1" });

    expect(quote?.key).toBe("reply:reply_1");
    expect(quote && citationSourceData({ ...quote, backendUrl: BACKEND })).toStrictEqual({
      message: {
        authorId: null,
        author: {
          id: "reply:reply_1",
          kind: "member",
          name: "Aaron Boodman",
          imageUrl: undefined,
        },
        content: QUOTED_REPLY,
        createdAt: Date.parse("2026-09-26T09:00:00.000Z"),
        editedAt: Date.parse("2026-09-26T09:05:00.000Z"),
      },
      href: `${HOME}/c/post_1#reply-reply_1`,
    });
  });

  it("points the quoted author's keyed avatar at the backend", () => {
    const source = citationSourceData({
      key: "reply:reply_1",
      quote: {
        visible: true,
        authorName: "Mara Quinn",
        authorAvatarUrl: AVATAR,
        viewerPath: `${HOME}/c/post_1#reply-reply_1`,
        sourceKind: "reply",
        content: null,
        createdAt: null,
        editedAt: null,
      },
      backendUrl: BACKEND,
    });

    expect(source.message.author.imageUrl).toBe(`${BACKEND}${AVATAR}`);
  });

  it("shows a quote from off this page without a link", () => {
    const source = citationSourceData({
      key: "reply:reply_9",
      quote: {
        visible: true,
        authorName: "Mara Quinn",
        authorAvatarUrl: null,
        viewerPath: "",
        sourceKind: "reply",
        content: QUOTED_REPLY,
        createdAt: null,
        editedAt: null,
      },
      backendUrl: BACKEND,
    });

    expect(source.href).toBeUndefined();
    expect(source.message.content).toBe(QUOTED_REPLY);
  });

  it("settles hidden quotes and resolution notes as missing", () => {
    expect(quoteOf({ resources: RESOURCES, kind: "post", ref: "post_hidden" })).toBeUndefined();
    expect(
      quoteOf({ resources: RESOURCES, kind: "resolution_note", ref: "reply_1" }),
    ).toBeUndefined();
  });
});

describe("call quote data", () => {
  it("finds a quoted call by its origin id among the page's calls", () => {
    const resources = { ...EMPTY_VIEWER_RESOURCES, calls: { [ENDED_CALL.id]: ENDED_CALL } };

    expect(callOf(resources, ENDED_CALL.id)).toBe(ENDED_CALL);
    expect(callOf(resources, LIVE_CALL.id)).toBeUndefined();
  });

  it("links transcript and chat quotes to the call's viewer summary, or nowhere", () => {
    expect(callQuoteSourceData(ENDED_CALL)).toEqual({ href: ENDED_CALL.recapPath });
    expect(callQuoteSourceData(LIVE_CALL)).toEqual({ href: undefined });
  });

  it("names the call and links a summary quote only while the summary is shared", () => {
    expect(callSummarySourceData(ENDED_CALL)).toEqual({
      title: ENDED_CALL.title,
      summary: ENDED_CALL.summary,
      href: ENDED_CALL.recapPath,
    });
    expect(
      callSummarySourceData({ ...ENDED_CALL, title: "  ", summary: null, recapPath: null }),
    ).toEqual({ title: undefined, summary: null, href: null });
  });
});

describe("custom emoji", () => {
  it("builds a record from the public image and parses removal", () => {
    const record = customEmojiRecord({
      id: "emoji_1",
      emoji: {
        name: "shipit",
        src: "https://cdn.test/shipit.png",
        srcset: "",
        deletedAt: "2026-09-20T10:00:00.000Z",
      },
    });

    expect(record.srcset).toBeUndefined();
    expect(record.deletedAt).toBe(Date.parse("2026-09-20T10:00:00.000Z"));
    expect(record.addedByMemberId).toBeNull();
    expect(record.teamId).toBeNull();
  });

  it("finds a shared emoji by its shortcode name", () => {
    const resources = {
      ...EMPTY_VIEWER_RESOURCES,
      customEmoji: {
        emoji_1: {
          name: "shipit",
          src: "https://cdn.test/shipit.png",
          srcset: "",
          deletedAt: null,
        },
      },
    };

    expect(customEmojiByName(resources, "shipit")?.id).toBe("emoji_1");
    expect(customEmojiByName(resources, "party")).toBeUndefined();
  });

  it("credits the host workspace", () => {
    expect(customEmojiSource(ACTIVE_CIRCLE)).toStrictEqual({
      kind: "workspace",
      orgId: ACTIVE_CIRCLE.hostOrganizationId,
      name: ACTIVE_CIRCLE.hostWorkspaceName,
      logoSrc: undefined,
    });
  });
});

describe("video data", () => {
  it("maps the asset and signed playback", () => {
    expect(videoAssetData({ video: VIDEO, backendUrl: BACKEND })).toStrictEqual({
      status: "ready",
      playbackId: "playback_1",
      aspectRatio: "16:9",
      durationMs: 42_000,
      transcriptStatus: "None",
      posterUrl: `${BACKEND}${ASSET}?w=1280&f=webp`,
      blurhash: null,
    });
    expect(videoPlayback({ ...VIDEO, status: "Preparing", tokens: null })).toStrictEqual({
      status: "preparing",
      playbackId: "playback_1",
      tokens: null,
      expiresAt: VIDEO.expiresAt,
      durationMs: 42_000,
      aspectRatio: "16:9",
    });
  });

  it("orders poster sources and skips missing ones", () => {
    expect(
      videoPosterSources({
        video: { ...VIDEO, posterUrl: null },
        file: {
          kind: "video",
          name: "repro.mp4",
          mimeType: "video/mp4",
          size: 1,
          url: `${ASSET}?download=1`,
          thumbnailUrl: `${ASSET}?w=320&f=webp`,
        },
        backendUrl: BACKEND,
      }),
    ).toEqual([`${BACKEND}${ASSET}?w=320&f=webp`]);
  });

  it("opens a moment at its quote, then at the video's reply", () => {
    expect(momentPath({ resources: RESOURCES, assetId: "file_1", timeMs: 12_000 })).toEqual(
      Option.some(`${HOME}/c/post_1?v=file_1&t=12000`),
    );
    expect(momentPath({ resources: RESOURCES, assetId: "file_1", timeMs: 5000 })).toEqual(
      Option.some(VIDEO.viewerPath),
    );
    expect(momentPath({ resources: RESOURCES, assetId: "file_9", timeMs: 0 })).toEqual(
      Option.none(),
    );
  });

  it("leaves a moment unavailable when its video is off this page", () => {
    const resources = {
      ...RESOURCES,
      quotes: {},
      videos: { file_1: { ...VIDEO, viewerPath: "" } },
    };

    expect(momentPath({ resources, assetId: "file_1", timeMs: 5000 })).toEqual(Option.none());
  });
});

describe("asset URLs", () => {
  it("replaces the query on the keyed asset route", () => {
    const asset = `${BACKEND}${ASSET}`;
    const video = `${asset}?download=1`;

    expect(assetVariantUrl({ url: video, width: 640, format: "webp" })).toBe(
      `${asset}?w=640&f=webp`,
    );
    expect(assetInlineUrl(video)).toBe(asset);
    expect(assetDownloadUrl(asset)).toBe(`${asset}?download=1`);
  });

  it("keeps a relative asset URL relative without reading the page location", () => {
    expect(assetVariantUrl({ url: "/fixtures/notes.md?x=1", width: 320, format: "avif" })).toBe(
      "/fixtures/notes.md?w=320&f=avif",
    );
    expect(assetDownloadUrl("/fixtures/notes.md")).toBe("/fixtures/notes.md?download=1");
  });
});

describe("textReactionGroup", () => {
  it("carries each emoji's count as anonymous reactors for the marker", () => {
    const group = textReactionGroup({
      key: "k1",
      anchor: { exact: "ship it", prefix: "", suffix: "", start: 4 },
      reactions: [
        { emoji: "👍", count: 3, names: ["Mara Quinn", "Aaron Boodman · Rocicorp", "Dev Patel"] },
        { emoji: "custom:emoji_1", count: 1, names: ["Mara Quinn"] },
        { emoji: "🎉", count: 0, names: [] },
      ],
    });

    expect(group.anchor.exact).toBe("ship it");
    expect(group.rows.map(({ emoji, actors }) => [emoji, actors.length])).toEqual([
      ["👍", 3],
      ["custom:emoji_1", 1],
    ]);
    expect(group.rows.every(({ myReactionId }) => myReactionId === null)).toBe(true);
  });
});
