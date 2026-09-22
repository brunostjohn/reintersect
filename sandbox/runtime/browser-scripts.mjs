import { format } from "node:util";
import { pathToFileURL } from "node:url";
import {
  BrowserOpError,
  CONSOLE_TEXT_LIMIT,
  EVALUATE_RESULT_MAX_CHARS,
  REMOTE_DEBUGGING_PORT,
  SCRIPT_LOG_LIMIT,
} from "./browser-protocol.mjs";

const AsyncFunction = (async () => undefined).constructor;
const CAPTURED_METHODS = ["log", "info", "warn", "error"];
const DEFAULT_TIMEOUT_MS = 30_000;
const STACK_FRAMES = 5;
const RUNTIME_URL = new URL(".", import.meta.url).href;
const EVAL_FRAME = /\(eval at .*?, <anonymous>:(\d+:\d+)\)/;

const invalid = (message) => {
  throw new BrowserOpError("INVALID_PARAMS", message);
};

const scopeFor = (session, page) => ({
  page,
  context: session.context,
  browser: session.browser,
  playwright: session.playwright,
  cdp: () => session.context.newCDPSession(page),
  CDP: session.CDP,
  remoteDebuggingPort: REMOTE_DEBUGGING_PORT,
});

const captureConsole = (logs) => {
  const originals = CAPTURED_METHODS.map((method) => [method, console[method]]);

  for (const method of CAPTURED_METHODS) {
    console[method] = (...args) => {
      if (logs.length < SCRIPT_LOG_LIMIT)
        logs.push(`[${method}] ${format(...args)}`.slice(0, CONSOLE_TEXT_LIMIT));
    };
  }

  return () => {
    for (const [method, original] of originals) console[method] = original;
  };
};

const withDeadline = (work, timeoutMs) => {
  const deadline = Promise.withResolvers();
  const timer = setTimeout(
    () =>
      deadline.reject(
        new BrowserOpError("TIMEOUT", `The script did not finish within ${timeoutMs}ms`),
      ),
    timeoutMs,
  );

  return Promise.race([work, deadline.promise]).finally(() => clearTimeout(timer));
};

const encodeValue = (value) => {
  try {
    return JSON.stringify(value) ?? "undefined";
  } catch {
    return String(value);
  }
};

export const serializeValue = (value) => {
  const encoded = encodeValue(value);

  return {
    value: encoded.slice(0, EVALUATE_RESULT_MAX_CHARS),
    valueTruncated: encoded.length > EVALUATE_RESULT_MAX_CHARS,
  };
};

const scriptFailure = (error) => {
  if (error instanceof BrowserOpError) return error;

  const message = error instanceof Error ? error.message : String(error);
  const frames = (error instanceof Error ? (error.stack ?? "") : "")
    .split("\n")
    .map((line) => line.trim().replace(EVAL_FRAME, "(script:$1)"))
    .filter(
      (line) =>
        line.startsWith("at ") && !line.includes(RUNTIME_URL) && !line.includes("node:internal"),
    )
    .slice(0, STACK_FRAMES);

  return new BrowserOpError("SCRIPT_FAILED", message, { stack: frames });
};

const runWithScope = async (session, page, params, invoke) => {
  const timeoutMs =
    Number.isFinite(params.timeoutMs) && params.timeoutMs > 0
      ? params.timeoutMs
      : DEFAULT_TIMEOUT_MS;
  const logs = [];
  const startedAt = Date.now();
  const restore = captureConsole(logs);

  try {
    const value = await withDeadline(
      Promise.resolve().then(() => invoke(scopeFor(session, page))),
      timeoutMs,
    );

    return { ...serializeValue(value), logs, durationMs: Date.now() - startedAt };
  } catch (error) {
    throw scriptFailure(error);
  } finally {
    restore();
  }
};

export const runScriptSource = (session, page, params) => {
  const script =
    typeof params.script === "string" && params.script.trim().length > 0
      ? params.script
      : invalid("script must be a non-empty string");

  return runWithScope(session, page, params, (scope) =>
    new AsyncFunction("scope", `return (${script})(scope)`)(scope),
  );
};

export const runScriptFile = (session, page, params) => {
  const filePath =
    typeof params.filePath === "string" && params.filePath.startsWith("/")
      ? params.filePath
      : invalid("filePath must be an absolute path");

  return runWithScope(session, page, params, async (scope) => {
    const module = await import(`${pathToFileURL(filePath).href}?run=${Date.now()}`);

    if (typeof module.default !== "function")
      invalid("The script file must export a default function");

    return module.default(scope);
  });
};
