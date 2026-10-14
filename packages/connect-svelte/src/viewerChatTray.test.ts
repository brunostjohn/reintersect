import type { ViewFileResource, ViewResources } from "./types";
import { describe, expect, it } from "vitest";
import {
  albumLayout,
  albumPicture,
  chatTrayDocument,
  chatTrayFiles,
  singleAspect,
  singleWidth,
} from "./viewerChatTray";
import { EMPTY_VIEWER_RESOURCES } from "./viewerResources";

const ASSET = "/connect/asset/conn_story/asset-key";

const PHOTO: ViewFileResource = {
  kind: "image",
  name: "lag-graph.png",
  mimeType: "image/png",
  size: 182_004,
  width: 1200,
  height: 900,
  url: `${ASSET}/photo`,
  variants: [
    { width: 1280, format: "webp", url: `${ASSET}/photo?w=1280&f=webp` },
    { width: 640, format: "avif", url: `${ASSET}/photo?w=640&f=avif` },
    { width: 640, format: "webp", url: `${ASSET}/photo?w=640&f=webp` },
    { width: 1280, format: "avif", url: `${ASSET}/photo?w=1280&f=avif` },
  ],
};

const REPORT: ViewFileResource = {
  kind: "file",
  name: "incident-report.pdf",
  mimeType: "application/pdf",
  size: 48_213,
  url: `${ASSET}/report`,
};

const NOTES: ViewFileResource = {
  kind: "file",
  name: "notes.txt",
  mimeType: "text/plain",
  size: 912,
  url: `${ASSET}/notes`,
  preview: "The sweep kicked in at 02:14.",
};

const CLIP: ViewFileResource = {
  kind: "video",
  name: "repro.mp4",
  mimeType: "video/mp4",
  size: 4_200_000,
  url: `${ASSET}/clip`,
};

const RESOURCES: ViewResources = {
  ...EMPTY_VIEWER_RESOURCES,
  files: {
    photo: PHOTO,
    second: { ...PHOTO, name: "trace.png" },
    report: REPORT,
    notes: NOTES,
    clip: CLIP,
  },
  videos: {
    clip: {
      status: "Ready",
      playbackId: "playback_clip",
      tokens: null,
      expiresAt: null,
      posterUrl: null,
      aspectRatio: "16:9",
      durationMs: 42_000,
      viewerPath: "",
    },
  },
};

const resolve = (url: string) => `https://api.test${url}`;

describe("chatTrayFiles", () => {
  it("splits the tray into photos and everything else, in message order", () => {
    const tray = chatTrayFiles(RESOURCES, ["report", "photo", "clip", "second"]);

    expect(tray.photos.map(({ id }) => id)).toStrictEqual(["photo", "second"]);
    expect(tray.rest.map(({ id }) => id)).toStrictEqual(["report", "clip"]);
  });

  it("drops a file the page does not carry and a file listed twice", () => {
    const tray = chatTrayFiles(RESOURCES, ["photo", "file_gone", "photo"]);

    expect(tray.photos.map(({ id }) => id)).toStrictEqual(["photo"]);
    expect(tray.rest).toStrictEqual([]);
  });
});

describe("chatTrayDocument", () => {
  it("writes a video node with what the page knows about the video", () => {
    const { rest } = chatTrayFiles(RESOURCES, ["clip"]);

    expect(chatTrayDocument(rest, RESOURCES)).toStrictEqual({
      type: "doc",
      content: [
        {
          type: "video",
          attrs: {
            id: "clip",
            title: "repro.mp4",
            size: 4_200_000,
            type: "video/mp4",
            durationMs: 42_000,
            aspectRatio: "16:9",
          },
        },
      ],
    });
  });

  it("writes a file node per document, with its text preview when it has one", () => {
    const { rest } = chatTrayFiles(RESOURCES, ["report", "notes"]);

    expect(chatTrayDocument(rest, RESOURCES).content).toStrictEqual([
      {
        type: "file",
        attrs: {
          id: "report",
          title: "incident-report.pdf",
          type: "application/pdf",
          size: 48_213,
          preview: null,
        },
      },
      {
        type: "file",
        attrs: {
          id: "notes",
          title: "notes.txt",
          type: "text/plain",
          size: 912,
          preview: "The sweep kicked in at 02:14.",
        },
      },
    ]);
  });

  it("leaves the video's facts empty when the page has no video record", () => {
    const [node] = chatTrayDocument([{ id: "orphan", file: CLIP }], RESOURCES).content ?? [];

    expect(node?.attrs).toMatchObject({ durationMs: null, aspectRatio: null });
  });
});

describe("albumLayout", () => {
  it("names the grid for one to four photos", () => {
    expect([1, 2, 3, 4].map((count) => albumLayout(count).shape)).toStrictEqual([
      "single",
      "pair",
      "trio",
      "quad",
    ]);
  });

  it("shows four tiles and counts the rest on the last one", () => {
    expect(albumLayout(6)).toStrictEqual({ shape: "quad", visible: 4, overflow: 2 });
    expect(albumLayout(4).overflow).toBe(0);
  });
});

describe("a single photo", () => {
  it("keeps its own shape between portrait 3:4 and landscape 16:9", () => {
    expect(singleAspect({ width: 1200, height: 900 })).toBeCloseTo(4 / 3);
    expect(singleAspect({ width: 3000, height: 500 })).toBeCloseTo(16 / 9);
    expect(singleAspect({ width: 500, height: 3000 })).toBeCloseTo(3 / 4);
  });

  it("falls back to 4:3 when the size is unknown", () => {
    expect(singleAspect({})).toBeCloseTo(4 / 3);
    expect(singleAspect({ width: 0, height: 900 })).toBeCloseTo(4 / 3);
  });

  it("is never taller than 20rem or wider than its column", () => {
    expect(singleWidth({ width: 1600, height: 900 })).toBe(`min(100%, calc(20rem * ${16 / 9}))`);
  });
});

describe("albumPicture", () => {
  it("offers AVIF then WebP, narrowest first, and falls back to the widest WebP", () => {
    const picture = albumPicture({ file: PHOTO, resolve });

    expect(picture.sources).toStrictEqual([
      {
        type: "image/avif",
        srcset: `https://api.test${ASSET}/photo?w=640&f=avif 640w, https://api.test${ASSET}/photo?w=1280&f=avif 1280w`,
      },
      {
        type: "image/webp",
        srcset: `https://api.test${ASSET}/photo?w=640&f=webp 640w, https://api.test${ASSET}/photo?w=1280&f=webp 1280w`,
      },
    ]);
    expect(picture.src).toBe(`https://api.test${ASSET}/photo?w=1280&f=webp`);
  });

  it("opens the full image, shown in the page rather than downloaded", () => {
    expect(albumPicture({ file: PHOTO, resolve }).href).toBe(`https://api.test${ASSET}/photo`);
  });

  it("shows the original when the backend made no variants", () => {
    const { variants: _, ...original } = PHOTO;
    const picture = albumPicture({ file: original, resolve });

    expect(picture.sources).toStrictEqual([]);
    expect(picture.src).toBe(picture.href);
  });
});
