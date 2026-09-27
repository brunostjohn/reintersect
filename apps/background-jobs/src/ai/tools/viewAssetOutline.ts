import type { AssetDocument } from "#ai/tools/assetParts";
import { neutralizeSystemMetadataSentinel } from "@reintersect/effect/utils";
import { Array } from "effect";
import { assetPartKind, partNumber } from "#ai/tools/assetParts";
import { utf8Prefix } from "#assets/textCap";

const OUTLINE_ENTRIES_MAX = 400;

const PEEK_MAX_BYTES = 2 * 1024;

const OUTLINE_NOTE =
  "This file is long, so it opens with a summary and an outline. Call ViewAsset again with page and pageEnd, slide, sheet (with rowStart and rowEnd for rows), or section to read the parts you need, or call FindInAsset to locate a passage.";

const SUMMARY_PENDING_NOTE = "Its summary is not ready yet.";

interface OutlineViewOptions {
  readonly document: AssetDocument;
  readonly peek: string;
}

export const outlineView = ({ document, peek }: OutlineViewOptions) => ({
  delivery: "outline" as const,
  ...(document.summaryText.length > 0 && { summary: document.summaryText }),
  ...(document.summaryShort.length > 0 && { shortSummary: document.summaryShort }),
  pageCount: document.pageCount ?? document.parts.length,
  outline: Array.map(Array.take(document.parts, OUTLINE_ENTRIES_MAX), (part) => ({
    kind: assetPartKind(part.kind),
    number: partNumber(part),
    label: part.label,
    chars: part.charCount,
    figureHeavy: part.figureHeavy,
    ocr: part.ocr,
  })),
  peek: neutralizeSystemMetadataSentinel(
    utf8Prefix(new TextEncoder().encode(peek), PEEK_MAX_BYTES),
  ),
  note: document.summaryText.length > 0 ? OUTLINE_NOTE : `${OUTLINE_NOTE} ${SUMMARY_PENDING_NOTE}`,
});
