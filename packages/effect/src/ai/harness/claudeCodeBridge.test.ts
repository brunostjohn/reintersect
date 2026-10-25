import { type ChildProcess, spawn } from "node:child_process";
import { mkdir, mkdtemp, rm, symlink, writeFile } from "node:fs/promises";
import { createRequire } from "node:module";
import { tmpdir } from "node:os";
import { dirname, join } from "node:path";
import { afterEach, describe, expect, it } from "vitest";
import { harnessBootstraps } from "./bootstrap";

interface ScriptStep {
  readonly delayMs?: number;
  readonly message?: Record<string, unknown>;
  readonly awaitInput?: true;
  readonly lifecycle?: "completed";
}

interface BridgeEvent {
  readonly type: string;
  readonly delta?: string;
  readonly accepted?: boolean;
  readonly rawValue?: Readonly<Record<string, unknown>>;
  readonly at: number;
}

interface AfterWait {
  readonly delayMs: number;
  readonly message: Record<string, unknown>;
}

interface RunTurnOptions {
  readonly env?: Record<string, string>;
  readonly afterWait?: AfterWait;
}

interface BackgroundTask {
  readonly task_id: string;
  readonly task_type: string;
  readonly description: string;
}

const SESSION_ID = "fake-session";
const WAIT_RAW_TYPE = "reintersect_harness_wait";

const FAKE_SDK = `
const steps = JSON.parse(process.env.FAKE_CLAUDE_SCRIPT ?? "[]");
const sleep = (ms) => new Promise((resolve) => setTimeout(resolve, ms));
const lifecycle = (command_uuid, state) => ({
  type: "command_lifecycle",
  command_uuid,
  state,
  session_id: "${SESSION_ID}",
});
export function query({ prompt, options }) {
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
    let commandUuid;
    for (const step of steps) {
      if (step.delayMs) await sleep(step.delayMs);
      if (done) return;
      if (step.awaitInput) {
        const next = await input.next();
        if (done || next.done) return;
        commandUuid = next.value.uuid;
        push({ done: false, value: lifecycle(commandUuid, "started") });
        continue;
      }
      push({ done: false, value: step.lifecycle ? lifecycle(commandUuid, step.lifecycle) : step.message });
    }
  })();
  const finish = () => {
    done = true;
    push({ done: true, value: undefined });
  };
  options?.abortController?.signal.addEventListener("abort", finish, { once: true });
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

const sessionState = (state: "running" | "idle"): ScriptStep => ({
  message: system("session_state_changed", { state }),
});

const delayed = (
  delayMs: number,
  [first, ...rest]: ReadonlyArray<ScriptStep>,
): ReadonlyArray<ScriptStep> => [{ ...first, delayMs }, ...rest];

const startTask = (task: BackgroundTask, toolName: string): ReadonlyArray<ScriptStep> => [
  {
    message: {
      type: "assistant",
      session_id: SESSION_ID,
      parent_tool_use_id: null,
      message: {
        id: `msg-${task.task_id}`,
        role: "assistant",
        content: [
          {
            type: "tool_use",
            id: `toolu-${task.task_id}`,
            name: toolName,
            input: { description: task.description },
          },
        ],
      },
    },
  },
  { message: system("background_tasks_changed", { tasks: [task] }) },
  {
    message: system("task_started", {
      ...task,
      tool_use_id: `toolu-${task.task_id}`,
      is_backgrounded: true,
    }),
  },
  {
    message: {
      type: "user",
      session_id: SESSION_ID,
      parent_tool_use_id: null,
      message: {
        role: "user",
        content: [
          {
            type: "tool_result",
            tool_use_id: `toolu-${task.task_id}`,
            content: `${toolName} started`,
          },
        ],
      },
    },
  },
];

const endTask = (task: BackgroundTask): ReadonlyArray<ScriptStep> => [
  { message: system("background_tasks_changed", { tasks: [] }) },
  { message: system("task_updated", { task_id: task.task_id, patch: { status: "completed" } }) },
  {
    message: system("task_notification", {
      task_id: task.task_id,
      tool_use_id: `toolu-${task.task_id}`,
      status: "completed",
      summary: `${task.description} ended`,
    }),
  },
];

const MONITOR: BackgroundTask = {
  task_id: "bmonitor",
  task_type: "local_bash",
  description: "PR checks",
};

const AGENT: BackgroundTask = {
  task_id: "agent-1",
  task_type: "local_agent",
  description: "Research",
};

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

const isWaitEvent = ({ type, rawValue }: Omit<BridgeEvent, "at">) =>
  type === "raw" && rawValue?.type === WAIT_RAW_TYPE;

const isFirstWaiting = (event: Omit<BridgeEvent, "at">, previous: ReadonlyArray<BridgeEvent>) =>
  isWaitEvent(event) &&
  event.rawValue?.state === "waiting" &&
  !previous.some((earlier) => isWaitEvent(earlier) && earlier.rawValue?.state === "waiting");

const runTurn = async (
  script: ReadonlyArray<ScriptStep>,
  { env = {}, afterWait }: RunTurnOptions = {},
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
      if (afterWait !== undefined && isFirstWaiting(event, events)) {
        setTimeout(() => socket.send(JSON.stringify(afterWait.message)), afterWait.delayMs);
      }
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

const waits = (events: ReadonlyArray<BridgeEvent>) =>
  events.flatMap((event) => (isWaitEvent(event) && event.rawValue ? [event.rawValue] : []));

const waitStates = (events: ReadonlyArray<BridgeEvent>) => waits(events).map(({ state }) => state);

const finishedAt = (events: ReadonlyArray<BridgeEvent>) =>
  events.find(({ type }) => type === "finish")?.at ?? Number.NaN;

const MONITOR_WAIT = {
  taskId: MONITOR.task_id,
  toolUseId: `toolu-${MONITOR.task_id}`,
  kind: "monitor",
  description: MONITOR.description,
};

const AGENT_WAIT = {
  taskId: AGENT.task_id,
  toolUseId: `toolu-${AGENT.task_id}`,
  kind: "agent",
  description: AGENT.description,
};

describe("Claude Code bridge", () => {
  it("holds the turn while a Monitor runs and closes after its notification wakes the model", async () => {
    const events = await runTurn([
      { message: system("init", { model: "claude-test" }) },
      sessionState("running"),
      ...startTask(MONITOR, "Monitor"),
      ...assistantText("Watching the checks."),
      { message: result("first") },
      sessionState("idle"),
      ...delayed(400, endTask(MONITOR)),
      { ...sessionState("running"), delayMs: 50 },
      { message: system("init", { model: "claude-test" }) },
      ...assistantText("The checks passed."),
      { message: result("second") },
      sessionState("idle"),
      ...delayed(2000, assistantText("Never seen.")),
    ]);

    expect(texts(events).join("")).toContain("The checks passed.");
    expect(texts(events).join("")).not.toContain("Never seen.");
    expect(typesOf(events)).not.toContain("error");
    expect(typesOf(events).at(-1)).toBe("finish");
    expect(finishedAt(events)).toBeGreaterThanOrEqual(400);
    expect(finishedAt(events)).toBeLessThan(2000);
    expect(waits(events)).toEqual([
      { type: WAIT_RAW_TYPE, state: "waiting", tasks: [MONITOR_WAIT] },
      { type: WAIT_RAW_TYPE, state: "resumed", tasks: [] },
      { type: WAIT_RAW_TYPE, state: "done", tasks: [], reason: "settled" },
    ]);
  }, 30_000);

  it("does not hold the turn for plain background Bash", async () => {
    const devServer = { task_id: "bserver", task_type: "local_bash", description: "Dev server" };
    const events = await runTurn([
      { message: system("init", { model: "claude-test" }) },
      sessionState("running"),
      ...startTask(devServer, "Bash"),
      ...assistantText("Started the server."),
      { message: result("first") },
      sessionState("idle"),
      ...delayed(1500, endTask(devServer)),
      sessionState("running"),
      ...assistantText("Never seen."),
      { message: result("second") },
    ]);

    expect(texts(events).join("")).toBe("Started the server.");
    expect(typesOf(events).at(-1)).toBe("finish");
    expect(finishedAt(events)).toBeLessThan(1500);
    expect(waits(events)).toEqual([]);
  }, 30_000);

  it("holds the turn for a background agent until its notification turn ends", async () => {
    const events = await runTurn([
      { message: system("init", { model: "claude-test" }) },
      sessionState("running"),
      ...startTask(AGENT, "Agent"),
      ...assistantText("Started a background agent."),
      { message: result("first") },
      {
        delayMs: 400,
        message: system("task_progress", { task_id: AGENT.task_id, description: "Reading" }),
      },
      ...endTask(AGENT),
      { message: system("init", { model: "claude-test" }) },
      ...assistantText("The agent finished."),
      { message: result("second") },
      { ...sessionState("idle"), delayMs: 50 },
    ]);

    expect(texts(events).join("")).toContain("The agent finished.");
    expect(typesOf(events)).not.toContain("error");
    expect(typesOf(events).at(-1)).toBe("finish");
    expect(finishedAt(events)).toBeGreaterThanOrEqual(400);
    expect(waitStates(events)).toEqual(["waiting", "resumed", "done"]);
    expect(waits(events)[0]?.tasks).toEqual([AGENT_WAIT]);
  }, 30_000);

  it("resets the wait limit on every event and stops cleanly when it expires", async () => {
    const progress = {
      message: system("task_progress", { task_id: AGENT.task_id, description: "Reading" }),
    };
    const events = await runTurn(
      [
        { message: system("init", { model: "claude-test" }) },
        sessionState("running"),
        ...startTask(AGENT, "Agent"),
        ...assistantText("Researching."),
        { message: result("first") },
        { ...progress, delayMs: 300 },
        { ...progress, delayMs: 300 },
        { ...progress, delayMs: 300 },
        ...delayed(3000, assistantText("Never seen.")),
      ],
      { env: { HARNESS_BACKGROUND_WAIT_CEILING_MS: "400" } },
    );

    expect(typesOf(events)).not.toContain("error");
    expect(typesOf(events).at(-1)).toBe("finish");
    expect(texts(events).join("")).not.toContain("Never seen.");
    expect(finishedAt(events)).toBeGreaterThanOrEqual(1200);
    expect(finishedAt(events)).toBeLessThan(3000);
    expect(waits(events)).toEqual([
      { type: WAIT_RAW_TYPE, state: "waiting", tasks: [AGENT_WAIT] },
      { type: WAIT_RAW_TYPE, state: "done", tasks: [AGENT_WAIT], reason: "limit" },
    ]);
  }, 30_000);

  it("starts a model turn for a message sent while waiting and restarts the wait limit", async () => {
    const events = await runTurn(
      [
        { message: system("init", { model: "claude-test" }) },
        sessionState("running"),
        ...startTask(MONITOR, "Monitor"),
        ...assistantText("Watching."),
        { message: result("first") },
        sessionState("idle"),
        { awaitInput: true },
        sessionState("running"),
        { message: system("init", { model: "claude-test" }) },
        ...assistantText("Still watching."),
        { message: result("steer") },
        { lifecycle: "completed" },
        sessionState("idle"),
        ...delayed(400, endTask(MONITOR)),
        sessionState("running"),
        { message: system("init", { model: "claude-test" }) },
        ...assistantText("The checks passed."),
        { message: result("wake") },
        sessionState("idle"),
      ],
      {
        env: { HARNESS_BACKGROUND_WAIT_CEILING_MS: "600" },
        afterWait: {
          delayMs: 400,
          message: { type: "user-message", messageId: "steer-1", text: "Status?" },
        },
      },
    );

    expect(typesOf(events)).not.toContain("error");
    expect(texts(events).join("")).toContain("Still watching.");
    expect(texts(events).join("")).toContain("The checks passed.");
    expect(events).toContainEqual(
      expect.objectContaining({ type: "user-message-response", accepted: true }),
    );
    expect(waitStates(events)).toEqual(["waiting", "resumed", "waiting", "resumed", "done"]);
    expect(waits(events).at(-1)).toEqual({
      type: WAIT_RAW_TYPE,
      state: "done",
      tasks: [],
      reason: "settled",
    });
  }, 30_000);

  it("stops waiting at once when the turn is aborted", async () => {
    const events = await runTurn(
      [
        { message: system("init", { model: "claude-test" }) },
        sessionState("running"),
        ...startTask(MONITOR, "Monitor"),
        ...assistantText("Watching."),
        { message: result("first") },
        sessionState("idle"),
        ...delayed(5000, endTask(MONITOR)),
        sessionState("running"),
        ...assistantText("Never seen."),
        { message: result("wake") },
        sessionState("idle"),
      ],
      { afterWait: { delayMs: 200, message: { type: "abort" } } },
    );

    expect(typesOf(events)).not.toContain("error");
    expect(texts(events).join("")).not.toContain("Never seen.");
    expect(finishedAt(events)).toBeLessThan(2000);
    expect(waits(events)).toEqual([
      { type: WAIT_RAW_TYPE, state: "waiting", tasks: [MONITOR_WAIT] },
      { type: WAIT_RAW_TYPE, state: "done", tasks: [MONITOR_WAIT], reason: "stopped" },
    ]);
  }, 30_000);

  it("forwards rate limit events unchanged", async () => {
    const rateLimit = {
      type: "rate_limit_event",
      rate_limit_info: {
        status: "allowed_warning",
        resetsAt: 1_791_367_200,
        rateLimitType: "seven_day",
        utilization: 0.78,
        isUsingOverage: false,
        surpassedThreshold: 0.75,
        unifiedWindows: {
          five_hour: { utilization: 0.53, resetsAt: 1_791_312_600 },
          seven_day: { utilization: 0.78, resetsAt: 1_791_367_200 },
        },
      },
      uuid: "d62fb733-c2ee-4c29-b7b6-fd18e6c8d203",
      session_id: SESSION_ID,
    };
    const events = await runTurn([
      { message: system("init", { model: "claude-test" }) },
      { message: rateLimit },
      ...assistantText("Done."),
      { message: result("only") },
    ]);

    expect(events).toContainEqual(expect.objectContaining({ type: "raw", rawValue: rateLimit }));
    expect(texts(events).join("")).toBe("Done.");
  }, 30_000);

  it("forwards compaction status but not request status", async () => {
    const compacting = system("status", { status: "compacting" });
    const compacted = system("status", { status: null, compact_result: "success" });
    const events = await runTurn([
      { message: system("init", { model: "claude-test" }) },
      { message: compacting },
      { message: compacted },
      { message: system("status", { status: "requesting" }) },
      ...assistantText("Done."),
      { message: result("only") },
    ]);
    const statuses = events.flatMap(({ type, rawValue }) =>
      type === "raw" && rawValue?.subtype === "status" ? [rawValue] : [],
    );

    expect(statuses).toStrictEqual([compacting, compacted]);
    expect(texts(events).join("")).toBe("Done.");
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

  it("ends shortly after the result when Claude Code never reports idle", async () => {
    const events = await runTurn([
      { message: system("init", { model: "claude-test" }) },
      sessionState("running"),
      ...assistantText("Done."),
      { message: result("first") },
    ]);

    expect(typesOf(events).at(-1)).toBe("finish");
    expect(typesOf(events)).not.toContain("error");
    expect(finishedAt(events)).toBeGreaterThanOrEqual(2500);
    expect(waits(events)).toEqual([]);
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

  it("fails the turn when a monitor wake hits the usage limit, so the worker can recover it", async () => {
    const events = await runTurn([
      { message: system("init", { model: "claude-test" }) },
      sessionState("running"),
      ...startTask(MONITOR, "Monitor"),
      ...assistantText("Watching the checks."),
      { message: result("first") },
      sessionState("idle"),
      ...delayed(200, endTask(MONITOR)),
      { ...sessionState("running"), delayMs: 50 },
      { message: system("init", { model: "claude-test" }) },
      {
        message: {
          type: "rate_limit_event",
          rate_limit_info: {
            status: "rejected",
            rateLimitType: "five_hour",
            resetsAt: 1_791_312_600,
          },
          session_id: SESSION_ID,
        },
      },
      {
        message: {
          type: "result",
          subtype: "success",
          is_error: true,
          result: "The request was rejected.",
          session_id: SESSION_ID,
        },
      },
    ]);

    expect(texts(events).join("")).toBe("Watching the checks.");
    expect(typesOf(events)).toContain("error");
    expect(typesOf(events)).not.toContain("finish");
  }, 30_000);

  it("fails the turn when a background follow-up loses its login", async () => {
    const events = await runTurn([
      { message: system("init", { model: "claude-test" }) },
      sessionState("running"),
      ...assistantText("Here is the answer."),
      { message: result("first") },
      {
        message: {
          type: "result",
          subtype: "success",
          is_error: true,
          api_error_status: 401,
          result: "Failed to authenticate.",
          session_id: SESSION_ID,
        },
      },
    ]);

    expect(typesOf(events)).toContain("error");
    expect(typesOf(events)).not.toContain("finish");
  }, 30_000);

  it("keeps the answer when a follow-up fails after an allowed rate limit event", async () => {
    const events = await runTurn([
      { message: system("init", { model: "claude-test" }) },
      sessionState("running"),
      {
        message: {
          type: "rate_limit_event",
          rate_limit_info: { status: "rejected", overageStatus: "allowed", isUsingOverage: true },
          session_id: SESSION_ID,
        },
      },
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
