import type { JSONMark, RenderableJSONContent } from "./types";

const NO_BREAK_SPACE = "\u00A0";
const TRAILING_WORD = /\S*$/u;
const INNER_SPACE = /\S\s+\S/u;
const LINE_BREAK = /[\n\r\u2028\u2029]/u;
const LINE_BREAK_NODE = "hardBreak";
const VERBATIM_MARKS: ReadonlySet<string> = new Set(["code", "link"]);

interface WordGap {
  node: RenderableJSONContent;
  start: number;
  end: number;
}

type GapScan =
  | { kind: "scanning"; inWord: boolean }
  | { kind: "found"; gap: WordGap }
  | { kind: "none" };

const isVerbatim = (node: RenderableJSONContent) =>
  node.marks?.some((mark: JSONMark) => VERBATIM_MARKS.has(mark.type)) ?? false;

const scanText = (node: RenderableJSONContent, inWord: boolean): GapScan => {
  const text = node.text ?? "";
  const kept = inWord ? text : text.trimEnd();
  const wordStart = kept.search(TRAILING_WORD);
  const before = kept.slice(0, wordStart);
  if (before === "") return { kind: "scanning", inWord: inWord || kept !== "" };
  const start = before.trimEnd().length;
  if (isVerbatim(node) || LINE_BREAK.test(before.slice(start))) return { kind: "none" };
  return { kind: "found", gap: { node, start, end: wordStart } };
};

const scanNode = (scan: GapScan, node: RenderableJSONContent): GapScan => {
  if (scan.kind !== "scanning") return scan;
  if (node.type === LINE_BREAK_NODE) return { kind: "none" };
  if (node.type !== "text") return { kind: "scanning", inWord: true };
  return scanText(node, scan.inWord);
};

const paragraphEndGap = (paragraph: RenderableJSONContent | undefined) => {
  if (paragraph?.type !== "paragraph") return undefined;
  const scan = (paragraph.content ?? []).reduceRight<GapScan>(scanNode, {
    kind: "scanning",
    inWord: false,
  });
  return scan.kind === "found" ? scan.gap : undefined;
};

export interface ParagraphEndOptions {
  node: RenderableJSONContent;
  parent: RenderableJSONContent | undefined;
  text: string;
}

export const keepParagraphEndTogether = ({ node, parent, text }: ParagraphEndOptions) => {
  const gap = paragraphEndGap(parent);
  if (gap?.node !== node) return text;
  const shift = (node.text ?? "").length - text.length;
  const start = gap.start - shift;
  if (start < 0) return text;
  return `${text.slice(0, start)}${NO_BREAK_SPACE}${text.slice(gap.end - shift)}`;
};

export const endsInOrphan = (lines: readonly string[]) => {
  const last = lines.at(-1)?.trim() ?? "";
  return lines.length > 1 && last !== "" && !INNER_SPACE.test(last);
};

export const paragraphTextKey = (paragraph: RenderableJSONContent) =>
  (paragraph.content ?? []).map((node) => node.text ?? node.type).join("");
