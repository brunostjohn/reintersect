import type { JSONContent } from "@tiptap/core";
import type { VoiceMemoTextRow } from "#ai/voiceMemoTexts";
import { describe, expect, it } from "@effect/vitest";
import { voiceMemoNode } from "@reintersect/tiptap/isomorphic";
import { contentFacts, referenceKey } from "#circleChat/load/content";

const paragraph = (...content: ReadonlyArray<JSONContent>): JSONContent => ({
  type: "doc",
  content: [{ type: "paragraph", content: [...content] }],
});

describe("referenceKey", () => {
  it("turns a specific pull request or issue into an anchor key", () => {
    expect(
      referenceKey({
        provider: "github",
        identifier: "reintersect/reintersect#2118",
        url: "https://github.com/reintersect/reintersect/pull/2118",
      }),
    ).toBe("github:pr:2118");
    expect(
      referenceKey({
        provider: "Github",
        identifier: "reintersect/reintersect#40",
        url: "https://github.com/reintersect/reintersect/issues/40",
      }),
    ).toBe("github:issue:40");
  });

  it("keys Linear issues, Reintersect conversations and web pages", () => {
    expect(referenceKey({ provider: "linear", identifier: "REI-441", url: "" })).toBe(
      "linear:REI-441",
    );
    expect(referenceKey({ provider: "Reintersect", identifier: "post:post_1", url: "" })).toBe(
      "reintersect:post:post_1",
    );
    expect(
      referenceKey({
        provider: "web",
        identifier: "https://example.com/runbooks/pg17",
        url: "https://example.com/runbooks/pg17",
      }),
    ).toMatch(/^url:https:\/\/example\.com\/runbooks\/pg17/);
  });
});

describe("contentFacts", () => {
  it("renders mentions, keeps member ids and appends reference keys to the text", () => {
    const facts = contentFacts(
      paragraph(
        { type: "mention", attrs: { id: "member-kai", text: "Kai", itemType: "person" } },
        { type: "text", text: " can you review " },
        {
          type: "externalReference",
          attrs: {
            provider: "github",
            identifier: "reintersect/reintersect#2118",
            url: "https://github.com/reintersect/reintersect/pull/2118",
            title: null,
          },
        },
      ),
    );

    expect(facts.mentions).toEqual(["member-kai"]);
    expect(facts.references).toEqual(["github:pr:2118"]);
    expect(facts.text).toBe("@Kai can you review [ref:github:pr:2118]");
  });

  it("leaves a plain message alone", () => {
    expect(contentFacts(paragraph({ type: "text", text: "morning all" }))).toEqual({
      text: "morning all",
      mentions: [],
      references: [],
    });
  });

  it("splices each memo's headline, gist and transcript after the text", () => {
    const memoContent: JSONContent = {
      type: "doc",
      content: [
        { type: "paragraph", content: [{ type: "text", text: "Pricing thoughts" }] },
        voiceMemoNode({
          id: "upload-memo",
          durationMs: 64_000,
          peaks: [],
          mimeType: "audio/webm",
          size: 1,
        }),
      ],
    };
    const memo: VoiceMemoTextRow = {
      fileUploadId: "upload-memo",
      durationMs: 64_000,
      status: "ready",
      summary: {
        version: 1,
        headline: "Pricing floor",
        gist: "The floor stays at forty.",
        topics: [],
        items: [],
      },
      segments: [
        {
          startMs: 2000,
          text: "Forty it is.",
          speaker: { index: 0, resolution: "unknown", person: null },
        },
      ],
    };

    expect(contentFacts(memoContent).text).toBe("Pricing thoughts Voice memo (1:04)");
    expect(contentFacts(memoContent, [memo]).text).toBe(
      [
        "Pricing thoughts Voice memo (1:04)",
        "Pricing floor. The floor stays at forty.",
        "[0:02] Voice 1: Forty it is.",
      ].join("\n"),
    );
    expect(
      contentFacts(memoContent, [{ ...memo, status: "pending", summary: null, segments: [] }]).text,
    ).toBe("Pricing thoughts Voice memo (1:04)");
  });

  it("keeps the spliced text within the message cap", () => {
    const memoContent: JSONContent = {
      type: "doc",
      content: [
        voiceMemoNode({ id: "long", durationMs: 1000, peaks: [], mimeType: "audio/webm", size: 1 }),
      ],
    };
    const memo: VoiceMemoTextRow = {
      fileUploadId: "long",
      durationMs: 1000,
      status: "ready",
      summary: null,
      segments: [
        {
          startMs: 0,
          text: "word ".repeat(10_000),
          speaker: { index: 0, resolution: "unknown", person: null },
        },
      ],
    };

    expect(Array.from(contentFacts(memoContent, [memo]).text)).toHaveLength(40_000);
  });
});
