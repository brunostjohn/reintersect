export const COMMAND_RUNTIME_DIR = "/vercel/sandbox/.reintersect";
export const COMMAND_RUNNER_PATH = `${COMMAND_RUNTIME_DIR}/command-runner.mjs`;
export const COMMAND_INPUT_PATH = `${COMMAND_RUNTIME_DIR}/command-input.mjs`;
export const COMMAND_RUNNER_HASH_PATH = `${COMMAND_RUNTIME_DIR}/command-runner.hash`;

export const commandDirectory = (commandId: string) =>
  `${COMMAND_RUNTIME_DIR}/commands/${commandId}`;

export const COMMAND_RUNNER_SOURCE = `
import { spawn } from "node:child_process";
import { createWriteStream } from "node:fs";
import { mkdir, rename, rm, writeFile } from "node:fs/promises";
import { createServer } from "node:net";
import { StringDecoder } from "node:string_decoder";

const [commandId, cwd, encodedCommand] = process.argv.slice(2);
const root = ${JSON.stringify(COMMAND_RUNTIME_DIR)};
const directory = \`\${root}/commands/\${commandId}\`;
const socketPath = \`\${directory}/stdin.sock\`;
const outputPath = \`\${directory}/output.ndjson\`;
const statusPath = \`\${directory}/status.json\`;
const maxOutputBytes = 16 * 1024 * 1024;
const maxOutputLines = 100000;
const outputFrameBytes = 16 * 1024;

await mkdir(directory, { recursive: true });
await rm(socketPath, { force: true });

const command = Buffer.from(encodedCommand, "base64").toString("utf8");
const output = createWriteStream(outputPath, { flags: "a" });
const childEnvironment = { ...process.env };
const sensitiveValues = JSON.parse(
  Buffer.from(childEnvironment.REINTERSECT_SENSITIVE_VALUES ?? "W10=", "base64").toString("utf8"),
).filter((value) => value.length > 0).sort((left, right) => right.length - left.length);
const replacements = [
  ...sensitiveValues.map((value) => ({ value, replacement: "[Redacted]" })),
  { value: "/vercel/sandbox", replacement: "/reintersect/sandbox" },
].sort((left, right) => right.value.length - left.value.length);
delete childEnvironment.REINTERSECT_SENSITIVE_VALUES;
const child = spawn("/bin/sh", ["-lc", command], {
  cwd,
  detached: true,
  env: childEnvironment,
  stdio: ["pipe", "pipe", "pipe"],
});
let childClosed = false;
child.stdin.on("error", () => {});

const pending = { stdout: "", stderr: "" };
const decoders = { stdout: new StringDecoder("utf8"), stderr: new StringDecoder("utf8") };
let outputBytes = 0;
let outputLines = 0;
let outputEndsWithNewline = true;
let outputLimitExceeded = false;

const lineCount = (text) => {
  if (text.length === 0) return outputLines;

  const newlines = text.match(/\\n/g)?.length ?? 0;
  const previousTrailingLine = outputBytes > 0 && !outputEndsWithNewline ? 1 : 0;
  const appendedTrailingLine = text.endsWith("\\n") ? 0 : 1;

  return outputLines + newlines + appendedTrailingLine - previousTrailingLine;
};

const safeCodePointEnd = (text, end) => {
  const previous = text.charCodeAt(end - 1);
  const current = text.charCodeAt(end);
  const splitsSurrogatePair =
    end > 0 &&
    end < text.length &&
    previous >= 0xd800 &&
    previous <= 0xdbff &&
    current >= 0xdc00 &&
    current <= 0xdfff;

  return splitsSurrogatePair ? end - 1 : end;
};

const prefixWithinLimits = (text, frameByteLimit = Number.POSITIVE_INFINITY) => {
  let low = 0;
  let high = text.length;
  let best = 0;

  while (low <= high) {
    const middle = Math.floor((low + high) / 2);
    const end = safeCodePointEnd(text, middle);
    const candidate = text.slice(0, end);
    const fits =
      Buffer.byteLength(candidate) <= frameByteLimit &&
      outputBytes + Buffer.byteLength(candidate) <= maxOutputBytes &&
      lineCount(candidate) <= maxOutputLines;
    if (fits) {
      best = Math.max(best, end);
      low = middle + 1;
    } else {
      high = middle - 1;
    }
  }

  return text.slice(0, best);
};

const stopForOutputLimit = () => {
  if (outputLimitExceeded) return;
  outputLimitExceeded = true;

  try {
    process.kill(-child.pid, "SIGTERM");
    setTimeout(() => {
      try {
        process.kill(-child.pid, "SIGKILL");
      } catch {}
    }, 5000).unref();
  } catch {}
};

const writeOutput = (stream, text) => {
  let remaining = text;

  while (remaining.length > 0 && !outputLimitExceeded) {
    const frame = prefixWithinLimits(remaining, outputFrameBytes);
    if (frame.length === 0) {
      stopForOutputLimit();
      break;
    }

    output.write(JSON.stringify({ stream, data: Buffer.from(frame).toString("base64") }) + "\\n");
    outputBytes += Buffer.byteLength(frame);
    outputLines = lineCount(frame);
    outputEndsWithNewline = frame.endsWith("\\n");
    remaining = remaining.slice(frame.length);
    if (remaining.length > 0 && prefixWithinLimits(remaining[0]).length === 0) {
      stopForOutputLimit();
    }
  }
};

const record = (stream, data, final = false) => {
  pending[stream] += final ? decoders[stream].end(data) : decoders[stream].write(data);
  let remaining = pending[stream];
  let redacted = "";

  while (remaining.length > 0) {
    const match = replacements.find(({ value }) => remaining.startsWith(value));
    if (match !== undefined) {
      redacted += match.replacement;
      remaining = remaining.slice(match.value.length);
      continue;
    }
    if (!final && replacements.some(({ value }) => value.startsWith(remaining))) break;

    redacted += remaining[0];
    remaining = remaining.slice(1);
  }

  pending[stream] = remaining;
  if (redacted.length > 0) {
    writeOutput(stream, redacted);
  }
};

child.stdout.on("data", (data) => {
  record("stdout", data);
});
child.stderr.on("data", (data) => {
  record("stderr", data);
});
let spawnError;
const resultPromise = new Promise((resolve) => {
  child.once("error", (error) => {
    spawnError = error.message;
  });
  child.once("close", (exitCode, signal) => {
    childClosed = true;
    resolve({ error: spawnError, exitCode, signal });
  });
});

for (const signal of ["SIGHUP", "SIGINT", "SIGQUIT", "SIGTERM"]) {
  process.on(signal, () => {
    try {
      process.kill(-child.pid, signal);
      setTimeout(() => {
        try {
          process.kill(-child.pid, "SIGKILL");
        } catch {}
      }, 5000).unref();
    } catch {}
  });
}

const server = createServer((connection) => {
  connection.on("error", () => {});
  if (childClosed || child.stdin.destroyed) {
    connection.destroy();
    return;
  }

  connection.pipe(child.stdin, { end: false });
});
await new Promise((resolve, reject) => {
  server.once("error", reject);
  server.listen(socketPath, resolve);
});

const result = { ...(await resultPromise), outputLimitExceeded };

server.close();
await rm(socketPath, { force: true });
record("stdout", Buffer.alloc(0), true);
record("stderr", Buffer.alloc(0), true);
await new Promise((resolve) => output.end(resolve));
const temporaryStatusPath = statusPath + ".tmp";
await writeFile(temporaryStatusPath, JSON.stringify(result));
await rename(temporaryStatusPath, statusPath);
process.exitCode = result.exitCode ?? 1;
`;

export const COMMAND_INPUT_SOURCE = `
import { connect } from "node:net";

const [socketPath, encodedInput] = process.argv.slice(2);
const input = Buffer.from(encodedInput, "base64");

await new Promise((resolve, reject) => {
  const socket = connect(socketPath);
  socket.once("error", reject);
  socket.once("connect", () => socket.end(input, resolve));
});
`;
