import type { ConnectViewResources } from "@reintersect/effect/schema";
import { describe, expect, it } from "@effect/vitest";
import { publicLinkMedia, withoutVideoPlayback } from "./viewMedia";

const EMPTY_RESOURCES = {
  files: {},
  videos: {},
  customEmoji: {},
  mentions: {},
  quotes: {},
  references: {},
  referenceWhy: {},
  decisions: {},
  textReactions: {},
  slack: {},
  chat: {},
  screenStudio: {},
  calls: {},
  integrationBlocks: {},
} satisfies ConnectViewResources;

const fileOf = (kind: "image" | "file" | "video", name: string) => ({
  kind,
  name,
  mimeType: "application/octet-stream",
  size: 10,
  url: `/public-links/t/files/${name}`,
});

const VIDEO = {
  status: "Ready" as const,
  playbackId: "pb_demo",
  tokens: { playback: "token:video", thumbnail: "token:thumbnail", storyboard: "token:storyboard" },
  expiresAt: 1,
  posterUrl: "/public-links/t/files/clip?w=1280&f=webp",
  viewerPath: "",
};

describe("public link media", () => {
  it("lists every served file once, serving videos as posters", () => {
    expect(
      publicLinkMedia([
        {
          ...EMPTY_RESOURCES,
          files: {
            chart: fileOf("image", "chart"),
            brief: fileOf("file", "brief"),
            clip: fileOf("video", "clip"),
          },
          videos: { clip: VIDEO, moment: VIDEO },
        },
        { ...EMPTY_RESOURCES, files: { chart: fileOf("image", "chart") } },
      ]),
    ).toStrictEqual([
      { fileId: "chart", kind: "image", name: "chart", size: 10 },
      { fileId: "brief", kind: "file", name: "brief", size: 10 },
      { fileId: "clip", kind: "videoPoster", name: "clip", size: 10 },
      { fileId: "moment", kind: "videoPoster" },
    ]);
  });

  it("drops video playback and keeps the poster", () => {
    expect(
      withoutVideoPlayback({ ...EMPTY_RESOURCES, videos: { clip: VIDEO } }).videos,
    ).toStrictEqual({
      clip: { ...VIDEO, playbackId: null, tokens: null, expiresAt: null },
    });
  });
});
