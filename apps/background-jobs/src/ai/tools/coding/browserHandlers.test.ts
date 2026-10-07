import type { VercelSandboxCommandOptions } from "@reintersect/effect/services";
import { Buffer } from "node:buffer";
import { describe, expect, it } from "@effect/vitest";
import { ConfigProvider, Effect, Layer, Ref } from "effect";
import { SANDBOX_IMAGE_MANIFEST } from "#services/codingSandboxImage";
import { CodingWorkspace } from "#services/codingWorkspace";
import { publishFixture } from "#testFixtures/publish";
import {
  BrowserFindLive,
  BrowserNetworkRequestLive,
  BrowserWaitForLive,
  requestBrowser,
} from "./browserHandlers";
import { BrowserOpenPreviewLive } from "./browserPreviewHandlers";
import { BrowserActionResult } from "./browserSchemas";
import { RunPlaywrightScriptLive } from "./browserScriptHandlers";
import { CodingConversationContext } from "./context";

const PREVIEW_ROW = {
  id: "preview-1",
  sandboxId: "sandbox-row",
  port: 5173,
  protocol: "http",
  hostname: "5173-sandbox.previews.test",
};

const PAGE = {
  url: "http://127.0.0.1:5173/dashboard",
  title: "Dashboard",
  snapshot: '- button "Save" [ref=e3]',
  snapshotKind: "full",
  truncated: false,
  newConsoleMessages: [],
};

interface FixtureOptions {
  readonly result?: unknown;
  readonly preview?: typeof PREVIEW_ROW | null;
}

const fixture = ({ result = PAGE, preview = PREVIEW_ROW }: FixtureOptions = {}) => {
  const commands: Array<VercelSandboxCommandOptions> = [];
  const lookups: Array<unknown> = [];
  const wrapper = {
    runCommand: (options: VercelSandboxCommandOptions) =>
      Effect.sync(() => {
        commands.push(options);

        return {
          commandId: "client",
          exitCode: 0,
          output: "",
          stderr: "",
          stdout: JSON.stringify({ id: "request", ok: true, result }),
        };
      }),
  };
  const image = {
    ...SANDBOX_IMAGE_MANIFEST,
    runtime: {
      browserDaemon: "/opt/reintersect/runtime/browser-daemon.mjs",
      browserClient: "/opt/reintersect/runtime/browser-client.mjs",
    },
  };
  const publish = publishFixture({
    prisma: {
      memberAgentConversationCodingPreview: {
        findFirst: (args: unknown) =>
          Effect.sync(() => {
            lookups.push(args);

            return preview;
          }),
      },
    },
  });
  const layer = Layer.merge(
    publish.layer,
    Layer.succeed(CodingWorkspace, {
      sandbox: () => Effect.succeed({ row: { id: "sandbox-row" }, wrapper, image }),
      filePath: ({ path }: { readonly path: string }) =>
        Effect.succeed({
          absolute: `/reintersect/sandbox/app/${path}`,
          display: path,
          sandbox: { executeCommand: () => Effect.succeed({ exitCode: 0, stdout: "120" }) },
        }),
    } as unknown as CodingWorkspace),
  );
  const requests = () =>
    commands.map((options) =>
      JSON.parse(Buffer.from(options.args?.[2] ?? "", "base64").toString("utf8")),
    );

  return { layer, commands, lookups, requests };
};

const withPreviewRoot = (root: string) =>
  Effect.withConfigProvider(ConfigProvider.fromMap(new Map([["PREVIEW_PROXY_ROOT", root]])));

interface DaemonStartOptions {
  readonly timeZone: string | null;
  readonly attributionMemberId?: string;
}

const daemonStartFixture = ({ timeZone, attributionMemberId }: DaemonStartOptions) => {
  const pong = { ok: true, browserVersion: "143", tabs: 0, startedAt: 0, idleMs: 0 };
  const replies = [
    { exitCode: 3, result: null },
    { exitCode: 3, result: null },
    { exitCode: 0, result: pong },
    { exitCode: 0, result: PAGE },
  ];
  const calls: Array<VercelSandboxCommandOptions> = [];
  const started: Array<VercelSandboxCommandOptions> = [];
  const shell: Array<string> = [];
  const lookups: Array<unknown> = [];
  const wrapper = {
    runCommand: (options: VercelSandboxCommandOptions) =>
      Effect.sync(() => {
        calls.push(options);
        const { exitCode, result } = replies[calls.length - 1] ?? { exitCode: 0, result: PAGE };

        return {
          commandId: "client",
          exitCode,
          output: "",
          stderr: "",
          stdout: exitCode === 0 ? JSON.stringify({ id: "request", ok: true, result }) : "",
        };
      }),
    startCommand: (options: VercelSandboxCommandOptions) =>
      Effect.sync(() => {
        started.push(options);

        return {};
      }),
    executeCommand: ({ command }: { readonly command: string }) =>
      Effect.sync(() => {
        shell.push(command);

        return { commandId: "shell", exitCode: 0, output: "", stderr: "", stdout: "" };
      }),
  };
  const image = {
    ...SANDBOX_IMAGE_MANIFEST,
    runtime: {
      browserDaemon: "/opt/reintersect/runtime/browser-daemon.mjs",
      browserClient: "/opt/reintersect/runtime/browser-client.mjs",
    },
  };
  const publish = publishFixture({
    prisma: {
      member: {
        findFirst: (args: unknown) =>
          Effect.sync(() => {
            lookups.push(args);

            return { timeZone };
          }),
      },
    },
  });
  const layer = Layer.mergeAll(
    publish.layer,
    Layer.succeed(CodingConversationContext, {
      conversationId: "conversation",
      attributionMemberId: Ref.unsafeMake<string | undefined>(attributionMemberId),
    }),
    Layer.succeed(CodingWorkspace, {
      sandbox: () => Effect.succeed({ row: { id: "sandbox-row" }, wrapper, image }),
    } as unknown as CodingWorkspace),
  );

  return { layer, started, shell, lookups };
};

describe("BrowserOpenPreview", () => {
  it.scoped("opens the conversation's preview over loopback and normalises the path", () => {
    const test = fixture();

    return Effect.gen(function* () {
      const result = yield* BrowserOpenPreviewLive({
        previewId: "preview-1",
        path: "dashboard?tab=1",
        origin: "loopback",
      });

      expect(result.title).toBe("Dashboard");
      expect(test.lookups).toStrictEqual([
        { where: { id: "preview-1", sandboxId: "sandbox-row" } },
      ]);
      expect(test.requests()[0]).toMatchObject({
        op: "openPreview",
        params: { url: "http://127.0.0.1:5173/dashboard?tab=1" },
      });
      expect(test.requests()[0].params).not.toHaveProperty("route");
      expect(test.commands[0]?.timeoutMs).toBe(90_000);
    }).pipe(Effect.provide(test.layer), withPreviewRoot(""));
  });

  it.scoped("routes the public hostname through the daemon proxy", () => {
    const test = fixture();

    return Effect.gen(function* () {
      yield* BrowserOpenPreviewLive({ previewId: "preview-1", path: "/", origin: "public" });

      expect(test.requests()[0]?.params).toStrictEqual({
        url: "https://5173-sandbox.previews.test/",
        route: { host: "5173-sandbox.previews.test", port: 5173, protocol: "http" },
      });
    }).pipe(Effect.provide(test.layer), withPreviewRoot("previews.test"));
  });

  it.scoped("asks for loopback when public origins are not configured", () => {
    const test = fixture();

    return Effect.gen(function* () {
      const error = yield* BrowserOpenPreviewLive({
        previewId: "preview-1",
        path: "/",
        origin: "public",
      }).pipe(Effect.flip);

      expect(error).toMatchObject({
        code: "BROWSER_FAILED",
        suggestedRecovery: "Open the preview with origin loopback.",
      });
      expect(test.commands).toStrictEqual([]);
    }).pipe(Effect.provide(test.layer), withPreviewRoot(""));
  });

  it.scoped("reports a preview the conversation does not own", () => {
    const test = fixture({ preview: null });

    return Effect.gen(function* () {
      const error = yield* BrowserOpenPreviewLive({
        previewId: "preview-9",
        path: "/",
        origin: "loopback",
      }).pipe(Effect.flip);

      expect(error).toMatchObject({
        code: "PREVIEW_NOT_FOUND",
        suggestedRecovery: "Call ListPreviews and pass a preview ID it returns.",
      });
      expect(test.commands).toStrictEqual([]);
    }).pipe(Effect.provide(test.layer), withPreviewRoot(""));
  });
});

describe("browser action handlers", () => {
  it.scoped("sends the find text as the daemon query", () => {
    const test = fixture({
      result: { matches: [{ line: "button", ref: null }], count: 1, truncated: false },
    });

    return Effect.gen(function* () {
      const result = yield* BrowserFindLive({ text: "Save", match: "text" });

      expect(result.matches).toStrictEqual([{ line: "button" }]);
      expect(test.requests()[0]).toMatchObject({
        op: "find",
        params: { query: "Save", match: "text" },
      });
    }).pipe(Effect.provide(test.layer), withPreviewRoot(""));
  });

  it.scoped("asks for text before waiting on a text condition", () => {
    const test = fixture();

    return Effect.gen(function* () {
      const error = yield* BrowserWaitForLive({ until: "textVisible" }).pipe(Effect.flip);

      expect(error).toMatchObject({ code: "BROWSER_FAILED" });
      expect(test.commands).toStrictEqual([]);
    }).pipe(Effect.provide(test.layer), withPreviewRoot(""));
  });

  it.scoped("renders a structured request part as JSON text", () => {
    const test = fixture({
      result: { index: 0, part: "responseHeaders", value: { "content-type": "text/html" } },
    });

    return Effect.gen(function* () {
      const result = yield* BrowserNetworkRequestLive({ index: 0, part: "responseHeaders" });

      expect(result.value).toContain('"content-type": "text/html"');
    }).pipe(Effect.provide(test.layer), withPreviewRoot(""));
  });

  it.scoped("resolves a script file through the workspace and budgets its timeout", () => {
    const test = fixture({ result: { ...PAGE, value: '"ok"', logs: [], durationMs: 12 } });

    return Effect.gen(function* () {
      const result = yield* RunPlaywrightScriptLive({ filePath: "check.mjs", timeoutSeconds: 20 });

      expect(result.value).toBe('"ok"');
      expect(test.requests()[0]).toMatchObject({
        op: "runScriptFile",
        params: { filePath: "/reintersect/sandbox/app/check.mjs", timeoutMs: 20_000 },
      });
      expect(test.commands[0]?.timeoutMs).toBe(35_000);
    }).pipe(Effect.provide(test.layer), withPreviewRoot(""));
  });

  it.scoped("turns an unreadable daemon result into BROWSER_FAILED", () => {
    const test = fixture({ result: { unexpected: true } });

    return Effect.gen(function* () {
      const error = yield* BrowserOpenPreviewLive({
        previewId: "preview-1",
        path: "/",
        origin: "loopback",
      }).pipe(Effect.flip);

      expect(error).toMatchObject({ code: "BROWSER_FAILED" });
    }).pipe(Effect.provide(test.layer), withPreviewRoot(""));
  });
});

describe("browser daemon time zone", () => {
  it.scoped("starts the daemon in the attribution member's time zone", () => {
    const test = daemonStartFixture({
      timeZone: "Europe/Dublin",
      attributionMemberId: "collaborator",
    });

    return Effect.gen(function* () {
      yield* requestBrowser({ op: "click", params: { ref: "e3" }, result: BrowserActionResult });

      expect(test.lookups).toStrictEqual([
        { where: { id: "collaborator", organizationId: "org" }, select: { timeZone: true } },
      ]);
      expect(test.started[0]?.environment).toMatchObject({
        REINTERSECT_BROWSER_TIMEZONE: "Europe/Dublin",
      });
    }).pipe(Effect.provide(test.layer), withPreviewRoot(""));
  });

  it.scoped("leaves the time zone unset when the member has none", () => {
    const test = daemonStartFixture({ timeZone: null });

    return Effect.gen(function* () {
      yield* requestBrowser({ op: "click", params: { ref: "e3" }, result: BrowserActionResult });

      expect(test.lookups).toStrictEqual([
        { where: { id: "member", organizationId: "org" }, select: { timeZone: true } },
      ]);
      expect(test.shell).toStrictEqual([]);
      expect(test.started).toHaveLength(1);
      expect(test.started[0]?.environment).not.toHaveProperty("REINTERSECT_BROWSER_TIMEZONE");
    }).pipe(Effect.provide(test.layer), withPreviewRoot(""));
  });
});
