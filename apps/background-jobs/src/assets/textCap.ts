import type { DerivedPart } from "#assets/types";
import { Array, pipe } from "effect";
import { PART_TEXT_MAX_BYTES, PARTS_MAX, PARTS_TOTAL_MAX_BYTES } from "#assets/limits";

export const EXTRACTED_TEXT_MAX_BYTES = 50 * 1024;

export const TRUNCATION_MARKER = "[truncated]";

const encoder = new TextEncoder();
const decoder = new TextDecoder();

const TRUNCATION_SUFFIX = `\n${TRUNCATION_MARKER}`;

const TRUNCATION_SUFFIX_BYTES = encoder.encode(TRUNCATION_SUFFIX).byteLength;

export const utf8ByteLength = (text: string) => encoder.encode(text).byteLength;

export const utf8Prefix = (bytes: Uint8Array, maxBytes: number) =>
  decoder.decode(bytes.subarray(0, maxBytes)).replace(/�+$/u, "");

const capUtf8Text = (text: string, maxBytes: number) => {
  const encoded = encoder.encode(text);
  if (encoded.byteLength <= maxBytes) return text;

  const head = utf8Prefix(encoded, maxBytes - TRUNCATION_SUFFIX_BYTES);
  const lineEnd = head.lastIndexOf("\n");
  const kept = lineEnd > 0 ? head.slice(0, lineEnd) : head;

  return `${kept}${TRUNCATION_SUFFIX}`;
};

export const capExtractedText = (text: string) => capUtf8Text(text, EXTRACTED_TEXT_MAX_BYTES);

export const capPartText = (text: string) => capUtf8Text(text, PART_TEXT_MAX_BYTES);

export const capParts = (parts: ReadonlyArray<DerivedPart>) => {
  const kept = Array.take(parts, PARTS_MAX);
  const runningBytes = pipe(
    Array.scan(kept, 0, (total, part) => total + utf8ByteLength(part.text)),
    Array.drop(1),
  );

  return pipe(
    Array.zip(kept, runningBytes),
    Array.takeWhile(([, total]) => total <= PARTS_TOTAL_MAX_BYTES),
    Array.map(([part]) => part),
  );
};
