import { Option } from "effect";
import { isLongText, LONG_TEXT_ATTACHMENT_MIN_CHARS } from "./chatUploadNodes";

export type TextChange =
  | { readonly kind: "seed" }
  | { readonly kind: "typed" }
  | { readonly kind: "pasted"; readonly text: string };

const indexes = (length: number) => Array.from({ length }, (_, index) => index);

const matchingRun = (length: number, same: (offset: number) => boolean) => {
  const mismatch = indexes(length).findIndex((offset) => !same(offset));

  return mismatch < 0 ? length : mismatch;
};

export const insertedText = (previous: string, next: string) => {
  const limit = Math.min(previous.length, next.length);
  const prefix = matchingRun(limit, (offset) => previous[offset] === next[offset]);
  const suffix = matchingRun(
    limit - prefix,
    (offset) => previous[previous.length - 1 - offset] === next[next.length - 1 - offset],
  );

  return next.slice(prefix, next.length - suffix);
};

export const longPaste = (previous: string, next: string) =>
  next.length - previous.length < LONG_TEXT_ATTACHMENT_MIN_CHARS
    ? Option.none()
    : Option.liftPredicate(insertedText(previous, next), isLongText);

export const textChange = (baseline: string | null, next: string): TextChange => {
  if (baseline === null) return { kind: "seed" };

  return Option.match(longPaste(baseline, next), {
    onNone: () => ({ kind: "typed" }),
    onSome: (text) => ({ kind: "pasted", text }),
  });
};
