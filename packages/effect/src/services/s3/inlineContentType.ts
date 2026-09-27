import { Array, Option, pipe, String } from "effect";

const ACTIVE_CONTENT_MIME_TYPES: ReadonlyArray<string> = [
  "text/html",
  "application/xhtml+xml",
  "image/svg+xml",
  "text/xml",
  "application/xml",
];

export const inlineResponseContentType = (mimeType: string) =>
  pipe(
    String.split(mimeType, ";"),
    Array.headNonEmpty,
    String.trim,
    String.toLowerCase,
    Option.liftPredicate((essence) => Array.contains(ACTIVE_CONTENT_MIME_TYPES, essence)),
    Option.as("text/plain; charset=utf-8"),
    Option.getOrUndefined,
  );
