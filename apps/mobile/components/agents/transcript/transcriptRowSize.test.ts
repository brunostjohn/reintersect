/// <reference types="jest" />
// biome-ignore-all lint/correctness/noUndeclaredVariables: Jest provides its globals in this test environment.

import type { TurnSegment } from "@/lib/agents/types";
import type { SizedEvent, SizedTurnView } from "./transcriptRowSize";
import type { RowSpacing, TranscriptRow } from "./transcriptRows";
import { rememberMermaid } from "@/components/agents/markdown/mermaidCache";
import { TRANSCRIPT_SIZE } from "./transcriptLayout";
import { transcriptRowSize } from "./transcriptRowSize";

type Row = TranscriptRow<SizedEvent, SizedTurnView>;

const PHONE = 390;
const LINE = TRANSCRIPT_SIZE.readingLine;
const GAP = TRANSCRIPT_SIZE.blockGap;

const settledView: SizedTurnView = { working: false, message: { id: "m-1" }, attachments: [] };

const segment = (kind: TurnSegment["kind"], patch: Partial<TurnSegment> = {}): TurnSegment => ({
  key: `${kind}-0`,
  id: `${kind}-0`,
  anchor: 0,
  kind,
  complete: true,
  part: null,
  persisted: true,
  itemCount: 0,
  items: [],
  ...patch,
});

const textRow = (text: string, spacing: RowSpacing = "none"): Row => ({
  kind: "segment",
  key: `reply/${text.length}`,
  entryKey: "reply",
  spacing,
  view: settledView,
  segment: segment("text", { part: { type: "text", text } }),
  leads: true,
});

const sizeOf = (row: Row, chainOpen = false, readOnly = false) =>
  transcriptRowSize({ row, width: PHONE, readOnly, chainOpen: () => chainOpen });

describe("transcriptRowSize", () => {
  it("sizes reading prose by wrapped lines and block gaps", () => {
    expect(sizeOf(textRow("Short reply."))).toBe(LINE);
    expect(sizeOf(textRow("First paragraph.\n\nSecond paragraph."))).toBe(2 * LINE + GAP);
    expect(sizeOf(textRow("x".repeat(100)))).toBe(3 * LINE);
  });

  it("adds the row's top spacing", () => {
    expect(sizeOf(textRow("Short reply.", "entry"))).toBe(24 + LINE);
    expect(sizeOf(textRow("Short reply.", "inner"))).toBe(8 + LINE);
  });

  it("sizes fenced code from its line count and headings with their margin", () => {
    expect(sizeOf(textRow("```ts\nconst a = 1;\nconst b = 2;\n```"))).toBe(
      TRANSCRIPT_SIZE.codeChrome + 2 * TRANSCRIPT_SIZE.codeLine,
    );
    expect(sizeOf(textRow("# Plan\nBody line."))).toBe(TRANSCRIPT_SIZE.headingLine + GAP + LINE);
    expect(sizeOf(textRow("Intro.\n\n## Next"))).toBe(
      LINE + GAP + TRANSCRIPT_SIZE.headingMargin + TRANSCRIPT_SIZE.headingLine,
    );
  });

  it("treats an unclosed fence as code so streaming rows stay sized", () => {
    expect(sizeOf(textRow("```ts\nconst a = 1;"))).toBe(
      TRANSCRIPT_SIZE.codeChrome + TRANSCRIPT_SIZE.codeLine,
    );
  });

  it("uses the rendered Mermaid height when the cache has it", () => {
    const placeholder = TRANSCRIPT_SIZE.mermaidPlaceholder + TRANSCRIPT_SIZE.mermaidChrome;

    expect(sizeOf(textRow("```mermaid\ngraph TD\nA-->C\n```"))).toBe(placeholder);

    rememberMermaid({ code: "graph TD\nA-->B", scheme: "dark", svg: "<svg/>", height: 300 });

    expect(sizeOf(textRow("```mermaid\ngraph TD\nA-->B\n```"))).toBe(
      300 + TRANSCRIPT_SIZE.mermaidChrome,
    );
  });

  it("sizes a gap row as the edge slot plus its spacing", () => {
    const gap = (spacing: RowSpacing): Row => ({
      kind: "gap",
      key: "reply/gap",
      entryKey: "reply",
      spacing,
    });

    expect(sizeOf(gap("entry"))).toBe(24 + 44);
    expect(sizeOf(gap("none"))).toBe(44);
  });

  it("opens a chain to its item count only when its disclosure is open", () => {
    const chain: Row = {
      kind: "segment",
      key: "reply/chain-0",
      entryKey: "reply",
      spacing: "none",
      view: settledView,
      segment: segment("chain", { itemCount: 3 }),
      leads: true,
    };

    expect(sizeOf(chain)).toBe(TRANSCRIPT_SIZE.chainHeader);
    expect(sizeOf(chain, true)).toBe(
      TRANSCRIPT_SIZE.chainHeader +
        TRANSCRIPT_SIZE.chainPadding +
        3 * TRANSCRIPT_SIZE.chainItem +
        2 * TRANSCRIPT_SIZE.chainItemGap,
    );
  });

  it("gives a finished turn its action row and a read-only or working turn none", () => {
    const end = (view: SizedTurnView): Row => ({
      kind: "turnEnd",
      key: "reply/end",
      entryKey: "reply",
      spacing: "none",
      view,
    });

    expect(sizeOf(end(settledView))).toBe(TRANSCRIPT_SIZE.actions);
    expect(sizeOf(end(settledView), false, true)).toBe(0);
    expect(sizeOf(end({ ...settledView, working: true }))).toBe(0);
  });

  it("sizes a user bubble from its paragraphs and a system row as a quiet line", () => {
    const event = (userMessage: SizedEvent["userMessage"]): Row => ({
      kind: "event",
      key: "ask",
      entryKey: "ask",
      spacing: "none",
      event: { id: "ask", userMessage },
      next: undefined,
    });
    const content = {
      type: "doc",
      content: [
        { type: "paragraph", content: [{ type: "text", text: "Hi" }] },
        { type: "paragraph", content: [{ type: "text", text: "Two lines here" }] },
      ],
    };

    expect(sizeOf(event({ id: "user-1", content }))).toBe(
      TRANSCRIPT_SIZE.bubblePadY + 2 * TRANSCRIPT_SIZE.bubbleLine,
    );
    expect(sizeOf(event(null))).toBe(TRANSCRIPT_SIZE.system);
  });
});
