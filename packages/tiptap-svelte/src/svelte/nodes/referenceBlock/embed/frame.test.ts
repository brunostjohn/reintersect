import type { WebReferenceDetails } from "@reintersect/effect/schema";
import type { IframeEmbedTarget } from "@reintersect/effect/schema/embeds";
import { EMBED_PROVIDERS, isIframeEmbed, parseEmbedUrl } from "@reintersect/effect/schema/embeds";
import { Option } from "effect";
import { describe, expect, it } from "vitest";
import { WEB_DETAILS_HERO } from "#svelte/nodes/externalReference/connectorRecordFixtures.ts";
import {
  embedFollowsAppTheme,
  embedIframeSandbox,
  embedTargetOf,
  embedTitleOf,
  embedVideoAspect,
  isAudioEmbed,
  isSocialEmbed,
  isVideoEmbed,
} from "./frame";

const YOUTUBE_URL = "https://www.youtube.com/watch?v=aqz-KE-bpKQ";

const IFRAME_URLS: Readonly<Record<IframeEmbedTarget["_tag"], string>> = {
  youtube: YOUTUBE_URL,
  loom: "https://www.loom.com/share/0281766fa2d04bb788eaf19e65135184",
  spotify: "https://open.spotify.com/track/69kOkLUCkxIZYexIgSG8rq",
  appleMusic: "https://music.apple.com/us/album/random-access-memories/617154241",
  x: "https://x.com/jack/status/20",
  instagram: "https://www.instagram.com/p/BsOGulcndj-/",
};

const REQUIRED_SANDBOX = [
  "allow-scripts",
  "allow-same-origin",
  "allow-popups",
  "allow-popups-to-escape-sandbox",
  "allow-presentation",
];

const targetOf = (url: string) => Option.getOrThrow(parseEmbedUrl(url));

const sandboxOf = (url: string) => {
  const target = targetOf(url);

  return isIframeEmbed(target) ? embedIframeSandbox(target).split(" ") : [];
};

const webAttrs = (url: string, title: string | null = null) => ({
  provider: "web" as const,
  identifier: url,
  url,
  title,
});

const details = (overrides: Partial<WebReferenceDetails>): WebReferenceDetails => ({
  ...WEB_DETAILS_HERO,
  ...overrides,
});

describe("embedIframeSandbox", () => {
  it.each(Object.entries(IFRAME_URLS))("grants %s the baseline sandbox", (_provider, url) => {
    expect(sandboxOf(url)).toEqual(expect.arrayContaining(REQUIRED_SANDBOX));
  });

  it.each(Object.entries(IFRAME_URLS))("never lets %s navigate the app tab", (_provider, url) => {
    expect(sandboxOf(url).filter((token) => token.startsWith("allow-top-navigation"))).toEqual([]);
  });

  it("lets Apple Music sign in", () => {
    expect(sandboxOf(IFRAME_URLS.appleMusic)).toEqual(
      expect.arrayContaining(["allow-forms", "allow-storage-access-by-user-activation"]),
    );
  });
});

describe("embedFollowsAppTheme", () => {
  it.each(["appleMusic", "x"] as const)("themes the %s player from the app", (provider) => {
    const target = targetOf(IFRAME_URLS[provider]);

    expect(isIframeEmbed(target) && embedFollowsAppTheme(target)).toBe(true);
  });

  it.each(["youtube", "loom", "spotify", "instagram"] as const)(
    "keeps the %s player on its own look",
    (provider) => {
      const target = targetOf(IFRAME_URLS[provider]);

      expect(isIframeEmbed(target) && embedFollowsAppTheme(target)).toBe(false);
    },
  );
});

describe("embed families", () => {
  it("sorts every provider into exactly one family", () => {
    const urls = [...Object.values(IFRAME_URLS), "https://screen.studio/share/ZwyKdN4t"];
    const families = urls.map((url) => {
      const target = targetOf(url);

      return [isVideoEmbed(target), isAudioEmbed(target), isSocialEmbed(target)].filter(Boolean);
    });

    expect(urls).toHaveLength(EMBED_PROVIDERS.length);
    expect(families.every((matches) => matches.length === 1)).toBe(true);
  });
});

describe("embedTargetOf", () => {
  it("reads the target from the node URL", () => {
    expect(Option.map(embedTargetOf(webAttrs(YOUTUBE_URL), undefined), ({ _tag }) => _tag)).toEqual(
      Option.some("youtube"),
    );
  });

  it("falls back to the crawled URL for a resolved short link", () => {
    const short = webAttrs("https://bit.ly/bunny");

    expect(embedTargetOf(short, undefined)).toEqual(Option.none());
    expect(
      Option.map(embedTargetOf(short, details({ url: YOUTUBE_URL })), ({ _tag }) => _tag),
    ).toEqual(Option.some("youtube"));
  });

  it("ignores connector references", () => {
    const attrs = {
      provider: "linear" as const,
      identifier: "REI-1",
      url: YOUTUBE_URL,
      title: null,
    };

    expect(embedTargetOf(attrs, undefined)).toEqual(Option.none());
  });
});

describe("embedTitleOf", () => {
  it("prefers the crawled title", () => {
    expect(embedTitleOf(webAttrs(YOUTUBE_URL, "Pasted"), details({ title: " Bunny " }))).toBe(
      "Bunny",
    );
  });

  it("skips a crawl that only knows the host", () => {
    const hostOnly = details({ title: "www.youtube.com", host: "www.youtube.com" });

    expect(embedTitleOf(webAttrs(YOUTUBE_URL, "Pasted"), hostOnly)).toBe("Pasted");
    expect(embedTitleOf(webAttrs(YOUTUBE_URL), hostOnly)).toBeUndefined();
  });

  it("skips a crawl that has not finished", () => {
    expect(
      embedTitleOf(webAttrs(YOUTUBE_URL), details({ title: "Bunny", crawlStatus: "pending" })),
    ).toBeUndefined();
  });
});

describe("embedVideoAspect", () => {
  it("uses the provider shape first", () => {
    const short = targetOf("https://www.youtube.com/shorts/aqz-KE-bpKQ");

    expect(embedVideoAspect(short, details({}))).toBeCloseTo(9 / 16);
  });

  it("falls back to the crawled image, then 16:9", () => {
    const loom = targetOf(IFRAME_URLS.loom);

    expect(embedVideoAspect(loom, details({ image: { key: "k", width: 1280, height: 960 } }))).toBe(
      4 / 3,
    );
    expect(embedVideoAspect(loom, undefined)).toBe(16 / 9);
  });

  it("clamps an extreme crawled image", () => {
    const loom = targetOf(IFRAME_URLS.loom);

    expect(embedVideoAspect(loom, details({ image: { key: "k", width: 4000, height: 100 } }))).toBe(
      21 / 9,
    );
  });
});
