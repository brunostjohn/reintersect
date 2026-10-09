import { createHash } from "node:crypto";
import { readFileSync } from "node:fs";
import { runInNewContext } from "node:vm";
import { rootSubdomainFor } from "@reintersect/effect/clientUtils";
import {
  EMBED_PROVIDERS,
  embedIframeOrigin,
  isIframeEmbed,
  parseEmbedUrl,
} from "@reintersect/effect/schema/embeds";
import { Array, Option } from "effect";
import { afterEach, describe, expect, it, vi } from "vitest";

const APP_TEMPLATE = readFileSync(new URL("./app.html", import.meta.url), "utf8");

const inlineScriptHashes = () =>
  Array.map(
    Array.fromIterable(APP_TEMPLATE.matchAll(/<script>([\s\S]*?)<\/script>/gu)),
    ([, script]) =>
      `sha256-${createHash("sha256")
        .update(script ?? "")
        .digest("base64")}`,
  );

const runThemeScript = (search: string, prefersLight: boolean) => {
  const classes = new Set(["dark"]);
  const documentElement = {
    classList: {
      toggle: (name: string, force: boolean) => (force ? classes.add(name) : classes.delete(name)),
    },
    style: { colorScheme: "dark" },
  };
  const window = {
    location: { search },
    matchMedia: (query: string) => ({
      matches: prefersLight && query === "(prefers-color-scheme: light)",
    }),
  };

  runInNewContext(APP_TEMPLATE.match(/<script>([\s\S]*?)<\/script>/u)?.[1] ?? "", {
    window,
    document: { documentElement },
    URLSearchParams,
  });

  return { dark: classes.has("dark"), colorScheme: documentElement.style.colorScheme };
};

const scriptSources = async () => {
  vi.resetModules();

  const { default: config } = await import("#svelte-config");

  return config.kit?.csp?.directives?.["script-src"];
};

const MUX_SOURCES = ["https://*.mux.com", "https://*.litix.io"];

const R2_PRESIGNED_SOURCE = "https://*.r2.cloudflarestorage.com";

const ASSET_SOURCES = {
  dev: ["https://dev.apollo.cdn-internal.corp.reintersect.com", R2_PRESIGNED_SOURCE],
  production: ["https://apollo.cdn.reintersect.com", R2_PRESIGNED_SOURCE],
  undeployed: ["https://local-dev.apollo.cdn-internal.corp.reintersect.com", R2_PRESIGNED_SOURCE],
};

const EMBED_SAMPLE_URLS = [
  "https://www.youtube.com/watch?v=dQw4w9WgXcQ",
  "https://www.loom.com/share/0123456789abcdef0123456789abcdef",
  "https://screen.studio/share/Ab12Cd34",
  "https://open.spotify.com/track/4uLU6hMCjMI75M1A2tKUQC",
  "https://music.apple.com/us/album/1440857781",
  "https://x.com/reintersect/status/1840000000000000000",
  "https://www.instagram.com/p/C9abcDEF123/",
];

const embedFrameOrigins = () =>
  Array.dedupe(
    Array.filterMap(EMBED_SAMPLE_URLS, (url) =>
      parseEmbedUrl(url).pipe(Option.filter(isIframeEmbed), Option.map(embedIframeOrigin)),
    ),
  );

const directives = async (deploymentEnvironment: string | undefined) => {
  vi.resetModules();
  vi.stubEnv("APP_DEPLOYMENT_ENV", deploymentEnvironment);

  const { default: config } = await import("#svelte-config");

  return config.kit?.csp?.directives;
};

const connectSources = async (deploymentEnvironment: string | undefined) =>
  (await directives(deploymentEnvironment))?.["connect-src"];

afterEach(() => {
  vi.unstubAllEnvs();
});

describe("share app CSP", () => {
  it.each(["dev", "production"] as const)(
    "lets the %s deployment's browser reach its backend and the stored files it redirects to",
    async (stage) => {
      await expect(connectSources(stage)).resolves.toEqual([
        "self",
        rootSubdomainFor("api", stage),
        ...ASSET_SOURCES[stage],
        ...MUX_SOURCES,
      ]);
    },
  );

  it("reaches the backend through the dev proxy when undeployed, and the local file stores directly", async () => {
    await expect(connectSources(undefined)).resolves.toEqual([
      "self",
      ...ASSET_SOURCES.undeployed,
      ...MUX_SOURCES,
    ]);
  });

  it("lets the Connect viewer's Mux player stream, run its workers and report playback", async () => {
    const policy = await directives("production");

    expect(policy?.["media-src"]).toEqual(
      expect.arrayContaining(["self", "blob:", "https://*.mux.com"]),
    );
    expect(policy?.["worker-src"]).toEqual(["self", "blob:"]);
    expect(policy?.["connect-src"]).toEqual(expect.arrayContaining(MUX_SOURCES));
  });

  it.each(["dev", "production"] as const)(
    "lets the %s viewer play audio attachments from the backend's asset route and its redirect",
    async (stage) => {
      const policy = await directives(stage);

      expect(policy?.["media-src"]).toEqual([
        "self",
        "blob:",
        rootSubdomainFor("api", stage),
        ...ASSET_SOURCES[stage],
        "https://*.mux.com",
      ]);
    },
  );

  it("frames exactly the live embed players and nothing else", async () => {
    const parsed = Array.filterMap(EMBED_SAMPLE_URLS, (url) =>
      Option.map(parseEmbedUrl(url), ({ _tag }) => _tag),
    );

    expect(parsed).toEqual(EMBED_PROVIDERS);
    await expect(directives("production")).resolves.toHaveProperty(
      "frame-src",
      embedFrameOrigins(),
    );
  });

  it("serves images from APOLLO_ORIGIN when the build sets it", async () => {
    vi.stubEnv("APOLLO_ORIGIN", "https://apollo.cdn.test");

    const policy = await directives("dev");

    expect(policy?.["connect-src"]).toContain("https://apollo.cdn.test");
    expect(policy?.["media-src"]).toContain("https://apollo.cdn.test");
    expect(policy?.["connect-src"]).not.toContain(ASSET_SOURCES.dev[0]);
  });

  it("hashes the template's theme script and Svelte's image event replay handler", async () => {
    const hashes = inlineScriptHashes();
    const replayHash = `sha256-${createHash("sha256").update("this.__e=event").digest("base64")}`;

    expect(hashes).toHaveLength(1);
    await expect(scriptSources()).resolves.toEqual([
      "self",
      ...hashes,
      "unsafe-hashes",
      replayHash,
    ]);
  });
});

describe("share app theme script", () => {
  it.each([
    ["", false, "dark"],
    ["", true, "light"],
    ["?theme=light", false, "light"],
    ["?theme=dark", true, "dark"],
    ["?theme=sepia", true, "light"],
    ["?theme=sepia", false, "dark"],
  ] as const)("on %j with a light system %s, paints %s", (search, prefersLight, scheme) => {
    expect(runThemeScript(search, prefersLight)).toEqual({
      dark: scheme === "dark",
      colorScheme: scheme,
    });
  });
});
