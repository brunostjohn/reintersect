import { describe, expect, it } from "vitest";
import { documentNode, textParagraphNode } from "#isomorphic/contentBuilders.ts";
import {
  AGENT_BLOCK_BODY_HEIGHT,
  AGENT_BLOCK_GAP,
  DESKTOP_REGIME,
  estimateBlockHeight,
  PHONE_REGIME,
  REFERENCE_BLOCK_HEIGHT,
  takeBlocksWithinHeight,
} from "#isomorphic/contentHeight.ts";

describe("estimateBlockHeight", () => {
  it("sizes a table as a header row, 37px per body row and its frame", () => {
    const row = { type: "tableRow", content: [{ type: "tableCell" }] };

    expect(estimateBlockHeight({ type: "table", content: [row, row, row] }, DESKTOP_REGIME)).toBe(
      44 + 2 * 37 + 8,
    );
    expect(estimateBlockHeight({ type: "table", content: [row] }, PHONE_REGIME)).toBe(52);
    expect(estimateBlockHeight({ type: "table" }, DESKTOP_REGIME)).toBe(52);
  });

  it("reserves a fixed height for a reference block on every regime", () => {
    const block = { type: "referenceBlock", attrs: {} };

    expect(estimateBlockHeight(block, DESKTOP_REGIME)).toBe(REFERENCE_BLOCK_HEIGHT);
    expect(estimateBlockHeight(block, PHONE_REGIME)).toBe(REFERENCE_BLOCK_HEIGHT);
  });

  const webBlock = (url: string, provider = "web") => ({
    type: "referenceBlock",
    attrs: { provider, url },
  });

  it("keeps the card height for web blocks that are not embeds or not from the web", () => {
    const loom = "https://www.loom.com/share/0281766fa2d04bb788eaf19e65135184";

    expect(estimateBlockHeight(webBlock("https://example.com/post"))).toBe(REFERENCE_BLOCK_HEIGHT);
    expect(estimateBlockHeight(webBlock(loom, "github"))).toBe(REFERENCE_BLOCK_HEIGHT);
    expect(estimateBlockHeight({ type: "referenceBlock", attrs: { provider: "web" } })).toBe(
      REFERENCE_BLOCK_HEIGHT,
    );
  });

  it("sizes a landscape video embed at 16:9 across the column plus its margins", () => {
    const youtube = webBlock("https://www.youtube.com/watch?v=dQw4w9WgXcQ");
    const loom = webBlock("https://www.loom.com/share/0281766fa2d04bb788eaf19e65135184");

    expect(estimateBlockHeight(youtube, DESKTOP_REGIME)).toBeCloseTo((862 * 9) / 16 + 24);
    expect(estimateBlockHeight(loom, PHONE_REGIME)).toBeCloseTo((311 * 9) / 16 + 24);
  });

  it("sizes a YouTube Short at 9:16 capped at 520px plus its margins", () => {
    const short = webBlock("https://www.youtube.com/shorts/dQw4w9WgXcQ");

    expect(estimateBlockHeight(short, DESKTOP_REGIME)).toBe(520 + 24);
    expect(estimateBlockHeight(short, { ...PHONE_REGIME, widthPx: 180 })).toBeCloseTo(320 + 24);
  });

  it.each([
    ["https://open.spotify.com/track/4uLU6hMCjMI75M1A2tKUQC", 152],
    ["https://open.spotify.com/playlist/4uLU6hMCjMI75M1A2tKUQC", 352],
    ["https://music.apple.com/us/song/some-slug/1440818840", 175],
    ["https://music.apple.com/us/album/some-slug/1440818839", 450],
  ])("sizes the audio embed %s at its fixed player height plus its margins", (url, height) => {
    expect(estimateBlockHeight(webBlock(url), DESKTOP_REGIME)).toBe(height + 24);
    expect(estimateBlockHeight(webBlock(url), PHONE_REGIME)).toBe(height + 24);
  });

  it.each([
    ["https://x.com/jack/status/1850000000000000000", 420],
    ["https://www.instagram.com/p/C1a2b3c4D5e/", 640],
  ])("sizes the social embed %s at its fixed height plus its margins", (url, height) => {
    expect(estimateBlockHeight(webBlock(url), DESKTOP_REGIME)).toBe(height + 24);
  });

  it.each(["run", "decision", "chat"] as const)(
    "sizes a %s agent block by kind and adds the gap only after another block",
    (kind) => {
      const block = { type: "agentBlock", attrs: { kind, id: "target-1" } };

      expect(estimateBlockHeight(block, DESKTOP_REGIME, { first: true })).toBe(
        AGENT_BLOCK_BODY_HEIGHT[kind],
      );
      expect(estimateBlockHeight(block, PHONE_REGIME)).toBe(
        AGENT_BLOCK_BODY_HEIGHT[kind] + AGENT_BLOCK_GAP,
      );
    },
  );

  it("falls back to the run height for an agent block whose attrs do not decode", () => {
    const block = { type: "agentBlock", attrs: { kind: "memo", id: "" } };

    expect(estimateBlockHeight(block, DESKTOP_REGIME, { first: true })).toBe(
      AGENT_BLOCK_BODY_HEIGHT.run,
    );
  });

  it("grows a paragraph by whole lines as text exceeds the column width", () => {
    const oneLine = estimateBlockHeight(textParagraphNode("short"), DESKTOP_REGIME, {
      first: true,
    });
    const twoLines = estimateBlockHeight(textParagraphNode("x".repeat(200)), DESKTOP_REGIME, {
      first: true,
    });

    expect(twoLines).toBeGreaterThan(oneLine);
    expect(twoLines / oneLine).toBeCloseTo(2, 0);
  });

  it("wraps sooner on a phone than on desktop for the same text", () => {
    const text = textParagraphNode("x".repeat(200));

    expect(estimateBlockHeight(text, PHONE_REGIME, { first: true })).toBeGreaterThan(
      estimateBlockHeight(text, DESKTOP_REGIME, { first: true }),
    );
  });

  it("omits the leading gap only for the first block", () => {
    const first = estimateBlockHeight(textParagraphNode("hi"), DESKTOP_REGIME, { first: true });
    const later = estimateBlockHeight(textParagraphNode("hi"), DESKTOP_REGIME);

    expect(later - first).toBe(12);
  });

  it("scales a code block by line count and clamps very long ones", () => {
    const short = estimateBlockHeight(
      { content: [{ text: "a\nb\nc", type: "text" }], type: "codeBlock" },
      DESKTOP_REGIME,
    );
    const huge = estimateBlockHeight(
      { content: [{ text: "a\n".repeat(500), type: "text" }], type: "codeBlock" },
      DESKTOP_REGIME,
    );

    expect(short).toBeGreaterThan(0);
    expect(huge).toBeLessThanOrEqual(480 + 32);
  });

  it("derives image height from stored dimensions and caps it", () => {
    const wide = estimateBlockHeight(
      { attrs: { height: 675, width: 1200 }, type: "image" },
      DESKTOP_REGIME,
    );
    const tall = estimateBlockHeight(
      { attrs: { height: 4000, width: 400 }, type: "image" },
      DESKTOP_REGIME,
    );

    expect(wide).toBeGreaterThan(0);
    expect(wide).toBeLessThanOrEqual(400);
    expect(tall).toBeLessThanOrEqual(400);
  });

  it("sizes a video by its aspect ratio within the player box plus its transcript row", () => {
    const video = (aspectRatio: string | null) => ({ attrs: { aspectRatio }, type: "video" });

    expect(estimateBlockHeight(video("16:9"), DESKTOP_REGIME)).toBe(720 / (16 / 9) + 36 + 12);
    expect(estimateBlockHeight(video("16:9"), PHONE_REGIME)).toBe(311 / (16 / 9) + 36 + 12);
    expect(estimateBlockHeight(video("9:16"), DESKTOP_REGIME)).toBe(540 + 36 + 12);
    expect(estimateBlockHeight(video(null), DESKTOP_REGIME)).toBe(
      estimateBlockHeight(video("16:9"), DESKTOP_REGIME),
    );
    expect(estimateBlockHeight({ attrs: { aspectRatio: "9:16" }, type: "videoPlaceholder" })).toBe(
      540 + 36 + 12,
    );
  });

  it("caps a video at the regime's video max height when the regime sets one", () => {
    const video = (aspectRatio: string) => ({ attrs: { aspectRatio }, type: "video" });
    const feed = { ...DESKTOP_REGIME, videoMaxHeightPx: 140 };

    expect(estimateBlockHeight(video("16:9"), feed)).toBe(140 + 36 + 12);
    expect(estimateBlockHeight(video("9:16"), feed)).toBe(140 + 36 + 12);
    expect(estimateBlockHeight(video("16:9"), { ...PHONE_REGIME, videoMaxHeightPx: 140 })).toBe(
      140 + 36 + 12,
    );
  });

  it("treats mentions as inline rather than as their own block", () => {
    const withMention = estimateBlockHeight(
      {
        content: [{ attrs: { id: "m1", text: "Someone" }, type: "mention" }],
        type: "paragraph",
      },
      DESKTOP_REGIME,
      { first: true },
    );

    expect(withMention).toBeCloseTo(26.4, 1);
  });

  it("measures a custom emoji like a standard emoji", () => {
    const paragraphWith = (type: string) =>
      estimateBlockHeight(
        { content: [{ attrs: { id: "emoji-1", name: "party" }, type }], type: "paragraph" },
        DESKTOP_REGIME,
        { first: true },
      );

    expect(paragraphWith("customEmoji")).toBe(paragraphWith("emoji"));
  });

  it.each([
    { title: "report.pdf", type: "application/pdf", size: 2048, height: 343 },
    { title: "notes.docx", type: "", size: 2048, height: 343 },
    { title: "budget.xlsx", type: "", size: 2048, height: 343 },
    { title: "deck.pptx", type: "", size: 2048, height: 297 },
    { title: "plan.pages", type: "", size: 2048, height: 343 },
    { title: "main.ts", type: "application/typescript", size: 600, height: 258 },
    { title: "main.ts", type: "application/typescript", size: 20_000, height: 480 },
    { title: "voice.mp3", type: "audio/mpeg", size: 2048, height: 104 },
    { title: "brand.woff2", type: "font/woff2", size: 2048, height: 192 },
    { title: "photo.png", type: "image/png", size: 2048, height: 320 },
    { title: "archive.zip", type: "application/zip", size: 2048, height: 72 },
  ])("estimates a $title file node at $height px", ({ title, type, size, height }) => {
    expect(estimateBlockHeight({ attrs: { size, title, type }, type: "file" })).toBe(height);
  });

  it.each([
    { title: "main.ts", type: "application/typescript", lines: 3, height: 101.2 },
    { title: "main.ts", type: "application/typescript", lines: 20, height: 480 },
    { title: "main.ts", type: "application/typescript", lines: 60, height: 480 },
    { title: "settings", type: "", lines: 5, height: 146 },
  ])(
    "estimates a $title file node with a $lines-line preview at $height px",
    ({ title, type, lines, height }) => {
      const preview = Array.from({ length: lines }, (_, line) => `line ${line}`).join("\n");

      expect(
        estimateBlockHeight({ attrs: { preview, size: 400_000, title, type }, type: "file" }),
      ).toBeCloseTo(height);
    },
  );

  it("keeps the generic card height for an unknown file without a preview", () => {
    expect(estimateBlockHeight({ attrs: { size: 400, title: "settings" }, type: "file" })).toBe(72);
  });
});

describe("takeBlocksWithinHeight", () => {
  it("keeps the block that crosses the budget and drops the rest", () => {
    const content = documentNode([
      textParagraphNode("one"),
      textParagraphNode("two"),
      textParagraphNode("three"),
      textParagraphNode("four"),
    ]);

    const trimmed = takeBlocksWithinHeight(content, 60, DESKTOP_REGIME);

    expect(trimmed?.content?.length).toBeGreaterThan(0);
    expect(trimmed?.content?.length).toBeLessThan(4);
  });

  it("returns the original document when everything fits", () => {
    const content = documentNode([textParagraphNode("one")]);

    expect(takeBlocksWithinHeight(content, 5000, DESKTOP_REGIME)).toBe(content);
  });

  it("overshoots the budget whenever it drops a block, so the clip is never short", () => {
    const documents = [
      documentNode([
        { content: [{ text: "x".repeat(700), type: "text" }], type: "paragraph" },
        { attrs: { height: 675, width: 1200 }, type: "image" },
        textParagraphNode("after"),
      ]),
      documentNode([
        { attrs: { level: 1 }, content: [{ text: "title", type: "text" }], type: "heading" },
        textParagraphNode("x".repeat(250)),
        textParagraphNode("x".repeat(250)),
      ]),
      documentNode(Array.from({ length: 8 }, () => textParagraphNode("x".repeat(90)))),
    ];

    for (const content of documents) {
      const trimmed = takeBlocksWithinHeight(content, 150, DESKTOP_REGIME);
      if (trimmed === content) continue;

      const height = (trimmed?.content ?? []).reduce(
        (total, block, index) =>
          total + estimateBlockHeight(block, DESKTOP_REGIME, { first: index === 0 }),
        0,
      );

      expect(height).toBeGreaterThanOrEqual(150);
    }
  });

  it("still admits a crossing block when the well would look unfinished", () => {
    const content = documentNode([
      textParagraphNode("short"),
      { attrs: { height: 675, width: 1200 }, type: "image" },
    ]);

    const trimmed = takeBlocksWithinHeight(content, 150, DESKTOP_REGIME);

    expect(trimmed?.content?.map((block) => block.type)).toEqual(["paragraph", "image"]);
  });

  it("admits videos in order under a capped video height, clipping the rest like images", () => {
    const video = { attrs: { aspectRatio: "16:9" }, type: "video" };
    const content = documentNode([video, video, video, textParagraphNode("after")]);
    const feed = { ...DESKTOP_REGIME, videoMaxHeightPx: 140 };

    expect(takeBlocksWithinHeight(content, 150, feed)?.content?.map((block) => block.type)).toEqual(
      ["video", "video"],
    );
    expect(
      takeBlocksWithinHeight(content, 150, DESKTOP_REGIME)?.content?.map((block) => block.type),
    ).toEqual(["video"]);
  });

  it("keeps at least one block even when it alone blows the budget", () => {
    const content = documentNode([
      { content: [{ text: "a\n".repeat(200), type: "text" }], type: "codeBlock" },
      textParagraphNode("after"),
    ]);

    const trimmed = takeBlocksWithinHeight(content, 10, DESKTOP_REGIME);

    expect(trimmed?.content).toHaveLength(1);
  });

  it("trims more aggressively on a phone than on desktop", () => {
    const content = documentNode(
      Array.from({ length: 12 }, () => textParagraphNode("x".repeat(120))),
    );

    const phone = takeBlocksWithinHeight(content, 150, PHONE_REGIME)?.content?.length ?? 0;
    const desktop = takeBlocksWithinHeight(content, 150, DESKTOP_REGIME)?.content?.length ?? 0;

    expect(phone).toBeLessThanOrEqual(desktop);
  });

  it("passes through empty or missing content untouched", () => {
    expect(takeBlocksWithinHeight(null, 150)).toBeNull();
    expect(takeBlocksWithinHeight(documentNode([]), 150)?.content).toHaveLength(0);
  });
});
