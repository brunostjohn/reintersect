import { Duration, Schema } from "effect";
import { COMMAND_RUNTIME_DIR } from "./codingCommandRunner";

export const BROWSER_STATE_DIR = `${COMMAND_RUNTIME_DIR}/browser`;
export const BROWSER_SOCKET_PATH = `${BROWSER_STATE_DIR}/daemon.sock`;
export const BROWSER_PID_PATH = `${BROWSER_STATE_DIR}/daemon.pid`;

export const CLIENT_EXIT_CONNECT_FAILED = 3;
export const CLIENT_KILLED_EXIT_CODES: ReadonlyArray<number> = [124, 137, -1];

export const SCRIPT_GRACE = Duration.seconds(15);
export const DAEMON_PING_ATTEMPTS = 20;
export const DAEMON_PING_SPACING = Duration.millis(250);

export const BrowserOp = Schema.Literal(
  "ping",
  "navigate",
  "openPreview",
  "back",
  "snapshot",
  "find",
  "click",
  "type",
  "fillForm",
  "pressKey",
  "hover",
  "selectOption",
  "drag",
  "waitFor",
  "screenshot",
  "console",
  "requests",
  "request",
  "resize",
  "emulateMedia",
  "handleDialog",
  "evaluate",
  "tabs",
  "close",
  "evalScript",
  "runScriptFile",
);
export type BrowserOp = typeof BrowserOp.Type;

export const BrowserErrorCode = Schema.Literal(
  "STALE_REF",
  "DIALOG_OPEN",
  "NO_DIALOG",
  "NO_TAB",
  "TAB_NOT_FOUND",
  "INVALID_PARAMS",
  "TIMEOUT",
  "NAVIGATION",
  "SCRIPT_FAILED",
  "PROXY_UNAVAILABLE",
  "INTERNAL",
);
export type BrowserErrorCode = typeof BrowserErrorCode.Type;

const OP_TIMEOUTS: Record<Exclude<BrowserOp, "evalScript" | "runScriptFile">, Duration.Duration> = {
  ping: Duration.seconds(15),
  navigate: Duration.seconds(90),
  openPreview: Duration.seconds(90),
  back: Duration.seconds(30),
  snapshot: Duration.seconds(15),
  find: Duration.seconds(15),
  click: Duration.seconds(30),
  type: Duration.seconds(30),
  fillForm: Duration.seconds(30),
  pressKey: Duration.seconds(30),
  hover: Duration.seconds(30),
  selectOption: Duration.seconds(30),
  drag: Duration.seconds(30),
  waitFor: Duration.seconds(45),
  screenshot: Duration.seconds(30),
  console: Duration.seconds(15),
  requests: Duration.seconds(15),
  request: Duration.seconds(15),
  resize: Duration.seconds(30),
  emulateMedia: Duration.seconds(30),
  handleDialog: Duration.seconds(30),
  evaluate: Duration.seconds(30),
  tabs: Duration.seconds(30),
  close: Duration.seconds(30),
};

export interface BrowserRequest {
  readonly op: BrowserOp;
  readonly params: object;
  readonly timeoutMs?: number;
}

export const browserOpTimeoutMs = ({ op, timeoutMs }: BrowserRequest) => {
  if (timeoutMs !== undefined) return timeoutMs;
  if (op === "evalScript" || op === "runScriptFile") return Duration.toMillis(SCRIPT_GRACE);

  return Duration.toMillis(OP_TIMEOUTS[op]);
};

export const scriptTimeoutMs = (timeoutSeconds: number) =>
  Duration.toMillis(Duration.sum(Duration.seconds(timeoutSeconds), SCRIPT_GRACE));

export const BrowserDaemonError = Schema.Struct({
  code: BrowserErrorCode,
  message: Schema.String,
  context: Schema.optional(Schema.Unknown),
});
export type BrowserDaemonError = typeof BrowserDaemonError.Type;

const BrowserResultFileResponse = Schema.Struct({
  id: Schema.String,
  ok: Schema.Literal(true),
  resultFile: Schema.String,
});

const BrowserSuccessResponse = Schema.Struct({
  id: Schema.String,
  ok: Schema.Literal(true),
  result: Schema.Unknown,
});

const BrowserFailureResponse = Schema.Struct({
  id: Schema.String,
  ok: Schema.Literal(false),
  error: BrowserDaemonError,
});

export const BrowserResponse = Schema.Union(
  BrowserResultFileResponse,
  BrowserSuccessResponse,
  BrowserFailureResponse,
);
export type BrowserResponse = typeof BrowserResponse.Type;

export const BrowserResponseLine = Schema.parseJson(BrowserResponse);

export interface BrowserFailureShape {
  readonly code: "BROWSER_FAILED" | "BROWSER_UNAVAILABLE" | "SCRIPT_FAILED";
  readonly message: string;
  readonly suggestedRecovery: string;
}

export const BROWSER_FAILURE_BY_CODE: Record<BrowserErrorCode, BrowserFailureShape> = {
  STALE_REF: {
    code: "BROWSER_FAILED",
    message: "That ref is not in the current page snapshot.",
    suggestedRecovery: "Call BrowserSnapshot and reuse a ref it returns.",
  },
  DIALOG_OPEN: {
    code: "BROWSER_FAILED",
    message: "A dialog is open on the page.",
    suggestedRecovery: "Call BrowserHandleDialog first.",
  },
  NO_DIALOG: {
    code: "BROWSER_FAILED",
    message: "No dialog is open on the page.",
    suggestedRecovery: "Continue without BrowserHandleDialog.",
  },
  NO_TAB: {
    code: "BROWSER_FAILED",
    message: "No page is open in the browser.",
    suggestedRecovery: "Call BrowserOpenPreview or BrowserNavigate first.",
  },
  TAB_NOT_FOUND: {
    code: "BROWSER_FAILED",
    message: "No tab has that index.",
    suggestedRecovery: "Call BrowserTabs with action list and use an index it returns.",
  },
  INVALID_PARAMS: {
    code: "BROWSER_FAILED",
    message: "The browser rejected these parameters.",
    suggestedRecovery: "Read the context, adjust the call, and try again.",
  },
  TIMEOUT: {
    code: "BROWSER_FAILED",
    message: "The page did not settle in time.",
    suggestedRecovery:
      "The page did not settle; check BrowserConsoleMessages and BrowserNetworkRequests, or BrowserWaitFor.",
  },
  NAVIGATION: {
    code: "BROWSER_FAILED",
    message: "The browser could not open that page.",
    suggestedRecovery: "Check the URL and that the server is running, then retry.",
  },
  SCRIPT_FAILED: {
    code: "SCRIPT_FAILED",
    message: "The Playwright script failed.",
    suggestedRecovery:
      "Fix the script from the error in context, or use a Browser* tool instead. Scripts run in Node, not in the page: document and window only exist inside page.evaluate.",
  },
  PROXY_UNAVAILABLE: {
    code: "BROWSER_UNAVAILABLE",
    message: "The public-origin proxy is not available in this sandbox.",
    suggestedRecovery: "Open the preview with origin loopback.",
  },
  INTERNAL: {
    code: "BROWSER_UNAVAILABLE",
    message: "The sandbox browser failed.",
    suggestedRecovery:
      "Retry once. If it keeps failing, use RunCode with Playwright for this check.",
  },
};
