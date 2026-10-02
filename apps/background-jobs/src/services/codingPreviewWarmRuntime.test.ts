import type { IncomingHttpHeaders, IncomingMessage, Server, ServerResponse } from "node:http";
import type { TLSSocket } from "node:tls";
import { mkdtemp, rm } from "node:fs/promises";
import { createServer as createHttpServer } from "node:http";
import { createServer as createHttpsServer } from "node:https";
import { createRequire } from "node:module";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { pathToFileURL } from "node:url";
import { afterEach, describe, expect, it } from "vitest";

interface WarmOptions {
  readonly port: number;
  readonly protocol?: "http" | "https";
  readonly host: string;
  readonly limit?: number;
  readonly concurrency?: number;
  readonly budgetMs?: number;
}

interface WarmResult {
  readonly vite: boolean;
  readonly modules: number;
  readonly ms: number;
  readonly urls: ReadonlyArray<string>;
}

interface PreviewWarmModule {
  readonly warmPreview: (options: WarmOptions) => Promise<WarmResult>;
}

interface ProxyCertificate {
  readonly key: Buffer;
  readonly cert: Buffer;
}

interface BrowserProxyModule {
  readonly generateProxyCertificate: (options: {
    readonly dir: string;
    readonly root: string;
  }) => Promise<ProxyCertificate>;
}

interface FakeRoute {
  readonly status?: number;
  readonly type?: string;
  readonly headers?: Readonly<Record<string, string>>;
  readonly body?: string;
  readonly delayMs?: number;
  readonly hang?: boolean;
}

type FakeRoutes = Readonly<Record<string, FakeRoute>>;

interface SeenRequest {
  readonly method: string;
  readonly path: string;
  readonly headers: IncomingHttpHeaders;
}

const ROOT = "previews.test";
const HOST = `5173-sbx.${ROOT}`;
const HTML = "text/html; charset=utf-8";
const JS = "application/javascript";
const packaged = createRequire(import.meta.url);
const runtimeUrl = (file: string) =>
  pathToFileURL(packaged.resolve(`@reintersect/sandbox-image/runtime/${file}`)).href;
const { warmPreview }: PreviewWarmModule = await import(runtimeUrl("preview-warm.mjs"));
const { generateProxyCertificate }: BrowserProxyModule = await import(
  runtimeUrl("browser-proxy.mjs")
);

const viteHtml = (body: string) =>
  `<!doctype html><html><head><script type="module" src="/@vite/client"></script></head><body>${body}</body></html>`;

const NOT_FOUND: FakeRoute = { status: 404, body: "not found" };

const VITE_CLIENT: FakeRoute = { type: JS, body: "export const createHotContext = () => ({});" };

const STATIC_MODULES = [
  "/@vite/client",
  "/src/main.ts",
  "/src/a.ts",
  "/node_modules/.vite/deps/dep.js?v=abc",
  "/src/app.css?import",
  "/src/missing.ts",
  "/src/notes.ts?raw",
];

const DYNAMIC_MODULES = ["/src/lazy.ts", "/src/route.ts", "/src/shared.ts"];

const VITE_APP: FakeRoutes = {
  "/": {
    type: HTML,
    body: viteHtml(
      [
        `<script type='module' src="/src/main.ts"></script>`,
        `<script src="/legacy.js"></script>`,
        `<script type="module">import("/src/lazy.ts");</script>`,
      ].join(""),
    ),
  },
  "/@vite/client": VITE_CLIENT,
  "/src/main.ts": {
    type: JS,
    body: [
      'import "/src/a.ts";',
      'import dep from "/node_modules/.vite/deps/dep.js?v=abc";',
      'import "/src/app.css?import";',
      'import "/src/missing.ts";',
      'import notes from "/src/notes.ts?raw";',
      'export const route = () => import("/src/route.ts");',
    ].join("\n"),
  },
  "/src/a.ts": {
    type: JS,
    body: [
      'import { route } from "/src/main.ts";',
      'import "https://cdn.example.com/x.js";',
      'import "react";',
      'import "data:text/javascript,export default 1";',
      // biome-ignore lint/suspicious/noTemplateCurlyInString: the fixture is module source with a template-literal import
      "export const page = (name) => import(`/src/pages/${name}.ts`);",
      'export const other = (name) => import("/src/other/" + name);',
    ].join("\n"),
  },
  "/node_modules/.vite/deps/dep.js?v=abc": { type: "text/javascript", body: "export default 1;" },
  "/src/app.css?import": {
    type: JS,
    body: 'import { updateStyle } from "/@vite/client";\nupdateStyle("app", "body{}");',
  },
  "/src/missing.ts": { status: 404, type: JS, body: 'import "/src/never.ts";' },
  "/src/notes.ts?raw": { type: "text/plain", body: 'import "/src/never.ts";' },
  "/src/lazy.ts": { type: JS, body: 'import "./a.ts";\nexport default 1;' },
  "/src/route.ts": { type: JS, body: 'import "./shared.ts";\nexport default 2;' },
  "/src/shared.ts": { type: JS, body: "export const shared = true;" },
};

const servers: Array<Server> = [];

const listen = (server: Server) =>
  new Promise<number>((resolve) => {
    server.listen(0, "127.0.0.1", () => {
      const address = server.address();

      resolve(typeof address === "object" && address !== null ? address.port : 0);
    });
  });

const startApp = async (routes: FakeRoutes, tls?: ProxyCertificate) => {
  const seen: Array<SeenRequest> = [];
  const timeline: Array<string> = [];
  const servernames: Array<TLSSocket["servername"]> = [];
  const handler = (request: IncomingMessage, response: ServerResponse) => {
    const path = request.url ?? "";
    const route = routes[path] ?? NOT_FOUND;

    seen.push({ method: request.method ?? "", path, headers: request.headers });
    timeline.push(`${request.method} ${path}`);
    if (route.hang === true) return;

    setTimeout(() => {
      timeline.push(`END ${path}`);
      response.writeHead(route.status ?? 200, {
        "content-type": route.type ?? "text/plain",
        ...route.headers,
      });
      response.end(route.body ?? "");
    }, route.delayMs ?? 0);
  };
  const server =
    tls === undefined
      ? createHttpServer(handler)
      : createHttpsServer(tls, handler).on("secureConnection", (socket) => {
          servernames.push(socket.servername);
        });

  servers.push(server);

  return { port: await listen(server), seen, timeline, servernames };
};

afterEach(async () => {
  await Promise.all(
    servers.splice(0).map((server) => {
      server.closeAllConnections();
      return new Promise((resolve) => server.close(resolve));
    }),
  );
});

describe("preview warm crawler", () => {
  it("fetches every same-origin module reachable from the entries exactly once", async () => {
    const app = await startApp(VITE_APP);
    const result = await warmPreview({ port: app.port, host: HOST });
    const paths = app.seen.map((request) => request.path);

    expect(result.vite).toBe(true);
    expect(paths).toHaveLength(1 + STATIC_MODULES.length + DYNAMIC_MODULES.length);
    expect(new Set(paths)).toEqual(new Set(["/", ...STATIC_MODULES, ...DYNAMIC_MODULES]));
    expect(paths).toEqual(
      expect.not.arrayContaining(["/x.js", "/src/react", "/legacy.js", "/src/never.ts"]),
    );
    expect(
      paths.some((path) => path.startsWith("/src/pages") || path.startsWith("/src/other")),
    ).toBe(false);
    expect(new Set(result.urls)).toEqual(new Set([...STATIC_MODULES, ...DYNAMIC_MODULES]));
    expect(result.modules).toBe(result.urls.length);
  });

  it("completes the static graph before requesting dynamic-only modules", async () => {
    const app = await startApp(VITE_APP);

    await warmPreview({ port: app.port, host: HOST });

    const lastStaticEnd = Math.max(
      ...STATIC_MODULES.map((path) => app.timeline.indexOf(`END ${path}`)),
    );
    const firstDynamicRequest = Math.min(
      ...DYNAMIC_MODULES.map((path) => app.timeline.indexOf(`GET ${path}`)),
    );

    expect(lastStaticEnd).toBeGreaterThan(0);
    expect(firstDynamicRequest).toBeGreaterThan(lastStaticEnd);
  });

  it("sends only GET requests carrying the public host and forwarded scheme", async () => {
    const app = await startApp(VITE_APP);

    await warmPreview({ port: app.port, host: HOST });

    expect(new Set(app.seen.map((request) => request.method))).toEqual(new Set(["GET"]));
    for (const request of app.seen) {
      expect(request.headers).toMatchObject({
        host: HOST,
        "x-forwarded-host": HOST,
        "x-forwarded-proto": "https",
        accept: request.path === "/" ? "text/html" : "*/*",
      });
    }
  });

  it.each([
    {
      name: "HTML without the Vite client",
      route: { type: HTML, body: '<script type="module" src="/src/main.ts"></script>' },
    },
    {
      name: "a redirect to a Vite page",
      route: { status: 302, headers: { location: "/index.html" }, body: "" },
    },
  ])("reports a non-Vite app for $name", async ({ route }) => {
    const app = await startApp({
      "/": route,
      "/index.html": { type: HTML, body: viteHtml("") },
      "/src/main.ts": { type: JS, body: "export {};" },
    });
    const result = await warmPreview({ port: app.port, host: HOST });

    expect(result).toMatchObject({ vite: false, modules: 0, urls: [] });
    expect(app.seen.map((request) => request.path)).toEqual(["/"]);
  });

  it("stops enqueueing once the limit of known modules is reached", async () => {
    const app = await startApp(VITE_APP);
    const result = await warmPreview({ port: app.port, host: HOST, limit: 3 });

    expect(result.modules).toBe(3);
    expect(new Set(result.urls)).toEqual(
      new Set(["/@vite/client", "/src/main.ts", "/src/lazy.ts"]),
    );
    expect(app.seen).toHaveLength(4);
  });

  it("starts no requests after the budget and keeps the partial results", async () => {
    const app = await startApp({
      "/": { type: HTML, body: viteHtml('<script type="module" src="/src/main.ts"></script>') },
      "/@vite/client": VITE_CLIENT,
      "/src/main.ts": { type: JS, delayMs: 900, body: 'import "/src/after.ts";' },
      "/src/after.ts": { type: JS, body: "export {};" },
    });
    const result = await warmPreview({ port: app.port, host: HOST, budgetMs: 300 });

    expect(result.vite).toBe(true);
    expect(new Set(result.urls)).toEqual(new Set(["/@vite/client", "/src/main.ts"]));
    expect(app.seen.map((request) => request.path)).not.toContain("/src/after.ts");
  });

  it("destroys a module that is still in flight five seconds after the budget", async () => {
    const app = await startApp({
      "/": { type: HTML, body: viteHtml('<script type="module" src="/src/main.ts"></script>') },
      "/@vite/client": VITE_CLIENT,
      "/src/main.ts": { type: JS, hang: true },
    });
    const result = await warmPreview({ port: app.port, host: HOST, budgetMs: 100 });

    expect(result).toMatchObject({ vite: true, modules: 1, urls: ["/@vite/client"] });
    expect(result.ms).toBeGreaterThanOrEqual(5000);
  });

  it("skips a module that is not valid JavaScript without failing the crawl", async () => {
    const app = await startApp({
      "/": {
        type: HTML,
        body: viteHtml(
          '<script type="module" src="/src/broken.ts"></script><script type="module" src="/src/ok.ts"></script>',
        ),
      },
      "/@vite/client": VITE_CLIENT,
      "/src/broken.ts": { type: JS, body: 'import "/src/never.ts";\nconst broken = \'open' },
      "/src/ok.ts": { type: JS, body: 'import "/src/child.ts";' },
      "/src/child.ts": { type: JS, body: "export {};" },
    });
    const result = await warmPreview({ port: app.port, host: HOST });

    expect(result.vite).toBe(true);
    expect(new Set(result.urls)).toEqual(
      new Set(["/@vite/client", "/src/broken.ts", "/src/ok.ts", "/src/child.ts"]),
    );
    expect(app.seen.map((request) => request.path)).not.toContain("/src/never.ts");
  });

  it("speaks TLS to an https upstream with the port-less public host as SNI", async () => {
    const dir = await mkdtemp(join(tmpdir(), "reintersect-preview-warm-"));

    try {
      const certificate = await generateProxyCertificate({ dir, root: ROOT });
      const app = await startApp(
        {
          "/": { type: HTML, body: viteHtml('<script type="module" src="/src/main.ts"></script>') },
          "/@vite/client": VITE_CLIENT,
          "/src/main.ts": { type: JS, body: "export {};" },
        },
        certificate,
      );
      const result = await warmPreview({
        port: app.port,
        protocol: "https",
        host: `${HOST}:8443`,
      });

      expect(result).toMatchObject({ vite: true, modules: 2 });
      expect(new Set(app.servernames)).toEqual(new Set([HOST]));
      expect(app.seen[0]?.headers.host).toBe(`${HOST}:8443`);
    } finally {
      await rm(dir, { recursive: true, force: true });
    }
  });

  it("rejects when the preview port refuses the first connection", async () => {
    const closed = createHttpServer();
    const port = await listen(closed);

    await new Promise((resolve) => closed.close(resolve));

    await expect(warmPreview({ port, host: HOST })).rejects.toMatchObject({
      code: "ECONNREFUSED",
    });
  });
});
