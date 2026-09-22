export const BROWSER_SOCKET_FILE = "daemon.sock";
export const BROWSER_PID_FILE = "daemon.pid";
export const BROWSER_SCREENSHOT_DIR = "screenshots";
export const BROWSER_RESULT_DIR = "results";

export const IDLE_MS = 300_000;
export const SNAPSHOT_MAX_CHARS = 50_000;
export const INLINE_RESULT_MAX_BYTES = 32_768;
export const CONSOLE_RING_SIZE = 200;
export const REQUEST_RING_SIZE = 500;
export const NEW_CONSOLE_LIMIT = 20;
export const CONSOLE_TEXT_LIMIT = 500;
export const EVALUATE_RESULT_MAX_CHARS = 20_000;
export const SCRIPT_LOG_LIMIT = 50;
export const FIND_MATCH_LIMIT = 50;
export const BODY_MAX_CHARS = 50_000;
export const SCREENSHOT_KEEP = 40;
export const MODEL_IMAGE_MAX_EDGE = 1568;
export const REMOTE_DEBUGGING_PORT = 9223;
export const ACTION_TIMEOUT_MS = 5_000;
export const NAVIGATION_TIMEOUT_MS = 60_000;
export const COMPLETION_CAP_MS = 10_000;
export const SETTLE_MS = 1_000;

export const OPS = [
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
];

export const ERROR_CODES = [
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
];

export const CLIENT_EXIT_OK = 0;
export const CLIENT_EXIT_OP_ERROR = 2;
export const CLIENT_EXIT_CONNECT_FAILED = 3;

export const encodeLine = (value) => `${JSON.stringify(value)}\n`;

export const readLine = (socket) =>
  new Promise((resolve, reject) => {
    let buffered = "";
    const onData = (chunk) => {
      buffered += chunk.toString("utf8");
      const newline = buffered.indexOf("\n");
      if (newline === -1) return;
      cleanup();
      resolve(buffered.slice(0, newline));
    };
    const onEnd = () => {
      cleanup();
      if (buffered.length > 0) resolve(buffered);
      else reject(new Error("socket closed before a line arrived"));
    };
    const onError = (error) => {
      cleanup();
      reject(error);
    };
    const cleanup = () => {
      socket.off("data", onData);
      socket.off("end", onEnd);
      socket.off("error", onError);
    };
    socket.on("data", onData);
    socket.on("end", onEnd);
    socket.on("error", onError);
  });

export class BrowserOpError extends Error {
  constructor(code, message, context) {
    super(message);
    this.name = "BrowserOpError";
    this.code = code;
    this.context = context;
  }
}
