import type { CircleChatFileRow } from "@reintersect/zero";
import type { FileSource } from "./filesModel";
import { describe, expect, expectTypeOf, it } from "vitest";
import { memberRow } from "$lib/story/chatPlayground/chatRowFixtures";
import {
  fileItem,
  filesQueryType,
  filesSearchTerm,
  filesTypeFrom,
  fileType,
  tileAspect,
  withFilesType,
} from "./filesModel";

const CONTEXT = { viewerId: "member-theo", teamSlug: "launch" };

const AT = Date.parse("2026-10-05T09:00:00.000Z");

const file = (overrides: Partial<FileSource> = {}): FileSource => ({
  id: "file-1",
  fileName: "launch-plan.pdf",
  mimeType: "application/pdf",
  fileSize: 2_300_000,
  objectUrl: "uploads/launch-plan.pdf",
  width: null,
  height: null,
  blurhash: null,
  pageCount: 4,
  renderedPageCount: 0,
  imageAnimated: null,
  createdAt: AT,
  memberId: "member-ada",
  member: memberRow({ id: "ada", name: "Ada Okafor", kind: "member" }),
  comment: { id: "comment-1", postId: "post-pricing" },
  ...overrides,
});

describe("file sources", () => {
  it("accepts the files query rows", () => {
    expectTypeOf<CircleChatFileRow>().toMatchTypeOf<FileSource>();
  });
});

describe("fileItem", () => {
  it("names who shared it, when, and the conversation it's in", () => {
    expect(fileItem(file(), CONTEXT)).toMatchObject({
      id: "file-1",
      type: "pdf",
      sharedAt: AT,
      sharedBy: { actorId: "member-ada", name: "Ada Okafor", isViewer: false },
      place: { kind: "conversation", postId: "post-pricing", title: null },
    });
  });

  it("uses the conversation title when the row carries the card", () => {
    const item = fileItem(
      file({
        comment: {
          id: "comment-1",
          postId: "post-pricing",
          post: { card: { titleText: "Pricing page", titleSource: "person" } },
        },
      }),
      CONTEXT,
    );

    expect(item.place).toEqual({
      kind: "conversation",
      postId: "post-pricing",
      title: "Pricing page",
      titleSource: "person",
    });
  });

  it("points an unfiled message's file at the chat", () => {
    expect(fileItem(file({ comment: { id: "comment-2", postId: null } }), CONTEXT).place).toEqual({
      kind: "chat",
      messageId: "comment-2",
    });
    expect(fileItem(file({ comment: null }), CONTEXT).place).toBeNull();
  });

  it("sorts files into the types people look for", () => {
    const typeOf = (fileName: string, mimeType: string) => fileType({ fileName, mimeType });

    expect(typeOf("hero.png", "image/png")).toBe("media");
    expect(typeOf("demo.mp4", "video/mp4")).toBe("media");
    expect(typeOf("launch-plan.pdf", "application/pdf")).toBe("pdf");
    expect(typeOf("notes.txt", "text/plain")).toBe("doc");
    expect(
      typeOf("dpa.docx", "application/vnd.openxmlformats-officedocument.wordprocessingml.document"),
    ).toBe("doc");
    expect(typeOf("signups.csv", "text/csv")).toBe("sheet");
    expect(typeOf("all-hands.pptx", "application/octet-stream")).toBe("slides");
    expect(typeOf("press-kit.zip", "application/zip")).toBe("other");
  });

  it("reads a document's excerpt from its message", () => {
    const content = {
      type: "doc",
      content: [
        { type: "file", attrs: { id: "file-1", preview: "  We built Reintersect because…  " } },
      ],
    };
    const item = fileItem(
      file({ mimeType: "text/plain", comment: { id: "comment-1", postId: null, content } }),
      CONTEXT,
    );

    expect(item.excerpt).toBe("We built Reintersect because…");
  });

  it("marks an unfinished upload as not downloadable", () => {
    expect(fileItem(file({ objectUrl: "unfinished/abc" }), CONTEXT).view.downloadable).toBe(false);
  });
});

describe("tileAspect", () => {
  it("clamps extreme shapes and falls back when the size is unknown", () => {
    expect(tileAspect({ width: 1600, height: 900 })).toBeCloseTo(16 / 9);
    expect(tileAspect({ width: 4000, height: 500 })).toBe(2.2);
    expect(tileAspect({ width: 300, height: 1200 })).toBe(0.6);
    expect(tileAspect({ width: undefined, height: undefined })).toBeCloseTo(4 / 3);
  });
});

describe("files type", () => {
  it("defaults to all and reads a type from the URL", () => {
    expect(filesTypeFrom(new URLSearchParams())).toBe("all");
    expect(filesTypeFrom(new URLSearchParams("type=pdf"))).toBe("pdf");
    expect(filesTypeFrom(new URLSearchParams("type=nope"))).toBe("all");
  });

  it("writes the type and keeps the open pane", () => {
    const url = new URL("https://app.test/circles/launch/files?c=post-1");

    expect(withFilesType(url, "media").search).toBe("?c=post-1&type=media");
    expect(withFilesType(new URL(`${url}&type=media`), "all").search).toBe("?c=post-1");
  });

  it("asks the server for one type, or everything", () => {
    expect(filesQueryType("all")).toBeUndefined();
    expect(filesQueryType("media")).toBe("media");
    expect(filesQueryType("pdf")).toBe("pdf");
    expect(filesQueryType("other")).toBe("other");
  });
});

describe("filesSearchTerm", () => {
  it("trims the search and leaves a blank one out of the query", () => {
    expect(filesSearchTerm("  pricing ")).toBe("pricing");
    expect(filesSearchTerm("   ")).toBeUndefined();
    expect(filesSearchTerm(`${"a".repeat(120)} `)).toHaveLength(100);
  });
});
