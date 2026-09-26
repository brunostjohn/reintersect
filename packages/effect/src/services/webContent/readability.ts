import { Readability } from "@mozilla/readability";
import { Array, Effect, Option, pipe, Schema } from "effect";
import { parseHTML } from "linkedom";
import { linkHostname } from "#links/normalize";

export const WEB_PAGE_BODY_MAX_CHARS = 20_000;
export const WEB_PAGE_BODY_MIN_CHARS = 200;
export const WEB_PAGE_TITLE_MAX_CHARS = 512;
export const WEB_PAGE_EXCERPT_MAX_CHARS = 1024;

const EXTRACT_MESSAGE = "Failed to read the main text of the page";
const NOISE_LINE_PATTERN = /^[\s#*>|`~=_+\-•]*$/;

export class WebContentExtractError extends Schema.TaggedError<WebContentExtractError>()(
  "WebContentExtractError",
  {
    message: Schema.String,
  },
) {}

export interface WebPageText {
  readonly text: string;
  readonly title?: string;
  readonly excerpt?: string;
  readonly truncated: boolean;
}

export interface ExtractMainTextOptions {
  readonly html: string;
  readonly url: string;
}

export const collapseWebText = (text: string) =>
  pipe(
    text.replace(/ /g, " ").split(/\r?\n/),
    Array.map((line) => line.replace(/[ \t\f\v]+/g, " ").trim()),
    Array.filter((line) => !NOISE_LINE_PATTERN.test(line)),
    Array.join("\n"),
  );

const presentText = (limit: number) => (value: string | null | undefined) =>
  Option.fromNullable(value).pipe(
    Option.map((text) => text.replace(/\s+/g, " ").trim().slice(0, limit)),
    Option.filter((text) => text.length > 0),
    Option.getOrUndefined,
  );

export const capWebText = (text: string) => ({
  text: text.slice(0, WEB_PAGE_BODY_MAX_CHARS).trimEnd(),
  truncated: text.length > WEB_PAGE_BODY_MAX_CHARS,
});

export const extractMainText = Effect.fn("webContent.extractMainText")(function* ({
  html,
  url,
}: ExtractMainTextOptions) {
  yield* Effect.annotateCurrentSpan({
    host: linkHostname(url),
  });

  const article = yield* Effect.try({
    try: () =>
      new Readability(parseHTML(html).document, {
        charThreshold: WEB_PAGE_BODY_MIN_CHARS,
      }).parse(),
    catch: () => new WebContentExtractError({ message: EXTRACT_MESSAGE }),
  });

  return Option.fromNullable(article).pipe(
    Option.flatMap((parsed) =>
      Option.fromNullable(parsed.textContent).pipe(
        Option.map(collapseWebText),
        Option.filter((text) => text.length >= WEB_PAGE_BODY_MIN_CHARS),
        Option.map(
          (text): WebPageText => ({
            ...capWebText(text),
            title: presentText(WEB_PAGE_TITLE_MAX_CHARS)(parsed.title),
            excerpt: presentText(WEB_PAGE_EXCERPT_MAX_CHARS)(parsed.excerpt),
          }),
        ),
      ),
    ),
  );
});
