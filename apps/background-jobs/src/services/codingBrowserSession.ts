import type { VercelSandboxCommandResult } from "@reintersect/effect/services";
import type { CodingSandboxLease } from "./codingWorkspaceTypes";
import { Buffer } from "node:buffer";
import { createId } from "@paralleldrive/cuid2";
import { redactSecrets } from "@reintersect/effect/utils";
import { Duration, Effect, Match, Option, Schedule, Schema } from "effect";
import { CodingActionableError } from "#ai/tools/coding/errors";
import {
  BROWSER_FAILURE_BY_CODE,
  BROWSER_PID_PATH,
  BROWSER_SOCKET_PATH,
  BROWSER_STATE_DIR,
  type BrowserDaemonError,
  type BrowserRequest,
  type BrowserResponse,
  BrowserResponseLine,
  browserOpTimeoutMs,
  CLIENT_EXIT_CONNECT_FAILED,
  CLIENT_KILLED_EXIT_CODES,
  DAEMON_PING_ATTEMPTS,
  DAEMON_PING_SPACING,
} from "./codingBrowserProtocol";
import { previewPublicConfiguration } from "./codingPreviewRegistry";
import { shellQuote } from "./codingWorkspaceHelpers";

const CLIENT_WAIT_GRACE = Duration.seconds(10);
const STDERR_CONTEXT_LIMIT = 2000;
const RETRY_RECOVERY =
  "Retry once. If it keeps failing, use RunCode with Playwright for this check.";
const PING: BrowserRequest = { op: "ping", params: {} };

type ClientOutcome =
  | { readonly _tag: "Response"; readonly response: BrowserResponse }
  | { readonly _tag: "NotRunning" }
  | { readonly _tag: "TimedOut" }
  | { readonly _tag: "Crashed"; readonly stderr: string };

const NOT_RUNNING: ClientOutcome = { _tag: "NotRunning" };
const TIMED_OUT: ClientOutcome = { _tag: "TimedOut" };
const responded = (response: BrowserResponse): ClientOutcome => ({ _tag: "Response", response });
const crashed = (stderr: string): ClientOutcome => ({ _tag: "Crashed", stderr });

const failureContext = ({ message, context }: BrowserDaemonError) =>
  redactSecrets(
    [message, context === undefined ? "" : JSON.stringify(context)]
      .filter((part) => part.length > 0)
      .join("\n")
      .slice(-STDERR_CONTEXT_LIMIT),
  );

export const browserFailure = (error: BrowserDaemonError) => {
  const shape = BROWSER_FAILURE_BY_CODE[error.code];
  const refused = error.code === "NAVIGATION" && error.message.includes("ERR_CONNECTION_REFUSED");

  return new CodingActionableError({
    code: shape.code,
    message: shape.message,
    context: failureContext(error),
    suggestedRecovery: refused
      ? "Nothing listens on that port; check the app command output."
      : shape.suggestedRecovery,
  });
};

interface BrowserUnavailableOptions {
  readonly message: string;
  readonly suggestedRecovery: string;
  readonly stderr?: string;
}

const browserUnavailable = ({ message, suggestedRecovery, stderr }: BrowserUnavailableOptions) =>
  new CodingActionableError({
    code: "BROWSER_UNAVAILABLE",
    message,
    context: stderr === undefined ? undefined : redactSecrets(stderr.slice(-STDERR_CONTEXT_LIMIT)),
    suggestedRecovery,
  });

const browserRuntime = (lease: CodingSandboxLease) => {
  const { browserClient, browserDaemon } = lease.image.runtime;

  if (browserClient === undefined || browserDaemon === undefined) {
    return Effect.fail(
      browserUnavailable({
        message: "This sandbox image predates the browser tools.",
        suggestedRecovery:
          "Retry after the image rolls out, or use RunCode with Playwright meanwhile.",
      }),
    );
  }

  return Effect.succeed({ client: browserClient, daemon: browserDaemon });
};

interface RunClientOptions {
  readonly lease: CodingSandboxLease;
  readonly client: string;
  readonly request: BrowserRequest;
}

const decodeResponse = (text: string) =>
  Schema.decodeUnknownOption(BrowserResponseLine)(text.trim().split("\n").at(-1) ?? "");

const classify = (lease: CodingSandboxLease, run: VercelSandboxCommandResult) => {
  if (run.exitCode === CLIENT_EXIT_CONNECT_FAILED) return Effect.succeed(NOT_RUNNING);
  if (CLIENT_KILLED_EXIT_CODES.includes(run.exitCode)) {
    return Effect.succeed(TIMED_OUT);
  }

  return Option.match(decodeResponse(run.stdout), {
    onNone: () => Effect.succeed(crashed(run.stderr || run.stdout)),
    onSome: (response) =>
      "resultFile" in response
        ? lease.wrapper.readFile({ path: response.resultFile }).pipe(
            Effect.map((text) =>
              Option.match(decodeResponse(text), {
                onNone: () => crashed("unreadable result file"),
                onSome: (full) => responded(full),
              }),
            ),
          )
        : Effect.succeed(responded(response)),
  });
};

const runClient = Effect.fn("codingBrowser.client")(function* ({
  lease,
  client,
  request,
}: RunClientOptions) {
  const timeoutMs = browserOpTimeoutMs(request);
  const line = JSON.stringify({ id: createId(), op: request.op, params: request.params });

  const run = yield* lease.wrapper
    .runCommand({
      command: "node",
      args: [client, BROWSER_SOCKET_PATH, Buffer.from(line).toString("base64")],
      timeoutMs,
    })
    .pipe(Effect.timeoutOption(Duration.sum(Duration.millis(timeoutMs), CLIENT_WAIT_GRACE)));

  return yield* Option.match(run, {
    onNone: () => Effect.succeed(TIMED_OUT),
    onSome: (result) => classify(lease, result),
  });
});

const isHealthy = (outcome: ClientOutcome) =>
  outcome._tag === "Response" && outcome.response.ok && !("resultFile" in outcome.response);

const killWedgedDaemon = (lease: CodingSandboxLease) =>
  lease.wrapper
    .executeCommand({
      command: `pid="$(cat ${shellQuote(BROWSER_PID_PATH)} 2>/dev/null)"; [ -n "$pid" ] && kill -9 "$pid"; rm -f -- ${shellQuote(BROWSER_SOCKET_PATH)} ${shellQuote(BROWSER_PID_PATH)}; exit 0`,
    })
    .pipe(Effect.asVoid);

interface EnsureBrowserDaemonOptions {
  readonly lease: CodingSandboxLease;
  readonly previewRoot: string;
}

export const ensureBrowserDaemon = Effect.fn("codingBrowser.ensure")(function* ({
  lease,
  previewRoot,
}: EnsureBrowserDaemonOptions) {
  const runtime = yield* browserRuntime(lease);
  const probe = yield* runClient({ lease, client: runtime.client, request: PING });

  if (isHealthy(probe)) return "running" as const;

  yield* Effect.when(killWedgedDaemon(lease), () => probe._tag === "TimedOut");
  yield* Effect.scoped(
    lease.wrapper.startCommand({
      command: "node",
      args: [runtime.daemon, BROWSER_STATE_DIR],
      environment: {
        REINTERSECT_BROWSER_PACKAGE_PATH: lease.image.playwright.packagePath,
        REINTERSECT_CDP_PACKAGE_PATH: lease.image.cdp?.packagePath ?? "",
        REINTERSECT_BROWSER_LAUNCH_ARGS: JSON.stringify(lease.image.playwright.launchArgs),
        REINTERSECT_PREVIEW_PROXY_ROOT: previewRoot,
        PLAYWRIGHT_BROWSERS_PATH: lease.image.playwright.browsersPath,
      },
      ownership: "background",
    }),
  );
  yield* runClient({ lease, client: runtime.client, request: PING }).pipe(
    Effect.filterOrFail(isHealthy, () =>
      browserUnavailable({
        message: "The sandbox browser did not start.",
        suggestedRecovery: RETRY_RECOVERY,
      }),
    ),
    Effect.retry(
      Schedule.intersect(
        Schedule.spaced(DAEMON_PING_SPACING),
        Schedule.recurs(DAEMON_PING_ATTEMPTS),
      ).pipe(Schedule.jittered),
    ),
  );

  return probe._tag === "TimedOut" ? ("restarted" as const) : ("started" as const);
});

interface BrowserOpOptions {
  readonly lease: CodingSandboxLease;
  readonly request: BrowserRequest;
}

export const browserOp = Effect.fn("codingBrowser.op")(function* ({
  lease,
  request,
}: BrowserOpOptions) {
  const { root: previewRoot } = yield* previewPublicConfiguration;
  const runtime = yield* browserRuntime(lease);

  yield* Effect.annotateCurrentSpan({ "browser.op": request.op });
  const first = yield* runClient({ lease, client: runtime.client, request });
  const outcome =
    first._tag === "NotRunning"
      ? yield* ensureBrowserDaemon({ lease, previewRoot }).pipe(
          Effect.andThen(runClient({ lease, client: runtime.client, request })),
        )
      : first;

  return yield* Match.value(outcome).pipe(
    Match.tagsExhaustive({
      Response: ({ response }) =>
        response.ok && "result" in response
          ? Effect.succeed(response.result)
          : Effect.fail(
              response.ok
                ? browserUnavailable({
                    message: "The browser returned an unreadable result.",
                    suggestedRecovery: RETRY_RECOVERY,
                  })
                : browserFailure(response.error),
            ),
      NotRunning: () =>
        Effect.fail(
          browserUnavailable({
            message: "The sandbox browser stopped before it answered.",
            suggestedRecovery: RETRY_RECOVERY,
          }),
        ),
      TimedOut: () =>
        ensureBrowserDaemon({ lease, previewRoot }).pipe(
          Effect.flatMap((state) =>
            Effect.fail(
              browserFailure({
                code: "TIMEOUT",
                message:
                  state === "restarted"
                    ? "The browser hung and was restarted with a fresh session."
                    : "The browser did not finish this step in time.",
              }),
            ),
          ),
        ),
      Crashed: ({ stderr }) =>
        Effect.fail(
          browserUnavailable({
            message: "The sandbox browser client failed.",
            suggestedRecovery: RETRY_RECOVERY,
            stderr,
          }),
        ),
    }),
  );
});
