import type { VercelSandboxCommandOptions } from "@reintersect/effect/services";
import { Buffer } from "node:buffer";
import { describe, expect, it } from "@effect/vitest";
import { effectToolkitToAiSdkToolset } from "@reintersect/effect/ai";
import { asSchema } from "ai";
import { ConfigProvider, Effect, Layer } from "effect";
import { BROWSER_TOOL_NAMES } from "#exports/ai/codingToolNames";
import { SANDBOX_IMAGE_MANIFEST } from "#services/codingSandboxImage";
import { CodingWorkspace } from "#services/codingWorkspace";
import { VideoMedia } from "#services/videoMedia";
import { publishFixture } from "#testFixtures/publish";
import { CodingToolkitLive } from "./handlers";
import { CodingToolkit } from "./tools";

const PAGE = {
  url: "http://127.0.0.1:5173/",
  title: "App",
  snapshot: '- button "Save" [ref=e1]',
  snapshotKind: "incremental",
  truncated: false,
  newConsoleMessages: [],
};

const RESULTS: Readonly<Record<string, unknown>> = {
  find: { matches: [], count: 0, truncated: false },
  console: { messages: [], count: 0 },
  requests: { requests: [], count: 0 },
  request: { index: 0, part: "summary", value: { status: 200 } },
  tabs: { tabs: [] },
  close: { closed: true, tabs: 0 },
  evaluate: { ...PAGE, value: "1", valueTruncated: false },
  evalScript: { ...PAGE, value: '"App"', logs: [], durationMs: 3 },
  runScriptFile: { ...PAGE, value: '"App"', logs: [], durationMs: 3 },
};

const TARGET = { ref: "e1", element: "Save button" };

const CASES = {
  BrowserNavigate: [{ url: "http://127.0.0.1:3000/" }, { url: "http://127.0.0.1:3000/" }],
  BrowserOpenPreview: [
    { previewId: "preview-1", path: "", origin: "" },
    { url: "http://127.0.0.1:5173/" },
  ],
  BrowserNavigateBack: [{}, {}],
  BrowserSnapshot: [{ ref: "", depth: null }, {}],
  BrowserFind: [
    { text: "Save", match: null },
    { query: "Save", match: "text" },
  ],
  BrowserClick: [
    { ...TARGET, button: null, doubleClick: false, modifiers: null },
    { ...TARGET, doubleClick: false },
  ],
  BrowserType: [
    { ...TARGET, text: "hello", submit: false, slowly: null },
    { ...TARGET, text: "hello", submit: false },
  ],
  BrowserFillForm: [
    { fields: [{ ...TARGET, type: "textbox", value: "a" }] },
    { fields: [{ ...TARGET, type: "textbox", value: "a" }] },
  ],
  BrowserPressKey: [{ key: "Enter" }, { key: "Enter" }],
  BrowserHover: [TARGET, TARGET],
  BrowserSelectOption: [
    { ...TARGET, values: ["dark"] },
    { ...TARGET, values: ["dark"] },
  ],
  BrowserDrag: [
    { startRef: "e1", startElement: "Card", endRef: "e2", endElement: "Column" },
    { startRef: "e1", startElement: "Card", endRef: "e2", endElement: "Column" },
  ],
  BrowserWaitFor: [
    { until: "time", text: "", seconds: 2 },
    { until: "time", seconds: 2 },
  ],
  BrowserScreenshot: [
    { ...TARGET, fullPage: false, type: "", scale: null },
    { ...TARGET, fullPage: false, fileName: expect.stringMatching(/^browser-.+\.png$/u) },
  ],
  BrowserConsoleMessages: [
    { level: null, all: false },
    { level: "error", all: false },
  ],
  BrowserNetworkRequests: [{ filter: "", static: null }, { static: false }],
  BrowserNetworkRequest: [
    { index: 0, part: null },
    { index: 0, part: "summary" },
  ],
  BrowserResize: [
    { width: 390, height: 844 },
    { width: 390, height: 844 },
  ],
  BrowserEmulateMedia: [
    { colorScheme: "dark", reducedMotion: null, forcedColors: "", contrast: null, media: null },
    { colorScheme: "dark" },
  ],
  BrowserHandleDialog: [{ accept: true, promptText: "" }, { accept: true }],
  BrowserEvaluate: [
    { function: "() => document.title", ref: "", element: "" },
    { function: "() => document.title" },
  ],
  BrowserTabs: [
    { action: "list", index: 0, url: "" },
    { action: "list", index: 0 },
  ],
  BrowserClose: [{}, {}],
  EvalPlaywrightScript: [
    { script: "async ({ page }) => page.title()", timeoutSeconds: null },
    { script: "async ({ page }) => page.title()", timeoutMs: 60_000 },
  ],
  RunPlaywrightScript: [
    { filePath: "check.mjs", timeoutSeconds: 5 },
    { filePath: "/reintersect/sandbox/check.mjs", timeoutMs: 5000 },
  ],
} satisfies Record<(typeof BROWSER_TOOL_NAMES)[number], readonly [object, object]>;

const fixture = Effect.gen(function* () {
  const runtime = yield* Effect.runtime();
  const requests: Array<{ op: string; params: Record<string, unknown> }> = [];
  const wrapper = {
    runCommand: (options: VercelSandboxCommandOptions) =>
      Effect.sync(() => {
        const request = JSON.parse(Buffer.from(options.args?.[2] ?? "", "base64").toString("utf8"));
        requests.push(request);
        const result =
          request.op === "screenshot"
            ? { path: "/tmp/shot.png", modelPath: "/tmp/shot.png", width: 1, height: 1, bytes: 4 }
            : (RESULTS[request.op] ?? PAGE);

        return {
          commandId: "client",
          exitCode: 0,
          output: "",
          stderr: "",
          stdout: JSON.stringify({ id: request.id, ok: true, result }),
        };
      }),
  };
  const image = {
    ...SANDBOX_IMAGE_MANIFEST,
    runtime: {
      previewCaddyfile: "/caddy",
      browserDaemon: "/daemon.mjs",
      browserClient: "/client.mjs",
    },
  };
  const publish = publishFixture({
    prisma: {
      memberAgentConversationCodingPreview: {
        findFirst: () =>
          Effect.succeed({ id: "preview-1", port: 5173, protocol: "http", hostname: "h" }),
      },
    },
  });
  const dependencies = Layer.mergeAll(
    publish.layer,
    Layer.succeed(VideoMedia, {} as VideoMedia),
    Layer.succeed(CodingWorkspace, {
      sandbox: () => Effect.succeed({ row: { id: "sandbox-row" }, wrapper, image }),
      filePath: ({ path }: { readonly path: string }) =>
        Effect.succeed({
          absolute: path.startsWith("/") ? path : `/reintersect/sandbox/${path}`,
          display: path,
          sandbox: {
            executeCommand: () => Effect.succeed({ exitCode: 0, stdout: "4" }),
            readBinaryFile: () => Effect.succeed(new Uint8Array([137, 80, 78, 71])),
          },
        }),
    } as unknown as CodingWorkspace),
  );
  const tools = yield* effectToolkitToAiSdkToolset({
    toolkit: CodingToolkit,
    runtime,
    transformToolEffect: (effect) =>
      effect.pipe(
        Effect.provide(dependencies),
        Effect.scoped,
        Effect.withConfigProvider(ConfigProvider.fromMap(new Map())),
      ),
  }).pipe(Effect.provide(CodingToolkitLive));

  return { requests, tools };
});

describe("browser tools through the AI adapter", () => {
  it.effect("accept strict-mode inputs and reach the daemon with blanks dropped", () =>
    Effect.gen(function* () {
      const { requests, tools } = yield* fixture;

      yield* Effect.forEach(BROWSER_TOOL_NAMES, (name) =>
        Effect.gen(function* () {
          const [input, expected] = CASES[name];
          const tool = tools[name];
          const decoded = yield* Effect.promise(async () =>
            asSchema(tool.inputSchema).validate?.(input),
          );

          expect(decoded?.success, name).toBe(true);
          if (decoded?.success !== true) return yield* Effect.die(`${name} rejected its input`);

          yield* Effect.promise(async () =>
            tool.execute?.(decoded.value as never, {
              toolCallId: `${name}-call`,
              messages: [],
              context: {},
            }),
          );

          expect(requests.at(-1)?.params, name).toStrictEqual(expected);
        }),
      );
    }),
  );
});
