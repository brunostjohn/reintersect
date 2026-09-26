import { describe, expect, it } from "@effect/vitest";
import { Cause, ConfigProvider, Effect, Exit, Option } from "effect";
import { Firecrawl, makeFirecrawl, markdownToText } from "#services/webContent/firecrawl";

const DOCUMENT = {
  markdown: "# A page",
  metadata: {
    title: "A page",
    description: "About the page",
    ogImage: "https://cdn.example.com/one.png",
    url: "https://example.com/a",
    statusCode: 200,
    cacheState: "miss",
  },
};

class SdkError extends Error {
  readonly status: number;

  constructor(message: string, status: number) {
    super(message);
    this.status = status;
  }
}

const scrapingWith = (scrape: () => Promise<unknown>) => makeFirecrawl({ scrape });

const failureOf = <A, E>(exit: Exit.Exit<A, E>) =>
  Exit.isFailure(exit) ? Option.getOrUndefined(Cause.failureOption(exit.cause)) : undefined;

describe("makeFirecrawl", () => {
  it.effect("decodes the document the SDK answers with", () =>
    Effect.gen(function* () {
      const result = yield* scrapingWith(() => Promise.resolve(DOCUMENT)).scrapeMarkdown(
        "https://example.com/a",
      );

      expect(result).toStrictEqual({
        markdown: "# A page",
        title: "A page",
        description: "About the page",
        ogImage: "https://cdn.example.com/one.png",
        sourceUrl: "https://example.com/a",
        statusCode: 200,
      });
    }),
  );

  it.effect("marks a rate limited scrape as retryable", () =>
    Effect.gen(function* () {
      const exit = yield* scrapingWith(() => Promise.reject(new SdkError("slow down", 429)))
        .scrapeMarkdown("https://example.com/a")
        .pipe(Effect.exit);

      expect(failureOf(exit)).toMatchObject({
        _tag: "FirecrawlError",
        retryable: true,
        cause: { _tag: "FirecrawlScrapeCause", status: 429 },
      });
    }),
  );

  it.effect("marks a rejected scrape as final", () =>
    Effect.gen(function* () {
      const exit = yield* scrapingWith(() => Promise.reject(new SdkError("bad url", 400)))
        .scrapeMarkdown("https://example.com/a")
        .pipe(Effect.exit);

      expect(failureOf(exit)).toMatchObject({
        _tag: "FirecrawlError",
        retryable: false,
        cause: { _tag: "FirecrawlScrapeCause", status: 400 },
      });
    }),
  );

  it.effect("marks a statusless throw as final", () =>
    Effect.gen(function* () {
      const exit = yield* scrapingWith(() => Promise.reject(new Error("socket closed")))
        .scrapeMarkdown("https://example.com/a")
        .pipe(Effect.exit);

      expect(failureOf(exit)).toMatchObject({
        _tag: "FirecrawlError",
        retryable: false,
        cause: { _tag: "FirecrawlScrapeCause", status: undefined },
      });
    }),
  );

  it.effect("rejects a document without markdown", () =>
    Effect.gen(function* () {
      const exit = yield* scrapingWith(() => Promise.resolve({ metadata: { title: "A page" } }))
        .scrapeMarkdown("https://example.com/a")
        .pipe(Effect.exit);

      expect(failureOf(exit)).toMatchObject({
        _tag: "FirecrawlError",
        retryable: false,
        cause: { _tag: "FirecrawlDecodeCause" },
      });
    }),
  );
});

describe("Firecrawl", () => {
  it.effect(
    "builds without a key and refuses every scrape",
    Effect.fn(
      function* () {
        const firecrawl = yield* Firecrawl;

        const exit = yield* firecrawl.scrapeMarkdown("https://example.com/a").pipe(Effect.exit);

        expect(failureOf(exit)).toMatchObject({
          _tag: "FirecrawlError",
          retryable: false,
          cause: { _tag: "FirecrawlNotConfiguredCause" },
        });
      },
      Effect.provide(Firecrawl.Default),
      Effect.withConfigProvider(ConfigProvider.fromMap(new Map())),
    ),
  );
});

describe("markdownToText", () => {
  it("keeps the words and drops the markup", () => {
    expect(
      markdownToText(
        [
          "# A **bold** title #",
          "",
          "![cover](https://cdn.example.com/cover.png)",
          "Read [the docs](https://example.com/docs) and _this_ or *that* with `code`.",
          "> A quoted ~~old~~ line",
          "- first item",
          "2. second item",
          "---",
          "```ts",
          "const snake_case_name = 1;",
          "```",
          "[ref]: https://example.com/ref",
        ].join("\n"),
      ),
    ).toBe(
      [
        "A bold title",
        "Read the docs and this or that with code.",
        "A quoted old line",
        "first item",
        "second item",
        "const snake_case_name = 1;",
      ].join("\n"),
    );
  });
});
