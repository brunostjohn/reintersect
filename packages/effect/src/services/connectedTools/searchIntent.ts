import { Array, Match, Option, pipe, String } from "effect";

export const WEB_SEARCH_SLUG = "COMPOSIO_SEARCH_WEB";

export const FETCH_URL_SLUG = "COMPOSIO_SEARCH_FETCH_URL_CONTENT";

export const NEWS_SEARCH_SLUG = "COMPOSIO_SEARCH_NEWS";

export const IMAGE_SEARCH_SLUG = "COMPOSIO_SEARCH_IMAGE";

export const WEB_SEARCH_TOOLKIT = "composio_search";

export type WebIntent = "fetch" | "news" | "image" | "web";

export interface WebPin {
  readonly intent: WebIntent;
  readonly slugs: ReadonlyArray<string>;
  readonly explicit: boolean;
}

const EXPLICIT_WEB_CUE =
  /\b(web|internet|online|search engines?|websites?|webpages?|landing pages?|news|headlines|articles?|blog posts?|browse|web_search|tavily|exa)\b/;

const CURRENT_INFORMATION_CUE = /\b(current|up-to-date|recent) (information|facts|events)\b/;

const URL_CUE = /\burls?\b|https?:\/\/|<url>|\bweb ?pages?\b|\bwebsites?\b|\blanding pages?\b/;

const FETCH_VERB = /\b(fetch|scrape|read|crawl|extract|open|load|download|retrieve|get)\b/;

const NEWS_CUE = /\bnews\b|\bheadlines\b/;

const IMAGE_CUE = /\b(images?|photos?|pictures?)\b/;

const normalized = (text: string) => text.toLowerCase().replaceAll(/[^a-z0-9<>:/._-]+/g, " ");

const intentOf = (text: string) =>
  Match.value(text).pipe(
    Match.when(
      (value) => IMAGE_CUE.test(value) && EXPLICIT_WEB_CUE.test(value),
      () => Option.some<WebIntent>("image"),
    ),
    Match.when(
      (value) => URL_CUE.test(value) && FETCH_VERB.test(value),
      () => Option.some<WebIntent>("fetch"),
    ),
    Match.when(
      (value) => NEWS_CUE.test(value),
      () => Option.some<WebIntent>("news"),
    ),
    Match.when(
      (value) => EXPLICIT_WEB_CUE.test(value) || CURRENT_INFORMATION_CUE.test(value),
      () => Option.some<WebIntent>("web"),
    ),
    Match.orElse(() => Option.none<WebIntent>()),
  );

const PINS_BY_INTENT: Readonly<Record<WebIntent, ReadonlyArray<string>>> = {
  fetch: [FETCH_URL_SLUG, WEB_SEARCH_SLUG],
  news: [WEB_SEARCH_SLUG, FETCH_URL_SLUG, NEWS_SEARCH_SLUG],
  image: [IMAGE_SEARCH_SLUG, WEB_SEARCH_SLUG, FETCH_URL_SLUG],
  web: [WEB_SEARCH_SLUG, FETCH_URL_SLUG],
};

export const webPinOf = (useCase: string) => {
  const text = normalized(useCase);

  return Option.map(
    intentOf(text),
    (intent): WebPin => ({
      intent,
      slugs: PINS_BY_INTENT[intent],
      explicit: EXPLICIT_WEB_CUE.test(text),
    }),
  );
};

const GENERIC_TOOLKIT_WORDS: ReadonlyArray<string> = [
  "mcp",
  "custom",
  "composio",
  "api",
  "app",
  "search",
];

const MIN_SQUASHED_MATCH = 5;

export const toolkitWordsOf = (toolkit: string, name: Option.Option<string>) =>
  pipe(
    [toolkit, ...Option.toArray(name)],
    Array.flatMap((value) => String.split(value.toLowerCase(), /[^a-z0-9]+/)),
    Array.filter((word) => word.length > 1 && !Array.contains(GENERIC_TOOLKIT_WORDS, word)),
    Array.dedupe,
  );

export interface NamesToolkitOptions {
  readonly text: string;
  readonly toolkit: string;
  readonly name: Option.Option<string>;
}

export const namesToolkit = ({ text, toolkit, name }: NamesToolkitOptions) => {
  const words = String.split(text.toLowerCase(), /[^a-z0-9]+/);
  const squashed = Array.join(words, "");
  const toolkitWords = toolkitWordsOf(toolkit, name);
  const squashedToolkit = toolkit.toLowerCase().replaceAll(/[^a-z0-9]/g, "");

  return (
    Array.some(toolkitWords, (word) => Array.contains(words, word)) ||
    (squashedToolkit.length >= MIN_SQUASHED_MATCH && squashed.includes(squashedToolkit))
  );
};

const TOOLKIT_HINT = /\b(?:toolkit|app)\s*[:=]\s*([a-z0-9_-]+)/gi;

export const hintedToolkits = (knownFields: string) =>
  Array.map(Array.fromIterable(knownFields.matchAll(TOOLKIT_HINT)), (match) =>
    (match[1] ?? "").toLowerCase(),
  );
