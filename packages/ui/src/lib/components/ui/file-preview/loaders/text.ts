import type {
  FilePreviewUrls,
  TextFile,
  TextPreview,
  TextPreviewPrefixOptions,
} from "#lib/components/ui/file-preview/types.js";
import { Array, Effect, Match, Option } from "effect";
import {
  SNIFF_BYTES,
  TEXT_MAX_BYTES,
  TEXT_PREVIEW_MAX_BYTES,
  TEXT_PREVIEW_MAX_LINE_CHARS,
  TEXT_PREVIEW_MAX_LINES,
} from "#lib/components/ui/file-preview/limits.js";
import { loadBytes } from "./byteCache.ts";

const BYTE_ORDER_MARK = "\uFEFF";

const BYTE_ORDER_MARK_BYTES = 3;

const sequenceLength = (lead: number) =>
  Match.value(lead).pipe(
    Match.when(
      (byte) => byte >= 0xf0,
      () => 4,
    ),
    Match.when(
      (byte) => byte >= 0xe0,
      () => 3,
    ),
    Match.when(
      (byte) => byte >= 0xc0,
      () => 2,
    ),
    Match.orElse(() => 1),
  );

const completeUtf8Prefix = (bytes: Uint8Array) => {
  const leadIndex = Math.max(bytes.length - 3, 0);
  const trailing = Array.findLast(
    bytes.subarray(leadIndex).entries(),
    ([, byte]) => byte < 0x80 || byte >= 0xc0,
  );

  return Option.match(trailing, {
    onNone: () => bytes,
    onSome: ([offset, lead]) => {
      const start = leadIndex + offset;

      return bytes.length - start < sequenceLength(lead) ? bytes.subarray(0, start) : bytes;
    },
  });
};

export const sniffText = (bytes: Uint8Array) => {
  const prefix = bytes.subarray(0, SNIFF_BYTES);
  if (prefix.includes(0)) return false;

  try {
    new TextDecoder("utf-8", { fatal: true }).decode(completeUtf8Prefix(prefix));
    return true;
  } catch {
    return false;
  }
};

export const decodeText = (bytes: Uint8Array) => {
  const text = new TextDecoder("utf-8").decode(bytes);

  return text.startsWith(BYTE_ORDER_MARK) ? text.slice(1) : text;
};

export const loadTextFile = Effect.fn("filePreview.loadText")(function* (
  urls: FilePreviewUrls,
  size: number,
) {
  yield* Effect.annotateCurrentSpan("file.size", size);

  const { bytes, truncated } = yield* loadBytes(urls, { maxBytes: TEXT_MAX_BYTES, truncate: true });
  const text = decodeText(truncated ? completeUtf8Prefix(bytes) : bytes);

  return { text, truncated, lineCount: text.split("\n").length } satisfies TextFile;
});

const utf8 = new TextEncoder();

const decodeStrict = Option.liftThrowable((bytes: Uint8Array) =>
  new TextDecoder("utf-8", { fatal: true }).decode(bytes),
);

const isHighSurrogate = (unit: number) => unit >= 0xd8_00 && unit <= 0xdb_ff;

const cutToChars = (line: string) => {
  if (line.length <= TEXT_PREVIEW_MAX_LINE_CHARS) return line;

  const end = isHighSurrogate(line.charCodeAt(TEXT_PREVIEW_MAX_LINE_CHARS - 1))
    ? TEXT_PREVIEW_MAX_LINE_CHARS - 1
    : TEXT_PREVIEW_MAX_LINE_CHARS;

  return line.slice(0, end);
};

const cutToBytes = (line: string, maxBytes: number) =>
  line.slice(0, utf8.encodeInto(line, new Uint8Array(maxBytes)).read);

const splitRecords = (text: string) => {
  const records: string[] = [];
  const scan = { start: 0, quoted: false };

  for (const [index, unit] of text.split("").entries()) {
    if (unit === '"') scan.quoted = !scan.quoted;
    if (unit !== "\n" || scan.quoted) continue;

    records.push(text.slice(scan.start, index));
    scan.start = index + 1;
  }

  records.push(text.slice(scan.start));
  return records;
};

interface PreviewSegment {
  segment: string;
  first: boolean;
  partial: boolean;
  delimited: boolean;
}

const previewLine = ({ segment, first, partial, delimited }: PreviewSegment) => {
  const line = first
    ? cutToBytes(cutToChars(segment), TEXT_PREVIEW_MAX_BYTES)
    : cutToChars(segment);
  const cut = partial || line !== segment;

  return {
    line,
    cut,
    bytes: utf8.encode(line).length + (first ? 0 : 1),
    admitted: first || !(cut && (partial || delimited)),
  };
};

interface TakePreviewOptions {
  text: string;
  whole: boolean;
  delimited: boolean;
}

const takePreview = ({ text, whole, delimited }: TakePreviewOptions): TextPreview => {
  const segments = delimited ? splitRecords(text) : text.split("\n");
  const kept: string[] = [];
  const budget = { bytes: 0, cut: false };

  for (const [index, segment] of segments.entries()) {
    const partial = !whole && index === segments.length - 1;
    const { line, cut, bytes, admitted } = previewLine({
      segment,
      first: index === 0,
      partial,
      delimited,
    });

    if (!admitted || kept.length === TEXT_PREVIEW_MAX_LINES) break;
    if (budget.bytes + bytes > TEXT_PREVIEW_MAX_BYTES) break;

    kept.push(line);
    budget.bytes += bytes;
    budget.cut ||= cut;

    if (delimited && cut) break;
  }

  return {
    text: kept.join("\n"),
    complete: whole && !budget.cut && kept.length === segments.length,
  };
};

export const textPreviewPrefix = (bytes: Uint8Array, options: TextPreviewPrefixOptions = {}) => {
  if (!sniffText(bytes)) return Option.none<TextPreview>();

  const head = bytes.subarray(0, TEXT_PREVIEW_MAX_BYTES + BYTE_ORDER_MARK_BYTES);
  const whole = head.length === bytes.length;

  return decodeStrict(whole ? head : completeUtf8Prefix(head)).pipe(
    Option.map((text) => takePreview({ text, whole, delimited: options.delimited ?? false })),
  );
};

export const storedTextPreview = (preview: string | null | undefined, size: number) =>
  Option.fromNullable(preview).pipe(
    Option.map((text): TextPreview => ({ text, complete: utf8.encode(text).length === size })),
    Option.getOrUndefined,
  );
