import type {
  VercelSandboxCommandOptions,
  VercelSandboxCommandResult,
} from "@reintersect/effect/services";
import type { CodingSandboxLease } from "./codingWorkspaceTypes";
import { Buffer } from "node:buffer";
import { describe, expect, it } from "@effect/vitest";
import { ConfigProvider, Effect, Fiber, Option, TestClock } from "effect";
import {
  BROWSER_SOCKET_PATH,
  BROWSER_STATE_DIR,
  browserOpTimeoutMs,
  scriptTimeoutMs,
} from "./codingBrowserProtocol";
import { browserFailure, browserOp } from "./codingBrowserSession";
import { SANDBOX_IMAGE_MANIFEST } from "./codingSandboxImage";

const DAEMON = "/opt/reintersect/runtime/browser-daemon.mjs";
const CLIENT = "/opt/reintersect/runtime/browser-client.mjs";

const command = (exitCode: number, stdout = "", stderr = ""): VercelSandboxCommandResult => ({
  commandId: "command",
  exitCode,
  output: `${stdout}${stderr}`,
  stderr,
  stdout,
});

const answered = (result: unknown) =>
  command(0, `${JSON.stringify({ id: "request", ok: true, result })}\n`);
const rejected = (code: string, message: string) =>
  command(2, `${JSON.stringify({ id: "request", ok: false, error: { code, message } })}\n`);
const notRunning = command(3, "", "connect ENOENT");
const killed = command(137);
const PONG = answered({ ok: true, browserVersion: "143", tabs: 0, startedAt: 0, idleMs: 0 });

interface FixtureOptions {
  readonly runs: ReadonlyArray<VercelSandboxCommandResult>;
  readonly files?: Readonly<Record<string, string>>;
  readonly zone?: Option.Option<string>;
}

const fixture = ({ runs, files = {}, zone = Option.none() }: FixtureOptions) => {
  const commands: Array<VercelSandboxCommandOptions> = [];
  const started: Array<VercelSandboxCommandOptions> = [];
  const shell: Array<string> = [];
  const lookups: Array<Option.Option<string>> = [];
  const timeZone = Effect.sync(() => {
    lookups.push(zone);

    return zone;
  });
  const lease = {
    row: { id: "sandbox-row" },
    image: {
      ...SANDBOX_IMAGE_MANIFEST,
      runtime: { browserDaemon: DAEMON, browserClient: CLIENT },
      cdp: { version: "0.33.0", packagePath: "/opt/playwright/cdp" },
    },
    wrapper: {
      runCommand: (options: VercelSandboxCommandOptions) =>
        Effect.sync(() => {
          commands.push(options);

          return runs[commands.length - 1] ?? runs.at(-1) ?? notRunning;
        }),
      startCommand: (options: VercelSandboxCommandOptions) =>
        Effect.sync(() => {
          started.push(options);

          return {};
        }),
      executeCommand: ({ command: text }: { readonly command: string }) =>
        Effect.sync(() => {
          shell.push(text);

          return command(0);
        }),
      readFile: ({ path }: { readonly path: string }) => Effect.succeed(files[path] ?? ""),
    },
  } as unknown as CodingSandboxLease;
  const ops = () =>
    commands.map(
      (options) =>
        JSON.parse(Buffer.from(options.args?.[2] ?? "", "base64").toString("utf8")).op as string,
    );

  return { lease, commands, started, shell, ops, timeZone, lookups };
};

const withPreviewRoot = Effect.withConfigProvider(
  ConfigProvider.fromMap(new Map([["PREVIEW_PROXY_ROOT", "previews.test"]])),
);

const CLICK = { op: "click", params: { ref: "e3", element: "Save" } } as const;

describe("browserOp", () => {
  it.scoped("runs the op first and returns the daemon result", () => {
    const test = fixture({ runs: [answered({ url: "http://127.0.0.1:5173/" })] });

    return Effect.gen(function* () {
      const result = yield* browserOp({
        lease: test.lease,
        request: CLICK,
        timeZone: test.timeZone,
      });

      expect(result).toStrictEqual({ url: "http://127.0.0.1:5173/" });
      expect(test.commands).toHaveLength(1);
      expect(test.commands[0]).toMatchObject({
        command: "node",
        args: [CLIENT, BROWSER_SOCKET_PATH, expect.any(String)],
        timeoutMs: 30_000,
      });
      expect(test.ops()).toStrictEqual(["click"]);
      expect(test.started).toStrictEqual([]);
      expect(test.lookups).toStrictEqual([]);
    }).pipe(withPreviewRoot);
  });

  it.scoped("starts the daemon in the background when it is not running, then retries once", () => {
    const test = fixture({ runs: [notRunning, notRunning, notRunning, PONG, answered({ ok: 1 })] });

    return Effect.gen(function* () {
      const fiber = yield* Effect.fork(
        browserOp({ lease: test.lease, request: CLICK, timeZone: test.timeZone }),
      );
      yield* TestClock.adjust("1 minute");
      const result = yield* Fiber.join(fiber);

      expect(result).toStrictEqual({ ok: 1 });
      expect(test.ops()).toStrictEqual(["click", "ping", "ping", "ping", "click"]);
      expect(test.started).toHaveLength(1);
      expect(test.started[0]).toMatchObject({
        command: "node",
        args: [DAEMON, BROWSER_STATE_DIR],
        ownership: "background",
        environment: {
          REINTERSECT_BROWSER_PACKAGE_PATH: SANDBOX_IMAGE_MANIFEST.playwright.packagePath,
          REINTERSECT_CDP_PACKAGE_PATH: "/opt/playwright/cdp",
          REINTERSECT_BROWSER_LAUNCH_ARGS: JSON.stringify(
            SANDBOX_IMAGE_MANIFEST.playwright.launchArgs,
          ),
          REINTERSECT_PREVIEW_PROXY_ROOT: "previews.test",
          PLAYWRIGHT_BROWSERS_PATH: SANDBOX_IMAGE_MANIFEST.playwright.browsersPath,
        },
      });
      expect(test.started[0]?.environment).not.toHaveProperty("REINTERSECT_BROWSER_TIMEZONE");
      expect(test.started[0]?.environment).not.toHaveProperty("REINTERSECT_BROWSER_LOCALE");
    }).pipe(withPreviewRoot);
  });

  it.scoped("starts the daemon in the member's time zone", () => {
    const test = fixture({
      runs: [notRunning, notRunning, PONG, answered({ ok: 1 })],
      zone: Option.some("Europe/Dublin"),
    });

    return Effect.gen(function* () {
      const fiber = yield* Effect.fork(
        browserOp({ lease: test.lease, request: CLICK, timeZone: test.timeZone }),
      );
      yield* TestClock.adjust("1 minute");
      const result = yield* Fiber.join(fiber);

      expect(result).toStrictEqual({ ok: 1 });
      expect(test.lookups).toHaveLength(1);
      expect(test.started).toHaveLength(1);
      expect(test.started[0]?.environment).toMatchObject({
        REINTERSECT_BROWSER_TIMEZONE: "Europe/Dublin",
      });
      expect(test.started[0]?.environment).not.toHaveProperty("REINTERSECT_BROWSER_LOCALE");
    }).pipe(withPreviewRoot);
  });

  it.scoped("gives up with BROWSER_UNAVAILABLE after a bounded number of pings", () => {
    const test = fixture({ runs: [notRunning] });

    return Effect.gen(function* () {
      const fiber = yield* Effect.fork(
        browserOp({ lease: test.lease, request: CLICK, timeZone: test.timeZone }).pipe(Effect.flip),
      );
      yield* TestClock.adjust("5 minutes");
      const error = yield* Fiber.join(fiber);

      expect(error).toMatchObject({
        code: "BROWSER_UNAVAILABLE",
        message: "The sandbox browser did not start.",
      });
      expect(test.ops().filter((op) => op === "ping")).toHaveLength(22);
    }).pipe(withPreviewRoot);
  });

  it.scoped("kills a wedged daemon when its ping times out and restarts it", () => {
    const test = fixture({ runs: [killed, killed, PONG] });

    return Effect.gen(function* () {
      const fiber = yield* Effect.fork(
        browserOp({ lease: test.lease, request: CLICK, timeZone: test.timeZone }).pipe(Effect.flip),
      );
      yield* TestClock.adjust("1 minute");
      const error = yield* Fiber.join(fiber);

      expect(error).toMatchObject({
        code: "BROWSER_FAILED",
        context: expect.stringContaining("restarted"),
      });
      expect(test.shell[0]).toContain("kill -9");
      expect(test.started).toHaveLength(1);
    }).pipe(withPreviewRoot);
  });

  it.scoped("reads results over the inline limit from the daemon's result file", () => {
    const resultFile = `${BROWSER_STATE_DIR}/results/request.json`;
    const test = fixture({
      runs: [command(0, JSON.stringify({ id: "request", ok: true, resultFile }))],
      files: {
        [resultFile]: JSON.stringify({ id: "request", ok: true, result: { snapshot: "big" } }),
      },
    });

    return Effect.gen(function* () {
      const result = yield* browserOp({
        lease: test.lease,
        request: CLICK,
        timeZone: test.timeZone,
      });

      expect(result).toStrictEqual({ snapshot: "big" });
    }).pipe(withPreviewRoot);
  });

  it.scoped("maps daemon errors to actionable recoveries", () => {
    const test = fixture({ runs: [rejected("STALE_REF", "Ref e3 not found")] });

    return Effect.gen(function* () {
      const error = yield* browserOp({
        lease: test.lease,
        request: CLICK,
        timeZone: test.timeZone,
      }).pipe(Effect.flip);

      expect(error).toMatchObject({
        code: "BROWSER_FAILED",
        suggestedRecovery: "Call BrowserSnapshot and reuse a ref it returns.",
        context: "Ref e3 not found",
      });
    }).pipe(withPreviewRoot);
  });
});

describe("browser protocol", () => {
  it("applies the per-op timeout table", () => {
    expect(browserOpTimeoutMs({ op: "navigate", params: {} })).toBe(90_000);
    expect(browserOpTimeoutMs({ op: "openPreview", params: {} })).toBe(90_000);
    expect(browserOpTimeoutMs({ op: "click", params: {} })).toBe(30_000);
    expect(browserOpTimeoutMs({ op: "waitFor", params: {} })).toBe(45_000);
    expect(browserOpTimeoutMs({ op: "evaluate", params: {} })).toBe(30_000);
    expect(browserOpTimeoutMs({ op: "snapshot", params: {} })).toBe(15_000);
    expect(scriptTimeoutMs(60)).toBe(75_000);
    expect(browserOpTimeoutMs({ op: "evalScript", params: {}, timeoutMs: 75_000 })).toBe(75_000);
  });

  it("maps every daemon code that needs a specific recovery", () => {
    expect(
      browserFailure({ code: "DIALOG_OPEN", message: "A confirm dialog is open" }),
    ).toMatchObject({
      code: "BROWSER_FAILED",
      suggestedRecovery: "Call BrowserHandleDialog first.",
    });
    expect(browserFailure({ code: "TIMEOUT", message: "Timeout 5000ms" })).toMatchObject({
      suggestedRecovery:
        "The page did not settle; check BrowserConsoleMessages and BrowserNetworkRequests, or BrowserWaitFor.",
    });
    expect(
      browserFailure({
        code: "NAVIGATION",
        message: "page.goto: net::ERR_CONNECTION_REFUSED at http://127.0.0.1:5173/",
      }),
    ).toMatchObject({
      code: "BROWSER_FAILED",
      suggestedRecovery: "Nothing listens on that port; check the app command output.",
    });
    expect(
      browserFailure({ code: "SCRIPT_FAILED", message: "page.foo is not a function" }),
    ).toMatchObject({ code: "SCRIPT_FAILED", context: "page.foo is not a function" });
    expect(browserFailure({ code: "PROXY_UNAVAILABLE", message: "proxy down" })).toMatchObject({
      code: "BROWSER_UNAVAILABLE",
    });
  });
});
