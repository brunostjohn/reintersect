import type { AssetsIndexDocument } from "@reintersect/effect/types";
import { describe, expect, it } from "@effect/vitest";
import { Array } from "effect";
import {
  ASSET_PART_TEXT_MAX_BYTES,
  ASSET_PARTS_INDEXED_MAX,
  buildAssetPartDocuments,
  sliceAssetPartText,
} from "./assetPartDocuments";

const REPLY_ASSET: AssetsIndexDocument = {
  authorMemberId: "member-1",
  caption: "",
  commentId: "reply-1",
  commentParentId: "reply-0",
  createdAt: 1_790_000_000,
  embeddingText: "report.pdf.",
  extractedText: "Whole document text",
  fileName: "report.pdf",
  fileSize: 2048,
  id: "file-1",
  kind: "pdf",
  mimeType: "application/pdf",
  ocrText: "",
  orgId: "org-1",
  postId: "post-1",
  sharedWithCircles: [],
  sharedWithMembers: [],
  source: "reply",
  summary: "A report.",
  teamId: "team-1",
  thumbnailUrl: "https://api.example.test/asset/thumb/file-1/token",
};

const AGENT_ASSET: AssetsIndexDocument = {
  authorMemberId: "member-2",
  caption: "",
  conversationId: "conversation-1",
  createdAt: 1_790_000_100,
  embeddingText: "budget.xlsx.",
  extractedText: "",
  fileName: "budget.xlsx",
  fileSize: 4096,
  id: "file-2",
  kind: "spreadsheet",
  mimeType: "application/vnd.openxmlformats-officedocument.spreadsheetml.sheet",
  ocrText: "",
  orgId: "org-1",
  ownerMemberId: "member-2",
  sharedWithCircles: ["team-9"],
  sharedWithMembers: ["member-3"],
  source: "agent_conversation",
};

const page = (index: number, text = `Page ${index + 1} text`) => ({
  index,
  kind: "Page" as const,
  label: `Page ${index + 1}`,
  meta: null,
  text,
});

describe("buildAssetPartDocuments", () => {
  it("copies the file's readership, placement and timestamp onto every part", () => {
    const [document] = buildAssetPartDocuments({ asset: REPLY_ASSET, parts: [page(2)] });

    expect(document).toEqual({
      authorMemberId: "member-1",
      commentId: "reply-1",
      commentParentId: "reply-0",
      createdAt: 1_790_000_000,
      fileName: "report.pdf",
      fileUploadId: "file-1",
      id: "file-1_2",
      index: 2,
      kind: "page",
      label: "Page 3",
      mimeType: "application/pdf",
      number: 3,
      orgId: "org-1",
      postId: "post-1",
      sharedWithCircles: [],
      sharedWithMembers: [],
      source: "reply",
      teamId: "team-1",
      text: "Page 3 text",
    });
  });

  it("carries an agent chat file's owner and shares and maps the part kind", () => {
    const [document] = buildAssetPartDocuments({
      asset: AGENT_ASSET,
      parts: [{ index: 0, kind: "Sheet", label: "Budget", meta: null, text: "Line,Amount" }],
    });

    expect(document).toMatchObject({
      conversationId: "conversation-1",
      kind: "sheet",
      label: "Budget",
      number: 1,
      ownerMemberId: "member-2",
      sharedWithCircles: ["team-9"],
      sharedWithMembers: ["member-3"],
      source: "agent_conversation",
    });
    expect(document).not.toHaveProperty("teamId");
    expect(document).not.toHaveProperty("postId");
  });

  it("carries a transcript segment's start and end times", () => {
    const [document] = buildAssetPartDocuments({
      asset: { ...REPLY_ASSET, fileName: "demo.mp4", kind: "video", mimeType: "video/mp4" },
      parts: [
        {
          index: 1,
          kind: "Segment",
          label: "1:00",
          meta: { startMs: 60_000, endMs: 118_000 },
          text: "[1:00] Next we open the dashboard.",
        },
      ],
    });

    expect(document).toMatchObject({
      endMs: 118_000,
      kind: "segment",
      label: "1:00",
      number: 2,
      startMs: 60_000,
    });
  });

  it("leaves times off parts that are not segments", () => {
    const [document] = buildAssetPartDocuments({
      asset: REPLY_ASSET,
      parts: [{ ...page(0), meta: { startMs: 1, endMs: 2 } }],
    });

    expect(document).not.toHaveProperty("startMs");
    expect(document).not.toHaveProperty("endMs");
  });

  it("indexes only the first parts of a long file in part order", () => {
    const parts = Array.reverse(Array.makeBy(ASSET_PARTS_INDEXED_MAX + 15, page));
    const documents = buildAssetPartDocuments({ asset: REPLY_ASSET, parts });

    expect(documents).toHaveLength(ASSET_PARTS_INDEXED_MAX);
    expect(documents[0]?.number).toBe(1);
    expect(documents.at(-1)?.number).toBe(ASSET_PARTS_INDEXED_MAX);
  });
});

describe("sliceAssetPartText", () => {
  it("keeps text under the cap untouched", () => {
    expect(sliceAssetPartText("line one\nline two")).toBe("line one\nline two");
  });

  it("cuts long text at the last whole line inside the cap", () => {
    const line = "x".repeat(99);
    const text = Array.makeBy(100, () => line).join("\n");
    const sliced = sliceAssetPartText(text);

    expect(new TextEncoder().encode(sliced).byteLength).toBeLessThanOrEqual(
      ASSET_PART_TEXT_MAX_BYTES,
    );
    expect(sliced.endsWith(line)).toBe(true);
    expect(sliced.split("\n")).toHaveLength(Math.floor(ASSET_PART_TEXT_MAX_BYTES / 100));
  });

  it("never splits a multi-byte character when the text has no line breaks", () => {
    const sliced = sliceAssetPartText("é".repeat(ASSET_PART_TEXT_MAX_BYTES));

    expect(new TextEncoder().encode(sliced).byteLength).toBe(ASSET_PART_TEXT_MAX_BYTES);
    expect(sliced).not.toContain("�");
  });
});
