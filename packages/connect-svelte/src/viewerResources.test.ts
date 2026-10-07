import type { ViewResources, ViewVideoResource } from "./types";
import { Option } from "effect";
import { describe, expect, it } from "vitest";
import { ENDED_CALL, LIVE_CALL } from "./viewerCallFixtures";
import { EMPTY_VIEWER_RESOURCES, mergeViewerResources, viewerChatContext } from "./viewerResources";
import { AARON } from "./viewerStoryFixtures";

const video = (expiresAt: number | null): ViewVideoResource => ({
  status: "Ready",
  playbackId: "playback_1",
  tokens:
    expiresAt === null
      ? null
      : { playback: `play-${expiresAt}`, thumbnail: "thumb", storyboard: "board" },
  expiresAt,
  posterUrl: null,
  viewerPath: "/connect/conn/key/c/post_1",
});

const page = (overrides: Partial<ViewResources>): ViewResources => ({
  ...EMPTY_VIEWER_RESOURCES,
  ...overrides,
});

describe("mergeViewerResources", () => {
  it("returns empty tables when no page has loaded", () => {
    expect(mergeViewerResources([])).toEqual(EMPTY_VIEWER_RESOURCES);
  });

  it("unions every table across the header and each loaded page", () => {
    const merged = mergeViewerResources([
      page({
        mentions: { "person:m1": { kind: "person", name: "Mara", avatarUrl: null } },
        slack: { post_1: { originChannelName: "partners" } },
        chat: { post_1: { provider: "slack", originChannelName: "partners" } },
      }),
      page({
        mentions: {
          "post:p2": {
            kind: "post",
            title: "Upgrade",
            viewerPath: "/c/p2",
            author: AARON,
            replyCount: 0,
            createdAt: "2026-09-01T12:00:00.000Z",
          },
        },
        chat: { reply_2: { provider: "discord", originChannelName: "help" } },
        textReactions: {
          reply_1: [
            {
              key: "k1",
              anchor: { exact: "ship", prefix: "", suffix: "", start: 0 },
              reactions: [{ emoji: "👍", count: 2, names: ["Mara Quinn", "Dev Patel"] }],
            },
          ],
        },
      }),
    ]);

    expect(Object.keys(merged.mentions)).toEqual(["person:m1", "post:p2"]);
    expect(merged.slack.post_1?.originChannelName).toBe("partners");
    expect(merged.chat).toEqual({
      post_1: { provider: "slack", originChannelName: "partners" },
      reply_2: { provider: "discord", originChannelName: "help" },
    });
    expect(merged.textReactions.reply_1).toHaveLength(1);
  });

  it("collects Screen Studio media from every page", () => {
    const merged = mergeViewerResources([
      page({
        screenStudio: {
          share_a: { videoUrl: "/connect/screen-studio/a/video", posterUrl: "/a/poster" },
        },
      }),
      page({
        screenStudio: {
          share_b: { videoUrl: "/connect/screen-studio/b/video", posterUrl: "/b/poster" },
        },
      }),
    ]);

    expect(Object.keys(merged.screenStudio)).toEqual(["share_a", "share_b"]);
    expect(merged.screenStudio.share_b?.posterUrl).toBe("/b/poster");
  });

  it("lets a later page replace an entry with the same key", () => {
    const merged = mergeViewerResources([
      page({ quotes: { "reply:r1": { visible: false } } }),
      page({
        quotes: {
          "reply:r1": {
            visible: true,
            authorName: "Aaron",
            authorAvatarUrl: null,
            viewerPath: "/c/p1#reply-r1",
            sourceKind: "reply",
            content: null,
            createdAt: null,
            editedAt: null,
          },
        },
      }),
    ]);

    expect(merged.quotes["reply:r1"]).toMatchObject({ visible: true, authorName: "Aaron" });
  });

  it("collects calls from the header and reply pages, the latest copy winning", () => {
    const ended = { ...LIVE_CALL, status: "ended" as const, presentCount: 0 };
    const merged = mergeViewerResources([
      page({ calls: { [LIVE_CALL.id]: LIVE_CALL } }),
      page({ calls: { [ENDED_CALL.id]: ENDED_CALL, [LIVE_CALL.id]: ended } }),
    ]);

    expect(Object.keys(merged.calls)).toEqual([LIVE_CALL.id, ENDED_CALL.id]);
    expect(merged.calls[LIVE_CALL.id]).toBe(ended);
  });

  it("keeps the video whose playback tokens expire last", () => {
    const fresh = video(2000);

    expect(
      mergeViewerResources([
        page({ videos: { vid_1: fresh } }),
        page({ videos: { vid_1: video(1000) } }),
      ]).videos.vid_1,
    ).toBe(fresh);
    expect(
      mergeViewerResources([
        page({ videos: { vid_1: fresh } }),
        page({ videos: { vid_1: video(null) } }),
      ]).videos.vid_1,
    ).toBe(fresh);
    expect(
      mergeViewerResources([
        page({ videos: { vid_1: video(1000) } }),
        page({ videos: { vid_1: fresh } }),
      ]).videos.vid_1,
    ).toBe(fresh);
  });

  it("keeps each message's why line when a later page shows the same link", () => {
    const ref = "web:https://example.com/release";
    const postWhy = { line: "Explains the upgrade window.", quote: null };
    const replyWhy = { line: "Answers when the rollout starts.", quote: null };
    const merged = mergeViewerResources([
      page({ referenceWhy: { post_1: { [ref]: postWhy } } }),
      page({ referenceWhy: { reply_1: { [ref]: replyWhy } } }),
    ]);

    expect(merged.referenceWhy).toStrictEqual({
      post_1: { [ref]: postWhy },
      reply_1: { [ref]: replyWhy },
    });
  });
});

describe("viewerChatContext", () => {
  const { chat: _chat, ...withoutChat } = EMPTY_VIEWER_RESOURCES;

  it("reads the chat origin a current backend sends", () => {
    const resources = page({
      chat: { reply_1: { provider: "discord", originChannelName: "help" } },
    });

    expect(viewerChatContext(resources, "reply_1")).toEqual(
      Option.some({ provider: "discord", originChannelName: "help" }),
    );
  });

  it("falls back to the Slack origin from a backend deployed before chat", () => {
    const slackOnly: ViewResources = {
      ...withoutChat,
      slack: { post_1: { originChannelName: "partners" } },
    };

    expect(viewerChatContext(slackOnly, "post_1")).toEqual(
      Option.some({ provider: "slack", originChannelName: "partners" }),
    );
    expect(viewerChatContext(mergeViewerResources([slackOnly]), "post_1")).toEqual(
      Option.some({ provider: "slack", originChannelName: "partners" }),
    );
  });

  it("prefers the chat origin when a response carries both", () => {
    const resources = page({
      slack: { post_1: { originChannelName: "partners" } },
      chat: { post_1: { provider: "slack", originChannelName: "partners-renamed" } },
    });

    expect(viewerChatContext(resources, "post_1")).toEqual(
      Option.some({ provider: "slack", originChannelName: "partners-renamed" }),
    );
  });

  it("names no origin for an item that came from Reintersect", () => {
    expect(viewerChatContext(page({}), "post_1")).toEqual(Option.none());
  });
});
