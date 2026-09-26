import { describe, expect, it } from "@effect/vitest";
import { Effect, Option } from "effect";
import {
  collapseWebText,
  extractMainText,
  WEB_PAGE_BODY_MAX_CHARS,
} from "#services/webContent/readability";

const URL = "https://example.com/articles/one";

const PARAGRAPH =
  "The team moved the launch to Thursday after the load test showed the queue backing up under peak traffic, and everyone agreed the extra two days were worth it.";

const articlePage = (paragraphs: ReadonlyArray<string>) => `<!doctype html>
<html><head><title>Launch moved | Example</title>
<meta name="description" content="Why the launch moved."></head>
<body>
  <nav><a href="/">Home</a> <a href="/blog">Blog</a> <a href="/about">About</a></nav>
  <article>
    <h1>Launch moved</h1>
    ${paragraphs.map((paragraph) => `<p>${paragraph}</p>`).join("\n    ")}
  </article>
  <footer>Copyright Example</footer>
</body></html>`;

const NAV_ONLY_PAGE = `<!doctype html><html><head><title>Example</title></head><body>
  <nav><ul><li><a href="/">Home</a></li><li><a href="/blog">Blog</a></li><li><a href="/about">About</a></li></ul></nav>
  <footer><a href="/privacy">Privacy</a></footer>
</body></html>`;

describe("extractMainText", () => {
  it.effect("reads the article and leaves the chrome behind", () =>
    Effect.gen(function* () {
      const result = yield* extractMainText({
        html: articlePage([PARAGRAPH, PARAGRAPH, PARAGRAPH]),
        url: URL,
      });

      const article = Option.getOrThrow(result);

      expect(article.text).toContain("moved the launch to Thursday");
      expect(article.text).not.toContain("About");
      expect(article.text).not.toContain("Copyright");
      expect(article.title).toContain("Launch moved");
      expect(article.excerpt).toBe("Why the launch moved.");
      expect(article.truncated).toBe(false);
    }),
  );

  it.effect("finds nothing on a page of navigation", () =>
    Effect.gen(function* () {
      const result = yield* extractMainText({ html: NAV_ONLY_PAGE, url: URL });

      expect(Option.isNone(result)).toBe(true);
    }),
  );

  it.effect("caps a long article and says so", () =>
    Effect.gen(function* () {
      const result = yield* extractMainText({
        html: articlePage(Array.from({ length: 200 }, () => PARAGRAPH)),
        url: URL,
      });

      const article = Option.getOrThrow(result);

      expect(article.text.length).toBeLessThanOrEqual(WEB_PAGE_BODY_MAX_CHARS);
      expect(article.truncated).toBe(true);
    }),
  );
});

describe("collapseWebText", () => {
  it("collapses whitespace and drops noise lines", () => {
    expect(collapseWebText("  One  two  \n\n   \n***\n| --- |\n  three\tfour ")).toBe(
      "One two\nthree four",
    );
  });
});
