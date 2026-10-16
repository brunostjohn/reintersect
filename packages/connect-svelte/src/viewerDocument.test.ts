import { describe, expect, it } from "vitest";
import { viewerDocument } from "./viewerDocument";

const SHOWN: ReadonlyArray<string> = ["img_1", "pdf_1", "vid_1"];

const hasFile = (id: string) => SHOWN.includes(id);

const paragraph = (...content: ReadonlyArray<Record<string, unknown>>) => ({
  type: "paragraph",
  content,
});

const render = (...content: ReadonlyArray<Record<string, unknown>>) =>
  viewerDocument({ content: { type: "doc", content }, hasFile });

describe("viewerDocument", () => {
  it("keeps media whose file the page carries and drops the rest", () => {
    const result = render(
      { type: "image", attrs: { id: "img_1", src: "img_1", title: "trace.png" } },
      { type: "image", attrs: { id: "img_gone", src: "img_gone", title: "gone.png" } },
      { type: "image", attrs: { id: null, src: "https://media.klipy.com/cat.gif" } },
      { type: "file", attrs: { id: "pdf_1", title: "report.pdf" } },
      { type: "video", attrs: { id: "vid_gone", title: "repro.mp4" } },
      {
        type: "bulletList",
        content: [{ type: "listItem", content: [{ type: "video", attrs: { id: "vid_1" } }] }],
      },
    );

    expect(result.content).toEqual([
      { type: "image", attrs: { id: "img_1", src: "img_1", title: "trace.png" } },
      { type: "image", attrs: { id: null, src: "https://media.klipy.com/cat.gif" } },
      { type: "file", attrs: { id: "pdf_1", title: "report.pdf" } },
      {
        type: "bulletList",
        content: [{ type: "listItem", content: [{ type: "video", attrs: { id: "vid_1" } }] }],
      },
    ]);
  });

  it("keeps mention, quote and custom emoji nodes for their node views", () => {
    const mention = {
      type: "mention",
      attrs: { id: "member_1", text: "Mara", itemType: "person" },
    };
    const emoji = { type: "customEmoji", attrs: { id: "emoji_1", name: "shipit" } };
    const quote = {
      type: "quote",
      attrs: { source: { kind: "reply", id: "reply_1" }, anchor: { exact: "ship", prefix: "" } },
      content: [paragraph({ type: "text", text: "ship it" }, emoji)],
    };

    expect(render(paragraph(mention), quote).content).toEqual([paragraph(mention), quote]);
  });

  it("leaves reference nodes as the server sent them", () => {
    const reference = {
      provider: "reintersect",
      identifier: "post:post_shared",
      url: "https://app.example.com/connect/conn_1/key_1/c/post_shared",
      title: "Upgrade window",
    };

    expect(
      render(paragraph({ type: "externalReference", attrs: reference }), {
        type: "referenceBlock",
        attrs: reference,
      }).content,
    ).toEqual([
      paragraph({ type: "externalReference", attrs: reference }),
      { type: "referenceBlock", attrs: reference },
    ]);
  });

  it("keeps integration blocks for their node views", () => {
    const block = {
      type: "integrationBlock",
      attrs: {
        blockId: "block_1",
        appId: "app_1",
        blockType: "deploy",
        title: "Deploy web",
        summary: "Ships main to production.",
      },
    };

    expect(render(block, paragraph({ type: "text", text: "Done." })).content).toEqual([
      block,
      paragraph({ type: "text", text: "Done." }),
    ]);
  });

  it("leaves agent blocks out at any depth", () => {
    const done = paragraph({ type: "text", text: "Done." });

    expect(
      render(
        { type: "agentBlock", attrs: { kind: "run", id: "run_1" } },
        { type: "blockquote", content: [{ type: "agentBlock", attrs: { kind: "run" } }, done] },
      ).content,
    ).toEqual([{ type: "blockquote", content: [done] }]);
  });

  it("falls back to an empty document for a malformed body", () => {
    expect(viewerDocument({ content: null, hasFile })).toEqual({
      type: "doc",
      content: [],
    });
  });
});
