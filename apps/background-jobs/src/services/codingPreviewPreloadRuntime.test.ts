import { createRequire } from "node:module";
import { pathToFileURL } from "node:url";
import { describe, expect, it } from "vitest";

interface PreloadPage {
  readonly port: number;
  readonly path: string;
}

interface DocumentVisit extends PreloadPage {
  readonly viewer: string;
}

interface ScriptVisit {
  readonly viewer: string;
  readonly port: number;
  readonly url: string;
}

interface PreloadRecorder {
  readonly document: (visit: DocumentVisit) => void;
  readonly script: (visit: ScriptVisit) => void;
  readonly manifest: (page: PreloadPage) => ReadonlyArray<string> | undefined;
}

interface PreloadRecorderOptions {
  readonly idleMs?: number;
  readonly maxEntries?: number;
  readonly maxManifests?: number;
  readonly now?: () => number;
}

interface InjectModulePreloadOptions {
  readonly html: string;
  readonly urls: ReadonlyArray<string>;
}

interface PreviewPreloadModule {
  readonly createPreloadRecorder: (options?: PreloadRecorderOptions) => PreloadRecorder;
  readonly injectModulePreload: (options: InjectModulePreloadOptions) => string;
  readonly cspBlocksPreload: (csp: string | undefined) => boolean;
}

const PORT = 5173;
const VIEWER = "viewer-aaaaaaaaaaaaaaaa";
const OTHER_VIEWER = "viewer-bbbbbbbbbbbbbbbb";
const packaged = createRequire(import.meta.url);
const runtimeUrl = (file: string) =>
  pathToFileURL(packaged.resolve(`@reintersect/sandbox-image/runtime/${file}`)).href;
const { createPreloadRecorder, injectModulePreload, cspBlocksPreload }: PreviewPreloadModule =
  await import(runtimeUrl("preview-preload.mjs"));

const manualClock = () => {
  const clock = { at: 0 };

  return {
    now: () => clock.at,
    advance: (ms: number) => {
      clock.at += ms;
    },
  };
};

const recordLoad = (recorder: PreloadRecorder, urls: ReadonlyArray<string>) => {
  recorder.document({ viewer: VIEWER, port: PORT, path: "/" });
  for (const url of urls) recorder.script({ viewer: VIEWER, port: PORT, url });
};

const storedManifest = (recorder: PreloadRecorder) => {
  recorder.document({ viewer: VIEWER, port: PORT, path: "/next" });
  return recorder.manifest({ port: PORT, path: "/" });
};

describe("preview preload recorder", () => {
  it("stores each script once in arrival order when the next document opens", () => {
    const recorder = createPreloadRecorder();

    recordLoad(recorder, [
      "/src/main.ts",
      "/@vite/client",
      "/src/main.ts",
      "/node_modules/.vite/deps/react.js?v=1",
    ]);

    expect(recorder.manifest({ port: PORT, path: "/" })).toBeUndefined();
    expect(storedManifest(recorder)).toEqual([
      "/src/main.ts",
      "/@vite/client",
      "/node_modules/.vite/deps/react.js?v=1",
    ]);
  });

  it("ignores scripts from another port and scripts without an open document", () => {
    const recorder = createPreloadRecorder();

    recorder.script({ viewer: VIEWER, port: PORT, url: "/src/orphan.ts" });
    recorder.document({ viewer: VIEWER, port: PORT, path: "/" });
    recorder.script({ viewer: VIEWER, port: 3000, url: "/src/other-app.ts" });
    recorder.script({ viewer: VIEWER, port: PORT, url: "/src/main.ts" });

    expect(storedManifest(recorder)).toEqual(["/src/main.ts"]);
    expect(recorder.manifest({ port: 3000, path: "/" })).toBeUndefined();
  });

  it("closes a recording idle past idleMs and ignores the script that found it idle", () => {
    const clock = manualClock();
    const recorder = createPreloadRecorder({ idleMs: 10_000, now: clock.now });

    recorder.document({ viewer: VIEWER, port: PORT, path: "/" });
    clock.advance(9000);
    recorder.script({ viewer: VIEWER, port: PORT, url: "/src/a.ts" });
    clock.advance(10_000);
    recorder.script({ viewer: VIEWER, port: PORT, url: "/src/b.ts" });
    clock.advance(10_001);
    recorder.script({ viewer: VIEWER, port: PORT, url: "/src/late.ts" });
    recorder.script({ viewer: VIEWER, port: PORT, url: "/src/after.ts" });

    expect(recorder.manifest({ port: PORT, path: "/" })).toEqual(["/src/a.ts", "/src/b.ts"]);
    expect(storedManifest(recorder)).toEqual(["/src/a.ts", "/src/b.ts"]);
  });

  it("caps recordings and merged manifests at maxEntries", () => {
    const recorder = createPreloadRecorder({ maxEntries: 3 });

    recordLoad(recorder, ["/src/a.ts", "/src/b.ts", "/src/c.ts", "/src/d.ts"]);
    expect(storedManifest(recorder)).toEqual(["/src/a.ts", "/src/b.ts", "/src/c.ts"]);

    recordLoad(recorder, ["/src/e.ts", "/src/f.ts"]);
    expect(storedManifest(recorder)).toEqual(["/src/e.ts", "/src/f.ts", "/src/a.ts"]);
  });

  it("puts the new recording first and keeps only pathnames it did not request", () => {
    const recorder = createPreloadRecorder();

    recordLoad(recorder, [
      "/src/main.ts",
      "/node_modules/.vite/deps/react.js?v=1",
      "/src/routes/lazy.ts?t=100",
    ]);
    storedManifest(recorder);
    recordLoad(recorder, ["/node_modules/.vite/deps/react.js?v=2", "/src/main.ts"]);

    expect(storedManifest(recorder)).toEqual([
      "/node_modules/.vite/deps/react.js?v=2",
      "/src/main.ts",
      "/src/routes/lazy.ts?t=100",
    ]);
  });

  it("leaves the stored manifest unchanged when a recording captured nothing", () => {
    const recorder = createPreloadRecorder();

    recordLoad(recorder, []);
    expect(storedManifest(recorder)).toBeUndefined();

    recordLoad(recorder, ["/src/main.ts"]);
    storedManifest(recorder);
    recordLoad(recorder, []);
    expect(storedManifest(recorder)).toEqual(["/src/main.ts"]);
  });

  it("keeps one open recording per viewer", () => {
    const recorder = createPreloadRecorder();

    recorder.document({ viewer: VIEWER, port: PORT, path: "/" });
    recorder.document({ viewer: OTHER_VIEWER, port: PORT, path: "/about" });
    recorder.script({ viewer: VIEWER, port: PORT, url: "/src/home.ts" });
    recorder.script({ viewer: OTHER_VIEWER, port: PORT, url: "/src/about.ts" });
    recorder.document({ viewer: VIEWER, port: PORT, path: "/" });
    recorder.script({ viewer: VIEWER, port: PORT, url: "/src/home-again.ts" });

    expect(recorder.manifest({ port: PORT, path: "/" })).toEqual(["/src/home.ts"]);
    expect(recorder.manifest({ port: PORT, path: "/about" })).toBeUndefined();

    recorder.document({ viewer: OTHER_VIEWER, port: PORT, path: "/" });

    expect(recorder.manifest({ port: PORT, path: "/about" })).toEqual(["/src/about.ts"]);
    expect(recorder.manifest({ port: PORT, path: "/" })).toEqual(["/src/home.ts"]);
    expect(storedManifest(recorder)).toEqual(["/src/home-again.ts", "/src/home.ts"]);
  });

  it("evicts the least recently used page beyond maxManifests", () => {
    const recorder = createPreloadRecorder({ maxManifests: 2 });
    const learn = (path: string) => {
      recorder.document({ viewer: VIEWER, port: PORT, path });
      recorder.script({ viewer: VIEWER, port: PORT, url: `/src${path}.ts` });
    };

    learn("/a");
    learn("/b");
    learn("/c");
    expect(recorder.manifest({ port: PORT, path: "/a" })).toEqual(["/src/a.ts"]);
    learn("/d");

    expect(recorder.manifest({ port: PORT, path: "/b" })).toBeUndefined();
    expect(recorder.manifest({ port: PORT, path: "/a" })).toEqual(["/src/a.ts"]);
    expect(recorder.manifest({ port: PORT, path: "/c" })).toEqual(["/src/c.ts"]);
  });
});

describe("injectModulePreload", () => {
  const urls = ["/src/main.ts", "/node_modules/.vite/deps/react.js?v=1"];
  const links =
    '<link rel="modulepreload" href="/src/main.ts">' +
    '<link rel="modulepreload" href="/node_modules/.vite/deps/react.js?v=1">';

  it.each<[string, string, string]>([
    [
      "before the closing head tag",
      "<!doctype html><html><head><title>app</title></head><body></body></html>",
      `<!doctype html><html><head><title>app</title>${links}</head><body></body></html>`,
    ],
    [
      "before an uppercase closing head tag",
      '<HTML><HEAD lang="en"><TITLE>app</TITLE></HEAD ><BODY></BODY></HTML>',
      `<HTML><HEAD lang="en"><TITLE>app</TITLE>${links}</HEAD ><BODY></BODY></HTML>`,
    ],
    [
      "after the body tag without a closing head tag",
      '<!doctype html><html><head><title>app</title><body class="app"><header>x</header>',
      `<!doctype html><html><head><title>app</title><body class="app">${links}<header>x</header>`,
    ],
    [
      "after the html tag without head or body tags",
      '<!doctype html><html lang="en"><title>app</title>',
      `<!doctype html><html lang="en">${links}<title>app</title>`,
    ],
    [
      "after the doctype without html, head or body tags",
      "<!DOCTYPE html><title>app</title><header>x</header>",
      `<!DOCTYPE html>${links}<title>app</title><header>x</header>`,
    ],
  ])("inserts the links %s", (_label, html, expected) => {
    expect(injectModulePreload({ html, urls })).toBe(expected);
  });

  it("never puts links ahead of the doctype or the charset declaration", () => {
    const html =
      '<!doctype html><html><head><meta charset="utf-8"><title>app</title></head></html>';
    const many = Array.from({ length: 3000 }, (_, index) => `/src/module-${index}.ts`);
    const injected = injectModulePreload({ html, urls: many });

    expect(injected.startsWith('<!doctype html><html><head><meta charset="utf-8">')).toBe(true);
    expect(injected.indexOf('<meta charset="utf-8">')).toBeLessThan(1024);
    expect(injected.match(/rel="modulepreload"/gu)).toHaveLength(3000);
    expect(injectModulePreload({ html: "<title>fragment</title>", urls })).toBe(
      "<title>fragment</title>",
    );
  });

  it("escapes ampersands and quotes in the href", () => {
    expect(injectModulePreload({ html: "<head></head>", urls: ['/src/a.ts?x="1"&y=2'] })).toBe(
      '<head><link rel="modulepreload" href="/src/a.ts?x=&quot;1&quot;&amp;y=2"></head>',
    );
  });

  it("skips urls the page already references as src or href", () => {
    const html = [
      "<head>",
      '<script type="module" src="/src/main.ts"></script>',
      "<link rel='stylesheet' href='/src/app.css'>",
      '<script src="/src/legacy.js?a=1&amp;b=2"></script>',
      '<div data-src="/src/lazy.ts"></div>',
      "</head>",
    ].join("");

    expect(
      injectModulePreload({
        html,
        urls: ["/src/main.ts", "/src/app.css", "/src/legacy.js?a=1&b=2", "/src/lazy.ts"],
      }),
    ).toBe(html.replace("</head>", '<link rel="modulepreload" href="/src/lazy.ts"></head>'));
  });

  it("returns the page unchanged without urls", () => {
    expect(injectModulePreload({ html: "<head></head>", urls: [] })).toBe("<head></head>");
  });
});

describe("cspBlocksPreload", () => {
  it.each<[string, string | undefined, boolean]>([
    ["no policy", undefined, false],
    ["a self-only policy", "default-src 'self'; script-src 'self' 'unsafe-inline'", false],
    ["a hash source", "script-src 'sha256-abc='", false],
    ["a nonce source", "script-src 'self' 'nonce-r4nd0m'", true],
    ["an uppercase nonce source", "SCRIPT-SRC 'NONCE-r4nd0m'", true],
    ["strict-dynamic", "script-src 'strict-dynamic' https:", true],
  ])("answers %s", (_label, csp, blocked) => {
    expect(cspBlocksPreload(csp)).toBe(blocked);
  });
});
