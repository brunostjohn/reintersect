import { type ChildProcess, spawn } from "node:child_process";
import { mkdir, mkdtemp, rm, symlink, writeFile } from "node:fs/promises";
import { createRequire } from "node:module";
import { tmpdir } from "node:os";
import { dirname, join } from "node:path";
import { afterEach, describe, expect, it } from "vitest";
import { harnessBootstraps } from "./bootstrap";

interface ScriptStep {
  readonly delayMs?: number;
  readonly message: Record<string, unknown>;
}

interface BridgeEvent {
  readonly type: string;
  readonly delta?: string;
  readonly at: number;
}

const SESSION_ID = "fake-session";

const FAKE_SDK = `
const steps = JSON.parse(process.env.FAKE_CLAUDE_SCRIPT ?? "[]");
const sleep = (ms) => new Promise((resolve) => setTimeout(resolve, ms));
export function query({ prompt }) {
  const queue = [];
  let waiting;
  let done = false;
  const push = (item) => {
    if (waiting) {
      const resolve = waiting;
      waiting = undefined;
      resolve(item);
    } else queue.push(item);
  };
  (async () => {
    const input = prompt[Symbol.asyncIterator]();
    await input.next();
    for (const step of steps) {
      if (step.delayMs) await sleep(step.delayMs);
      if (done) return;
      push({ done: false, value: step.message });
    }
  })();
  const finish = () => {
    done = true;
    push({ done: true, value: undefined });
  };
  const iterator = {
    next: () =>
      queue.length > 0
        ? Promise.resolve(queue.shift())
        : done
          ? Promise.resolve({ done: true, value: undefined })
          : new Promise((resolve) => (waiting = resolve)),
    return: async () => {
      finish();
      return { done: true, value: undefined };
    },
    interrupt: async () => finish(),
    [Symbol.asyncIterator]() {
      return iterator;
    },
  };
  return iterator;
}
`;

const FAKE_MCP = `export class McpServer {}
`;

const BRIDGE_DEPENDENCIES = ["ws", "zod"] as const;

const require = createRequire(import.meta.url);

const packageRoot = (name: string) => {
  const entry = require.resolve(`${name}/package.json`, {
    paths: [dirname(require.resolve("@ai-sdk/harness-claude-code"))],
  });

  return dirname(entry);
};

const bridgeSource = () => {
  const file = harnessBootstraps.claudeCode.files.find(({ path }) => path.endsWith("bridge.mjs"));
  if (file === undefined) throw new Error("The Claude Code bootstrap has no bridge");

  return file.content;
};

const system = (subtype: string, fields: Record<string, unknown> = {}) => ({
  type: "system",
  subtype,
  session_id: SESSION_ID,
  ...fields,
});

const streamEvent = (event: Record<string, unknown>) => ({
  type: "stream_event",
  session_id: SESSION_ID,
  parent_tool_use_id: null,
  event,
});

const assistantText = (text: string): ReadonlyArray<ScriptStep> => [
  {
    message: streamEvent({
      type: "content_block_start",
      index: 0,
      content_block: { type: "text" },
    }),
  },
  {
    message: streamEvent({
      type: "content_block_delta",
      index: 0,
      delta: { type: "text_delta", text },
    }),
  },
  { message: streamEvent({ type: "content_block_stop", index: 0 }) },
  {
    message: {
      type: "assistant",
      session_id: SESSION_ID,
      parent_tool_use_id: null,
      message: { id: `msg-${text}`, role: "assistant", content: [{ type: "text", text }] },
    },
  },
];

const result = (text: string) => ({
  type: "result",
  subtype: "success",
  is_error: false,
  result: text,
  session_id: SESSION_ID,
  usage: { input_tokens: 1, output_tokens: 1 },
});

const running: Array<ChildProcess> = [];
const directories: Array<string> = [];

afterEach(async () => {
  for (const child of running.splice(0)) child.kill("SIGKILL");
  await Promise.all(
    directories.splice(0).map((path) => rm(path, { recursive: true, force: true })),
  );
});

const startBridge = async (script: ReadonlyArray<ScriptStep>) => {
  const root = await mkdtemp(join(tmpdir(), "claude-bridge-"));
  directories.push(root);

  const sdk = join(root, "node_modules", "@anthropic-ai", "claude-agent-sdk");
  await mkdir(sdk, { recursive: true });
  await writeFile(
    join(sdk, "package.json"),
    JSON.stringify({ name: "@anthropic-ai/claude-agent-sdk", type: "module", main: "index.mjs" }),
  );
  await writeFile(join(sdk, "index.mjs"), FAKE_SDK);
  const mcp = join(root, "node_modules", "@modelcontextprotocol", "sdk");
  await mkdir(join(mcp, "server"), { recursive: true });
  await writeFile(
    join(mcp, "package.json"),
    JSON.stringify({
      name: "@modelcontextprotocol/sdk",
      type: "module",
      exports: { "./server/mcp.js": "./server/mcp.js" },
    }),
  );
  await writeFile(join(mcp, "server", "mcp.js"), FAKE_MCP);
  await Promise.all(
    BRIDGE_DEPENDENCIES.map(async (name) => {
      const target = join(root, "node_modules", name);
      await mkdir(dirname(target), { recursive: true });
      await symlink(packageRoot(name), target, "dir");
    }),
  );
  await writeFile(join(root, "bridge.mjs"), bridgeSource());

  const child = spawn(
    process.execPath,
    ["bridge.mjs", "--workdir", root, "--bridge-state-dir", join(root, "state")],
    {
      cwd: root,
      env: {
        ...process.env,
        BRIDGE_WS_PORT: "0",
        BRIDGE_CHANNEL_TOKEN: "",
        FAKE_CLAUDE_SCRIPT: JSON.stringify(script),
      },
      stdio: ["ignore", "pipe", "pipe"],
    },
  );
  running.push(child);

  const port = await new Promise<number>((resolve, reject) => {
    child.once("exit", (code) => reject(new Error(`The bridge exited with ${code}`)));
    child.stdout?.on("data", (chunk: Buffer) => {
      for (const line of chunk.toString("utf8").split("\n")) {
        if (!line.includes("bridge-ready")) continue;
        resolve((JSON.parse(line) as { port: number }).port);
      }
    });
  });

  return port;
};

const runTurn = async (
  script: ReadonlyArray<ScriptStep>,
  env: Record<string, string> = {},
): Promise<ReadonlyArray<BridgeEvent>> => {
  const port = await startBridge(script);
  const socket = new WebSocket(`ws://127.0.0.1:${port}/?agent_bridge_token=`);
  const startedAt = Date.now();
  const events: Array<BridgeEvent> = [];

  await new Promise<void>((resolve, reject) => {
    socket.addEventListener("open", () =>
      socket.send(JSON.stringify({ type: "start", prompt: "Go", env, tools: [], mcpServers: {} })),
    );
    socket.addEventListener("message", ({ data }) => {
      const event = JSON.parse(String(data)) as Omit<BridgeEvent, "at">;
      events.push({ ...event, at: Date.now() - startedAt });
      if (event.type === "finish" || event.type === "error") resolve();
    });
    socket.addEventListener("error", () => reject(new Error("The bridge socket failed")));
  });
  socket.close();

  return events;
};

const texts = (events: ReadonlyArray<BridgeEvent>) =>
  events.flatMap(({ type, delta }) => (type === "text-delta" && delta ? [delta] : []));

const typesOf = (events: ReadonlyArray<BridgeEvent>) => events.map(({ type }) => type);

describe("Claude Code bridge", () => {
  it("keeps the turn open until Claude Code is idle so a background agent can wake it", async () => {
    const events = await runTurn([
      { message: system("init", { model: "claude-test" }) },
      { message: system("session_state_changed", { state: "running" }) },
      ...assistantText("Started a background agent."),
      { message: system("task_started", { task_id: "task-1", description: "Research" }) },
      { message: result("first") },
      { delayMs: 400, message: system("task_progress", { task_id: "task-1", description: "x" }) },
      { message: system("task_notification", { task_id: "task-1", status: "completed" }) },
      ...assistantText("The agent finished."),
      { message: result("second") },
      { delayMs: 50, message: system("session_state_changed", { state: "idle" }) },
    ]);

    expect(texts(events).join("")).toContain("The agent finished.");
    expect(typesOf(events)).not.toContain("error");
    expect(typesOf(events).at(-1)).toBe("finish");
    expect(events.at(-1)?.at ?? 0).toBeGreaterThanOrEqual(400);
  }, 30_000);

  it("ends on the first result when Claude Code reports no session state", async () => {
    const events = await runTurn([
      { message: system("init", { model: "claude-test" }) },
      ...assistantText("Done."),
      { message: result("only") },
      { delayMs: 2000, message: system("status", { status: "requesting" }) },
      ...assistantText("Never seen."),
    ]);

    expect(texts(events).join("")).toBe("Done.");
    expect(typesOf(events).at(-1)).toBe("finish");
  }, 30_000);

  it("stops waiting for background work at the ceiling", async () => {
    const events = await runTurn(
      [
        { message: system("init", { model: "claude-test" }) },
        { message: system("session_state_changed", { state: "running" }) },
        ...assistantText("Waiting."),
        { message: result("first") },
      ],
      { HARNESS_BACKGROUND_WAIT_CEILING_MS: "300" },
    );

    expect(typesOf(events).at(-1)).toBe("finish");
    expect(typesOf(events)).not.toContain("error");
    expect(events.at(-1)?.at ?? 0).toBeGreaterThanOrEqual(300);
  }, 30_000);

  it("keeps going when a background task fails", async () => {
    const events = await runTurn([
      { message: system("init", { model: "claude-test" }) },
      { message: system("session_state_changed", { state: "running" }) },
      { message: system("task_started", { task_id: "task-1", description: "Research" }) },
      { message: result("first") },
      {
        message: system("task_updated", {
          task_id: "task-1",
          patch: { status: "failed", error: "boom" },
        }),
      },
      ...assistantText("Recovered."),
      { message: result("second") },
      { message: system("session_state_changed", { state: "idle" }) },
    ]);

    expect(typesOf(events)).not.toContain("error");
    expect(texts(events).join("")).toContain("Recovered.");
  }, 30_000);

  it("keeps the answer when a background follow-up fails after it", async () => {
    const events = await runTurn([
      { message: system("init", { model: "claude-test" }) },
      { message: system("session_state_changed", { state: "running" }) },
      ...assistantText("Here is the answer."),
      { message: result("first") },
      {
        message: {
          type: "result",
          subtype: "error_during_execution",
          is_error: true,
          errors: ["The follow-up request failed."],
          session_id: SESSION_ID,
        },
      },
    ]);

    expect(texts(events).join("")).toBe("Here is the answer.");
    expect(typesOf(events)).not.toContain("error");
    expect(typesOf(events).at(-1)).toBe("finish");
  }, 30_000);

  it("lets Claude Code retry an expired credential instead of failing the turn", async () => {
    const events = await runTurn([
      { message: system("init", { model: "claude-test" }) },
      {
        message: system("api_retry", {
          attempt: 1,
          max_retries: 2,
          retry_delay_ms: 500,
          error_status: 401,
          error: "authentication_failed",
        }),
      },
      ...assistantText("Still here."),
      { message: result("only") },
    ]);

    expect(typesOf(events)).not.toContain("error");
    expect(texts(events).join("")).toBe("Still here.");
  }, 30_000);
});
