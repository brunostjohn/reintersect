import { describe, expect, it } from "@effect/vitest";
import {
  LINK_META_DESCRIPTION_MAX_LENGTH,
  LINK_META_TITLE_MAX_LENGTH,
  parseHtmlMeta,
} from "#services/linkFetch/htmlMeta";

const FINAL_URL = "https://example.com/articles/one";

const page = (head: string, body = "") =>
  `<!doctype html><html lang="en-GB"><head>${head}</head><body>${body}</body></html>`;

describe("parseHtmlMeta", () => {
  it("prefers open graph over twitter and the document title", () => {
    const meta = parseHtmlMeta(
      page(
        `<title>Document title</title>
         <meta property="og:title" content="Open graph title" />
         <meta name="twitter:title" content="Twitter title" />
         <meta property="og:description" content="Open graph description" />
         <meta name="description" content="Plain description" />
         <meta property="og:site_name" content="Example" />`,
      ),
      FINAL_URL,
    );

    expect(meta).toStrictEqual({
      title: "Open graph title",
      description: "Open graph description",
      siteName: "Example",
      imageUrl: undefined,
      video: null,
      lang: "en-GB",
      canonicalUrl: undefined,
      ogType: undefined,
      publishedAt: undefined,
      modifiedAt: undefined,
      author: undefined,
      iconCandidates: [],
    });
  });

  it("falls back through twitter to the document title", () => {
    expect(
      parseHtmlMeta(
        page(`<title>Document title</title><meta name="twitter:title" content="Twitter title">`),
        FINAL_URL,
      ).title,
    ).toBe("Twitter title");
    expect(parseHtmlMeta(page("<title>Document title</title>"), FINAL_URL).title).toBe(
      "Document title",
    );
  });

  it("falls back through twitter to the plain description", () => {
    expect(
      parseHtmlMeta(
        page(
          `<meta name="twitter:description" content="Twitter"><meta name="description" content="Plain">`,
        ),
        FINAL_URL,
      ).description,
    ).toBe("Twitter");
    expect(
      parseHtmlMeta(page(`<meta name="description" content="Plain">`), FINAL_URL).description,
    ).toBe("Plain");
  });

  it("reads property and name attributes whatever their case", () => {
    const meta = parseHtmlMeta(
      page(`<meta PROPERTY="OG:Title" CONTENT="Shouty"><META Name="Description" Content="Quiet">`),
      FINAL_URL,
    );

    expect(meta).toMatchObject({ title: "Shouty", description: "Quiet" });
  });

  it("resolves a relative image against the final URL", () => {
    expect(
      parseHtmlMeta(page(`<meta property="og:image" content="../covers/one.png">`), FINAL_URL)
        .imageUrl,
    ).toBe("https://example.com/covers/one.png");
  });

  it("drops an image that does not resolve to https", () => {
    expect(
      parseHtmlMeta(
        page(`<meta property="og:image" content="http://example.com/one.png">`),
        FINAL_URL,
      ).imageUrl,
    ).toBeUndefined();
    expect(
      parseHtmlMeta(page(`<meta property="og:image" content="::not a url::">`), "not a base")
        .imageUrl,
    ).toBeUndefined();
  });

  it("walks the image candidates in order", () => {
    expect(
      parseHtmlMeta(
        page(
          `<meta property="og:image:secure_url" content="https://cdn.example.com/secure.png">
           <meta name="twitter:image" content="https://cdn.example.com/twitter.png">`,
        ),
        FINAL_URL,
      ).imageUrl,
    ).toBe("https://cdn.example.com/secure.png");
    expect(
      parseHtmlMeta(
        page(`<meta name="twitter:image:src" content="https://cdn.example.com/src.png">`),
        FINAL_URL,
      ).imageUrl,
    ).toBe("https://cdn.example.com/src.png");
  });

  it("reads a Screen Studio video", () => {
    const video =
      "https://screen-studio-shareable-links.abc.r2.cloudflarestorage.com/ZwyKdN4t-video.mp4?X-Amz-Expires=7200&amp;X-Amz-Signature=x";
    const meta = parseHtmlMeta(
      page(
        `<meta property="og:video" content="${video}"/>
         <meta property="og:video:secure_url" content="${video}"/>
         <meta property="og:video:type" content="video/mp4"/>`,
      ),
      "https://screen.studio/share/ZwyKdN4t",
    );

    expect(meta).toMatchObject({
      video:
        "https://screen-studio-shareable-links.abc.r2.cloudflarestorage.com/ZwyKdN4t-video.mp4?X-Amz-Expires=7200&X-Amz-Signature=x",
    });
  });

  it("walks the video candidates in order and drops one that is not https", () => {
    expect(
      parseHtmlMeta(
        page(
          `<meta property="og:video" content="https://cdn.example.com/plain.mp4">
           <meta property="og:video:secure_url" content="https://cdn.example.com/secure.mp4">`,
        ),
        FINAL_URL,
      ).video,
    ).toBe("https://cdn.example.com/secure.mp4");
    expect(
      parseHtmlMeta(
        page(
          `<meta property="og:video:secure_url" content="http://cdn.example.com/insecure.mp4">
           <meta property="og:video:url" content="/clips/one.mp4">`,
        ),
        FINAL_URL,
      ).video,
    ).toBe("https://example.com/clips/one.mp4");
    expect(
      parseHtmlMeta(
        page(
          `<meta property="og:video" content="https://cdn.example.com/${"v".repeat(2048)}.mp4">`,
        ),
        FINAL_URL,
      ).video,
    ).toBeNull();
  });

  it("collapses whitespace and drops empty values", () => {
    const meta = parseHtmlMeta(
      page(`<title>  A   long\n  title  </title><meta property="og:description" content="   ">`),
      FINAL_URL,
    );

    expect(meta.title).toBe("A long title");
    expect(meta.description).toBeUndefined();
  });

  it("caps each field at its limit", () => {
    const meta = parseHtmlMeta(
      page(
        `<meta property="og:title" content="${"t".repeat(LINK_META_TITLE_MAX_LENGTH + 50)}">
         <meta property="og:description" content="${"d".repeat(LINK_META_DESCRIPTION_MAX_LENGTH + 50)}">`,
      ),
      FINAL_URL,
    );

    expect(meta.title).toHaveLength(LINK_META_TITLE_MAX_LENGTH);
    expect(meta.description).toHaveLength(LINK_META_DESCRIPTION_MAX_LENGTH);
  });

  it("ignores everything the body declares", () => {
    const meta = parseHtmlMeta(
      page(
        "<title>Head title</title>",
        `<meta property="og:title" content="Body title"><title>Body document title</title>`,
      ),
      FINAL_URL,
    );

    expect(meta.title).toBe("Head title");
  });

  it("returns nothing for a page without metadata", () => {
    expect(parseHtmlMeta("<html><body>text</body></html>", FINAL_URL)).toStrictEqual({
      title: undefined,
      description: undefined,
      siteName: undefined,
      imageUrl: undefined,
      video: null,
      lang: undefined,
      canonicalUrl: undefined,
      ogType: undefined,
      publishedAt: undefined,
      modifiedAt: undefined,
      author: undefined,
      iconCandidates: [],
    });
  });

  it("resolves the canonical address against the final URL", () => {
    expect(
      parseHtmlMeta(page(`<link rel="canonical" href="/articles/one?ref=feed">`), FINAL_URL)
        .canonicalUrl,
    ).toBe("https://example.com/articles/one?ref=feed");
    expect(
      parseHtmlMeta(
        page(`<link rel="alternate canonical" href="http://example.com/one">`),
        FINAL_URL,
      ).canonicalUrl,
    ).toBe("http://example.com/one");
  });

  it("drops a canonical address that is not http or https", () => {
    expect(
      parseHtmlMeta(page(`<link rel="canonical" href="javascript:alert(1)">`), FINAL_URL)
        .canonicalUrl,
    ).toBeUndefined();
  });

  it("collects icon candidates in document order", () => {
    const meta = parseHtmlMeta(
      page(
        `<link rel="icon" href="/favicon-32.png" sizes="32x32" type="image/png">
         <link rel="Shortcut Icon" href="favicon.ico">
         <link rel="apple-touch-icon" href="https://cdn.example.com/touch.png" sizes="180x180">
         <link rel="stylesheet" href="/site.css">
         <link rel="icon" href="data:image/png;base64,AAAA">
         <link rel="icon" href="/favicon-32.png">`,
      ),
      FINAL_URL,
    );

    expect(meta.iconCandidates).toStrictEqual([
      {
        href: "https://example.com/favicon-32.png",
        rel: "icon",
        sizes: "32x32",
        type: "image/png",
      },
      {
        href: "https://example.com/articles/favicon.ico",
        rel: "shortcut icon",
        sizes: undefined,
        type: undefined,
      },
      {
        href: "https://cdn.example.com/touch.png",
        rel: "apple-touch-icon",
        sizes: "180x180",
        type: undefined,
      },
    ]);
  });

  it("reads the article type, dates and author", () => {
    const meta = parseHtmlMeta(
      page(
        `<meta property="og:type" content="article">
         <meta property="article:published_time" content="2026-09-01T10:00:00+02:00">
         <meta property="article:modified_time" content="2026-09-02T08:30:00Z">
         <meta name="author" content="Ada Lovelace">`,
      ),
      FINAL_URL,
    );

    expect(meta).toMatchObject({
      ogType: "article",
      publishedAt: "2026-09-01T08:00:00.000Z",
      modifiedAt: "2026-09-02T08:30:00.000Z",
      author: "Ada Lovelace",
    });
  });

  it("falls back through og and plain dates and skips an unreadable one", () => {
    expect(
      parseHtmlMeta(
        page(
          `<meta property="article:published_time" content="not a date">
           <meta property="og:published_time" content="2026-08-01">
           <meta name="date" content="2026-07-01">`,
        ),
        FINAL_URL,
      ).publishedAt,
    ).toBe("2026-08-01T00:00:00.000Z");
    expect(
      parseHtmlMeta(page(`<meta name="date" content="2026-07-01">`), FINAL_URL).publishedAt,
    ).toBe("2026-07-01T00:00:00.000Z");
  });

  it("reads the article author only when it is a name", () => {
    expect(
      parseHtmlMeta(page(`<meta property="article:author" content="Grace Hopper">`), FINAL_URL)
        .author,
    ).toBe("Grace Hopper");
    expect(
      parseHtmlMeta(
        page(`<meta property="article:author" content="https://facebook.com/grace">`),
        FINAL_URL,
      ).author,
    ).toBeUndefined();
  });
});
