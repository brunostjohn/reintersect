import type { DocumentKindSchema } from "#assets/documentSummary.prompt";
import type {
  DocumentSummaryInputOptions,
  DocumentSummaryPart,
} from "#jobs/summarizeDocument/types";
import { type FilePreviewKind, filePreviewKind, isDelimitedText } from "@reintersect/effect/types";
import { Array, Order, pipe } from "effect";
import { assetMediaCategory } from "#assets/assetDocument";
import { DOCUMENT_SUMMARY_SAMPLE_MAX_BYTES } from "#assets/documentSummary.prompt";
import { partKind, partMarkerNoun } from "#assets/partKinds";
import { utf8ByteLength, utf8Prefix } from "#assets/textCap";

export const DOCUMENT_SUMMARY_OUTLINE_MAX = 400;
export const DOCUMENT_SUMMARY_FIRST_PART_MAX_BYTES = 3 * 1024;
export const DOCUMENT_SUMMARY_PART_HEAD_MAX_BYTES = 1024;
export const TINY_DOCUMENT_SUMMARY_BYTES = 1024;

const KEY_PART_LABEL = /summary|abstract|conclusion|executive/iu;
const MARKDOWN_EXTENSION = /\.(md|markdown)$/iu;
const CHUNK_SEPARATOR = "\n\n";

const encoder = new TextEncoder();

const SEPARATOR_BYTES = utf8ByteLength(CHUNK_SEPARATOR);

const DOCUMENT_KINDS = {
  pdf: "pdf",
  spreadsheet: "spreadsheet",
  presentation: "presentation",
  document: "document",
  iwork: "pdf",
  text: "text",
  image: "text",
  audio: "text",
  font: "text",
  other: "text",
} as const satisfies Record<FilePreviewKind, typeof DocumentKindSchema.Type>;

export const documentSummaryKind = (
  file: Pick<DocumentSummaryInputOptions, "fileName" | "mimeType">,
) => {
  if (assetMediaCategory(file) === "video") return "video transcript" as const;
  if (isDelimitedText(file)) return "csv" as const;
  if (MARKDOWN_EXTENSION.test(file.fileName)) return "markdown" as const;

  return DOCUMENT_KINDS[filePreviewKind(file)];
};

const headBytes = (text: string, maxBytes: number) => {
  const bytes = encoder.encode(text);

  return bytes.byteLength <= maxBytes ? text : utf8Prefix(bytes, maxBytes);
};

interface SampleChunk {
  readonly index: number;
  readonly text: string;
}

const partChunk = (part: DocumentSummaryPart, maxBytes: number): SampleChunk => {
  const label = part.label.trim().length > 0 ? part.label.trim() : `${part.index + 1}`;

  return {
    index: part.index,
    text: `[${partMarkerNoun(part.kind)} ${label}]\n${headBytes(part.text.trim(), maxBytes)}`,
  };
};

const evenlySpaced = <A>(items: ReadonlyArray<A>, count: number) => {
  if (count <= 0) return [];
  if (count >= items.length) return items;
  if (count === 1) return Array.fromOption(Array.get(items, Math.floor((items.length - 1) / 2)));

  return pipe(
    Array.makeBy(count, (slot) => Math.round((slot * (items.length - 1)) / (count - 1))),
    Array.dedupe,
    Array.filterMap((position) => Array.get(items, position)),
  );
};

const fitWithinSample = (chunks: ReadonlyArray<SampleChunk>) =>
  Array.reduce(chunks, { kept: Array.empty<SampleChunk>(), used: 0 }, ({ kept, used }, chunk) => {
    const cost =
      utf8ByteLength(chunk.text) + (Array.isEmptyReadonlyArray(kept) ? 0 : SEPARATOR_BYTES);

    return used + cost > DOCUMENT_SUMMARY_SAMPLE_MAX_BYTES
      ? { kept, used }
      : { kept: Array.append(kept, chunk), used: used + cost };
  });

const byIndex = Order.mapInput(Order.number, ({ index }: SampleChunk) => index);

export const documentSummarySample = (parts: ReadonlyArray<DocumentSummaryPart>) => {
  const readable = Array.filter(parts, ({ text }) => text.trim().length > 0);

  if (!Array.isNonEmptyReadonlyArray(readable)) return "";

  const first = partChunk(Array.headNonEmpty(readable), DOCUMENT_SUMMARY_FIRST_PART_MAX_BYTES);
  const [others, keys] = Array.partition(Array.tailNonEmpty(readable), ({ label }) =>
    KEY_PART_LABEL.test(label),
  );
  const leading = fitWithinSample([
    first,
    ...Array.map(keys, (part) => partChunk(part, DOCUMENT_SUMMARY_PART_HEAD_MAX_BYTES)),
  ]);
  const heads = Array.map(others, (part) => partChunk(part, DOCUMENT_SUMMARY_PART_HEAD_MAX_BYTES));
  const headBytesTotal = Array.reduce(
    heads,
    0,
    (total, { text }) => total + utf8ByteLength(text) + SEPARATOR_BYTES,
  );
  const slots = Math.floor(
    ((DOCUMENT_SUMMARY_SAMPLE_MAX_BYTES - leading.used) * heads.length) /
      Math.max(headBytesTotal, 1),
  );

  return pipe(
    fitWithinSample([...leading.kept, ...evenlySpaced(heads, slots)]).kept,
    Array.sort(byIndex),
    Array.map(({ text }) => text),
    Array.join(CHUNK_SEPARATOR),
  );
};

export const documentSummaryInput = ({
  fileName,
  mimeType,
  parts,
}: DocumentSummaryInputOptions) => ({
  fileName,
  kind: documentSummaryKind({ fileName, mimeType }),
  outline: pipe(
    parts,
    Array.take(DOCUMENT_SUMMARY_OUTLINE_MAX),
    Array.map((part) => ({
      kind: partKind(part.kind),
      number: part.index + 1,
      label: part.label,
      chars: part.charCount,
    })),
  ),
  sample: documentSummarySample(parts),
});
