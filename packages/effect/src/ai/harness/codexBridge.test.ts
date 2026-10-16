import type { Tool } from "ai";
import { type ChildProcess, spawn } from "node:child_process";
import { mkdir, mkdtemp, rm, symlink, writeFile } from "node:fs/promises";
import { createRequire } from "node:module";
import { tmpdir } from "node:os";
import { dirname, join } from "node:path";
import { createCodex } from "@ai-sdk/harness-codex";
import { asSchema } from "ai";
import { afterEach, describe, expect, it } from "vitest";
import { harnessBootstraps } from "./bootstrap";

interface Notification {
  readonly method: string;
  readonly params: Record<string, unknown>;
}

interface ScriptStep {
  readonly delayMs?: number;
  readonly notification?: Notification;
  readonly echoPrompt?: true;
}

interface RawValue {
  readonly type?: string;
  readonly subtype?: string;
  readonly status?: string;
  readonly summary?: string;
  readonly method?: string;
  readonly parentToolCallId?: string;
  readonly childThreadId?: string;
}

interface BridgeEvent {
  readonly type: string;
  readonly delta?: string;
  readonly toolCallId?: string;
  readonly toolName?: string;
  readonly nativeName?: string;
  readonly input?: string;
  readonly result?: unknown;
  readonly isError?: boolean;
  readonly rawValue?: RawValue;
  readonly at: number;
}

interface CollabState {
  readonly status: string;
  readonly message: string | null;
}

interface CollabCall {
  readonly id: string;
  readonly tool: string;
  readonly phase: "started" | "completed";
  readonly receivers: ReadonlyArray<string>;
  readonly prompt?: string;
  readonly states?: Readonly<Record<string, CollabState>>;
}

const THREAD_ID = "thread-parent";

const CHILD_THREAD_ID = "thread-child";

const FAKE_APP_SERVER = `
const turns = JSON.parse(process.env.FAKE_CODEX_SCRIPT ?? "[]");
const pages = JSON.parse(process.env.FAKE_CODEX_TURN_PAGES ?? "[]");
const sleep = (ms) => new Promise((resolve) => setTimeout(resolve, ms));
const write = (message) => process.stdout.write(JSON.stringify(message) + "\\n");
const padded = (turn) => ({ ...turn, items: turn.items.map((item) => item.padBytes ? { type: "agentMessage", id: item.id, text: "x".repeat(item.padBytes) } : item) });
let started = 0;
let reads = 0;
const play = async (steps, turnId, prompt) => {
  for (const step of steps) {
    if (step.delayMs) await sleep(step.delayMs);
    if (step.echoPrompt) {
      write({ method: "item/completed", params: { threadId: "${THREAD_ID}", turnId, item: { type: "agentMessage", id: "echo-" + turnId, text: prompt } } });
      continue;
    }
    if (step.notification) write(step.notification);
  }
};
let buffer = "";
process.stdin.setEncoding("utf8");
process.stdin.on("data", (chunk) => {
  buffer += chunk;
  let newline = buffer.indexOf("\\n");
  while (newline !== -1) {
    const line = buffer.slice(0, newline).trim();
    buffer = buffer.slice(newline + 1);
    newline = buffer.indexOf("\\n");
    if (!line) continue;
    const message = JSON.parse(line);
    if (message.id === undefined) continue;
    if (message.method === "thread/start") {
      write({ id: message.id, result: { thread: { id: "${THREAD_ID}" }, approvalPolicy: "never", sandbox: { type: "dangerFullAccess" } } });
    } else if (message.method === "turn/start") {
      started += 1;
      const turnId = "turn-" + started;
      const prompt = message.params.input.map((part) => part.text).join("");
      write({ id: message.id, result: { turn: { id: turnId } } });
      write({ method: "turn/started", params: { threadId: "${THREAD_ID}", turn: { id: turnId } } });
      void play(turns[started - 1] ?? [], turnId, prompt);
    } else if (message.method === "thread/turns/list") {
      const page = pages[Math.min(reads, pages.length - 1)];
      reads += 1;
      if (page === undefined) write({ id: message.id, error: { code: -32600, message: "thread not found" } });
      else write({ id: message.id, result: { data: page.map(padded), nextCursor: null, backwardsCursor: null } });
    } else {
      write({ id: message.id, result: {} });
    }
  }
});
`;

const require = createRequire(import.meta.url);

const wsRoot = () =>
  dirname(
    require.resolve("ws/package.json", {
      paths: [dirname(require.resolve("@ai-sdk/harness-codex"))],
    }),
  );

const bridgeSource = () => {
  const file = harnessBootstraps.codex.files.find(({ path }) => path.endsWith("bridge.mjs"));
  if (file === undefined) throw new Error("The Codex bootstrap has no bridge");

  return file.content;
};

const item = (turnId: string, value: Record<string, unknown>, method = "item/completed") => ({
  notification: { method, params: { threadId: THREAD_ID, turnId, item: value } },
});

const agentMessage = (turnId: string, text: string) =>
  item(turnId, { type: "agentMessage", id: `message-${turnId}-${text.length}`, text });

const nativeCall = (tool: "apply_patch" | "view_image", id = "native-1") =>
  item(
    "turn-1",
    {
      type: tool === "apply_patch" ? "custom_tool_call" : "function_call",
      call_id: id,
      name: tool,
      ...(tool === "apply_patch"
        ? { input: "*** Begin Patch\n*** Add File: added.ts\n+export {};\n*** End Patch" }
        : { arguments: JSON.stringify({ path: "/tmp/image.png" }) }),
    },
    "rawResponseItem/completed",
  );

const spawnAgent = (turnId: string, status: "inProgress" | "completed") =>
  item(
    turnId,
    {
      type: "collabAgentToolCall",
      id: "spawn-1",
      tool: "spawnAgent",
      status,
      senderThreadId: THREAD_ID,
      receiverThreadIds: ["thread-child"],
      prompt: "Research the auth flow",
      model: null,
      reasoningEffort: null,
      agentsStates: { "thread-child": { status: "running", message: null } },
    },
    status === "inProgress" ? "item/started" : "item/completed",
  );

const childStatus = (type: "active" | "idle") => ({
  notification: {
    method: "thread/status/changed",
    params: {
      threadId: "thread-child",
      status: type === "active" ? { type, activeFlags: [] } : { type },
    },
  },
});

const turnCompleted = (turnId: string) => ({
  notification: {
    method: "turn/completed",
    params: { threadId: THREAD_ID, turn: { id: turnId, status: "completed" } },
  },
});

const collabCall = ({ id, tool, phase, receivers, prompt, states }: CollabCall) =>
  item(
    "turn-1",
    {
      type: "collabAgentToolCall",
      id,
      tool,
      status: phase === "started" ? "inProgress" : "completed",
      senderThreadId: THREAD_ID,
      receiverThreadIds: receivers,
      prompt: prompt ?? null,
      model: null,
      reasoningEffort: null,
      agentsStates: states ?? {},
    },
    `item/${phase}`,
  );

const childNotification = (method: string, params: Record<string, unknown>) => ({
  notification: { method, params: { threadId: CHILD_THREAD_ID, ...params } },
});

const running: Array<ChildProcess> = [];
const directories: Array<string> = [];

afterEach(async () => {
  for (const child of running.splice(0)) child.kill("SIGKILL");
  await Promise.all(
    directories.splice(0).map((path) => rm(path, { recursive: true, force: true })),
  );
});

const startBridge = async (
  turns: ReadonlyArray<ReadonlyArray<ScriptStep>>,
  env: Record<string, string>,
) => {
  const root = await mkdtemp(join(tmpdir(), "codex-bridge-"));
  directories.push(root);

  const codex = join(root, "node_modules", "@openai", "codex", "bin");
  await mkdir(codex, { recursive: true });
  await writeFile(join(codex, "codex.js"), FAKE_APP_SERVER);
  await symlink(wsRoot(), join(root, "node_modules", "ws"), "dir");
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
        FAKE_CODEX_SCRIPT: JSON.stringify(turns),
        ...env,
      },
      stdio: ["ignore", "pipe", "pipe"],
    },
  );
  running.push(child);

  return new Promise<number>((resolve, reject) => {
    child.once("exit", (code) => reject(new Error(`The bridge exited with ${code}`)));
    child.stdout?.on("data", (chunk: Buffer) => {
      for (const line of chunk.toString("utf8").split("\n")) {
        if (!line.includes("bridge-ready")) continue;
        resolve((JSON.parse(line) as { port: number }).port);
      }
    });
  });
};

interface Steer {
  readonly afterMs: number;
  readonly text: string;
}

const runTurn = async (
  turns: ReadonlyArray<ReadonlyArray<ScriptStep>>,
  env: Record<string, string> = {},
  steer?: Steer,
): Promise<ReadonlyArray<BridgeEvent>> => {
  const port = await startBridge(turns, env);
  const socket = new WebSocket(`ws://127.0.0.1:${port}/?agent_bridge_token=`);
  const startedAt = Date.now();
  const events: Array<BridgeEvent> = [];

  await new Promise<void>((resolve, reject) => {
    socket.addEventListener("open", () => {
      socket.send(JSON.stringify({ type: "start", prompt: "Go", tools: [] }));
      if (steer === undefined) return;

      setTimeout(
        () =>
          socket.send(
            JSON.stringify({ type: "user-message", messageId: "steer-1", text: steer.text }),
          ),
        steer.afterMs,
      );
    });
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
  events.flatMap(({ type, delta }) => (type === "text-delta" && delta ? [delta] : [])).join("");

const typesOf = (events: ReadonlyArray<BridgeEvent>) => events.map(({ type }) => type);

const taskEvents = (events: ReadonlyArray<BridgeEvent>) =>
  events.flatMap(({ type, rawValue }) =>
    type === "raw" && rawValue?.subtype ? [`${rawValue.subtype}:${rawValue.status ?? ""}`] : [],
  );

const rawOf = (events: ReadonlyArray<BridgeEvent>, rawType: string) =>
  events.flatMap(({ rawValue }) => (rawValue?.type === rawType ? [rawValue] : []));

const rawIndex = (events: ReadonlyArray<BridgeEvent>, rawType: string) =>
  events.findIndex(({ rawValue }) => rawValue?.type === rawType);

const SPAWN = { id: "spawn-1", tool: "spawnAgent", prompt: "Research the auth flow" } as const;

const SPAWN_CHILD = { parentToolCallId: SPAWN.id, childThreadId: CHILD_THREAD_ID };

const CHILD_DONE = { [CHILD_THREAD_ID]: { status: "completed", message: "pong" } };

const WEEKLY_WINDOW = { usedPercent: 100, windowMinutes: 10_080, resetsAt: 1_791_626_749 };

const SESSION_WINDOW = { usedPercent: 40, windowMinutes: 300, resetsAt: 1_791_300_000 };

const RATE_LIMITS = {
  limitId: "codex",
  limitName: null,
  primary: { usedPercent: 100, windowDurationMins: 10_080, resetsAt: 1_791_626_749 },
  secondary: { usedPercent: 40, windowDurationMins: 300, resetsAt: 1_791_300_000 },
  credits: { hasCredits: false, unlimited: false, balance: null },
  planType: "pro",
  rateLimitReachedType: "rate_limit_reached",
};

describe("Codex bridge", () => {
  it.each([
    {
      tool: "apply_patch" as const,
      completion: {
        type: "fileChange",
        id: "native-1",
        status: "completed",
        changes: [
          { path: "added.ts", kind: { type: "add" }, diff: "+export {};" },
          { path: "old.ts", kind: { type: "update", move_path: "new.ts" }, diff: "" },
          { path: "deleted.ts", kind: { type: "delete" }, diff: "-export {};" },
        ],
      },
      result:
        "Exit code: 0\nOutput:\nSuccess. Updated the following files:\nA added.ts\nM old.ts -> new.ts\nD deleted.ts",
    },
    {
      tool: "view_image" as const,
      completion: { type: "imageView", id: "native-1", path: "/tmp/image.png" },
      result: "Image viewed.",
    },
  ])(
    "settles $tool from typed completion without raw output",
    async ({ tool, completion, result }) => {
      const events = await runTurn([
        [
          nativeCall(tool),
          item("turn-1", completion),
          item("turn-1", completion),
          agentMessage("turn-1", "After native completion."),
          turnCompleted("turn-1"),
        ],
      ]);
      const results = events.filter(
        (event) => event.type === "tool-result" && event.toolCallId === "native-1",
      );

      expect(results).toEqual([expect.objectContaining({ toolName: tool, result })]);
      expect(results[0]?.isError).not.toBe(true);
      expect(typesOf(events).filter((type) => type === "finish-step")).toHaveLength(2);
      expect(typesOf(events).indexOf("finish-step")).toBeLessThan(
        typesOf(events).indexOf("text-start"),
      );
    },
    30_000,
  );

  it.each([
    {
      tool: "apply_patch" as const,
      completion: { type: "fileChange", id: "native-1", status: "completed", changes: [] },
      rawType: "custom_tool_call_output",
    },
    {
      tool: "view_image" as const,
      completion: { type: "imageView", id: "native-1", path: "/tmp/image.png" },
      rawType: "function_call_output",
    },
  ])(
    "ignores late raw $tool output without reopening a step",
    async ({ tool, completion, rawType }) => {
      const events = await runTurn([
        [
          nativeCall(tool),
          item("turn-1", completion),
          item(
            "turn-1",
            { type: rawType, call_id: "native-1", output: "late raw output" },
            "rawResponseItem/completed",
          ),
          agentMessage("turn-1", "Done."),
          turnCompleted("turn-1"),
        ],
      ]);

      expect(
        events.filter((event) => event.type === "tool-result" && event.toolCallId === "native-1"),
      ).toHaveLength(1);
      expect(typesOf(events).filter((type) => type === "finish-step")).toHaveLength(2);
    },
    30_000,
  );

  it.each([
    { tool: "apply_patch" as const, type: "fileChange", changes: [] },
    { tool: "view_image" as const, type: "imageView", path: "/tmp/image.png" },
  ])(
    "preserves failed typed $tool completion",
    async ({ tool, ...completion }) => {
      const events = await runTurn([
        [
          nativeCall(tool),
          item("turn-1", {
            ...completion,
            id: "native-1",
            status: "failed",
            error: "Permission denied",
          }),
          agentMessage("turn-1", "The tool failed."),
          turnCompleted("turn-1"),
        ],
      ]);
      const results = events.filter(
        (event) => event.type === "tool-result" && event.toolCallId === "native-1",
      );

      expect(results).toEqual([
        expect.objectContaining({
          isError: true,
          result:
            tool === "apply_patch"
              ? "Exit code: 1\nOutput:\nPermission denied"
              : "Permission denied",
        }),
      ]);
      expect(typesOf(events).indexOf("finish-step")).toBeLessThan(
        typesOf(events).indexOf("text-start"),
      );
    },
    30_000,
  );

  it.each([
    {
      tool: "apply_patch" as const,
      type: "fileChange",
      rawType: "custom_tool_call_output",
      changes: [],
    },
    {
      tool: "view_image" as const,
      type: "imageView",
      rawType: "function_call_output",
      path: "/tmp/image.png",
    },
  ])(
    "preserves earlier raw $tool errors when typed success follows",
    async ({ tool, rawType, ...completion }) => {
      const events = await runTurn([
        [
          nativeCall(tool),
          item(
            "turn-1",
            {
              type: rawType,
              call_id: "native-1",
              output: "Exit code: 1\nOutput:\nOriginal failure details",
            },
            "rawResponseItem/completed",
          ),
          item("turn-1", { ...completion, id: "native-1", status: "completed" }),
          turnCompleted("turn-1"),
        ],
      ]);

      expect(
        events.filter((event) => event.type === "tool-result" && event.toolCallId === "native-1"),
      ).toEqual([
        expect.objectContaining({
          isError: true,
          result: "Exit code: 1\nOutput:\nOriginal failure details",
        }),
      ]);
    },
    30_000,
  );

  it("preserves raw diagnostics after a diagnostic-free typed patch failure", async () => {
    const diagnostic = "Failed to find expected lines in src/example.ts";
    const events = await runTurn([
      [
        nativeCall("apply_patch"),
        item("turn-1", { type: "fileChange", id: "native-1", status: "failed", changes: [] }),
        item(
          "turn-1",
          { type: "custom_tool_call_output", call_id: "native-1", output: diagnostic },
          "rawResponseItem/completed",
        ),
        agentMessage("turn-1", "The patch failed."),
        turnCompleted("turn-1"),
      ],
    ]);

    expect(
      events.filter((event) => event.type === "tool-result" && event.toolCallId === "native-1"),
    ).toEqual([expect.objectContaining({ isError: true, result: diagnostic })]);
    expect(typesOf(events).filter((type) => type === "finish-step")).toHaveLength(2);
    expect(typesOf(events).indexOf("finish-step")).toBeLessThan(
      typesOf(events).indexOf("text-start"),
    );
  }, 30_000);

  it.each(["content", "turn"] as const)(
    "flushes a diagnostic-free typed failure at the next %s boundary",
    async (boundary) => {
      const events = await runTurn([
        [
          nativeCall("apply_patch"),
          item("turn-1", { type: "fileChange", id: "native-1", status: "failed", changes: [] }),
          ...(boundary === "content" ? [agentMessage("turn-1", "The patch failed.")] : []),
          turnCompleted("turn-1"),
        ],
      ]);

      expect(
        events.filter((event) => event.type === "tool-result" && event.toolCallId === "native-1"),
      ).toEqual([
        expect.objectContaining({ isError: true, result: "Exit code: 1\nOutput:\nPatch failed." }),
      ]);
      expect(typesOf(events).filter((type) => type === "finish-step")).toHaveLength(
        boundary === "content" ? 2 : 1,
      );
      expect(typesOf(events).indexOf("finish-step")).toBeLessThan(
        typesOf(events).indexOf(boundary === "content" ? "text-start" : "finish"),
      );
    },
    30_000,
  );

  it("ends with the turn when no background agent is running", async () => {
    const events = await runTurn([[agentMessage("turn-1", "Done."), turnCompleted("turn-1")]]);

    expect(texts(events)).toBe("Done.");
    expect(typesOf(events).at(-1)).toBe("finish");
  }, 30_000);

  it("keeps the turn open for a background agent and wakes Codex with its result", async () => {
    const events = await runTurn([
      [
        spawnAgent("turn-1", "inProgress"),
        childStatus("active"),
        spawnAgent("turn-1", "completed"),
        agentMessage("turn-1", "Started a helper."),
        turnCompleted("turn-1"),
        { delayMs: 300, ...childStatus("idle") },
      ],
      [{ echoPrompt: true }, turnCompleted("turn-2")],
    ]);

    expect(events.some(({ type, toolName }) => type === "tool-call" && toolName === "Agent")).toBe(
      true,
    );
    expect(taskEvents(events)).toStrictEqual(["task_started:", "task_notification:completed"]);
    expect(texts(events)).toContain("Background agents you started have finished");
    expect(texts(events)).toContain("Research the auth flow (completed)");
    expect(typesOf(events)).not.toContain("error");
    expect(typesOf(events).at(-1)).toBe("finish");
  }, 30_000);

  it("streams a turn Codex starts on its own instead of starting another", async () => {
    const events = await runTurn([
      [
        childStatus("active"),
        spawnAgent("turn-1", "completed"),
        turnCompleted("turn-1"),
        { delayMs: 200, ...childStatus("idle") },
        {
          notification: {
            method: "turn/started",
            params: { threadId: THREAD_ID, turn: { id: "turn-auto" } },
          },
        },
        agentMessage("turn-auto", "Codex picked it up."),
        turnCompleted("turn-auto"),
      ],
    ]);

    expect(texts(events)).toBe("Codex picked it up.");
    expect(typesOf(events).at(-1)).toBe("finish");
  }, 30_000);

  it("starts a turn for a message sent while Codex waits on a background agent", async () => {
    const events = await runTurn(
      [
        [childStatus("active"), spawnAgent("turn-1", "completed"), turnCompleted("turn-1")],
        [{ echoPrompt: true }, { delayMs: 100, ...childStatus("idle") }, turnCompleted("turn-2")],
      ],
      {},
      { afterMs: 400, text: "Also check the docs." },
    );

    expect(texts(events)).toContain("Also check the docs.");
    expect(typesOf(events)).not.toContain("error");
    expect(typesOf(events).at(-1)).toBe("finish");
  }, 30_000);

  it("stops waiting for a background agent at the ceiling", async () => {
    const events = await runTurn([[spawnAgent("turn-1", "completed"), turnCompleted("turn-1")]], {
      HARNESS_BACKGROUND_WAIT_CEILING_MS: "300",
    });

    expect(typesOf(events)).not.toContain("error");
    expect(typesOf(events).at(-1)).toBe("finish");
    expect(events.at(-1)?.at ?? 0).toBeGreaterThanOrEqual(300);
  }, 30_000);

  it("declares the collab tools as Codex builtins that accept the bridge input", async () => {
    const builtins: Readonly<Record<string, Tool>> = createCodex().builtinTools;
    const inputs = {
      Agent: { description: "Research the auth flow", prompt: "Research the auth flow" },
      send_input: { target: CHILD_THREAD_ID, message: "Check the tests too" },
      wait_agent: { targets: [CHILD_THREAD_ID] },
      close_agent: { target: CHILD_THREAD_ID },
      resume_agent: { target: CHILD_THREAD_ID },
    };

    const validations = await Promise.all(
      Object.entries(inputs).map(async ([name, input]) => {
        const result = await asSchema(builtins[name]?.inputSchema).validate?.(input);
        return [name, result?.success] as const;
      }),
    );

    expect(Object.fromEntries(validations)).toStrictEqual({
      Agent: true,
      send_input: true,
      wait_agent: true,
      close_agent: true,
      resume_agent: true,
    });
  });

  it("reports Codex collab tools as builtin tool parts", async () => {
    const events = await runTurn([
      [
        collabCall({ ...SPAWN, phase: "started", receivers: [] }),
        collabCall({ ...SPAWN, phase: "completed", receivers: [CHILD_THREAD_ID] }),
        collabCall({ id: "wait-1", tool: "wait", phase: "started", receivers: [CHILD_THREAD_ID] }),
        collabCall({
          id: "wait-1",
          tool: "wait",
          phase: "completed",
          receivers: [CHILD_THREAD_ID],
          states: CHILD_DONE,
        }),
        collabCall({
          id: "send-1",
          tool: "sendInput",
          phase: "completed",
          receivers: [CHILD_THREAD_ID],
          prompt: "Check the tests too",
          states: CHILD_DONE,
        }),
        collabCall({
          id: "close-1",
          tool: "closeAgent",
          phase: "completed",
          receivers: [CHILD_THREAD_ID],
          states: CHILD_DONE,
        }),
        collabCall({
          id: "resume-1",
          tool: "resumeAgent",
          phase: "completed",
          receivers: [CHILD_THREAD_ID],
          states: { [CHILD_THREAD_ID]: { status: "pendingInit", message: null } },
        }),
        turnCompleted("turn-1"),
      ],
    ]);

    const calls = events.flatMap(({ type, toolCallId, toolName, nativeName, input }) =>
      type === "tool-call"
        ? [{ toolCallId, toolName, nativeName, input: JSON.parse(input ?? "null") }]
        : [],
    );
    const results = events.flatMap(({ type, toolCallId, result }) =>
      type === "tool-result" ? [{ toolCallId, result }] : [],
    );
    const finished = { agentId: CHILD_THREAD_ID, status: "completed", message: "pong" };

    expect(calls).toStrictEqual([
      {
        toolCallId: "spawn-1",
        toolName: "Agent",
        nativeName: "spawn_agent",
        input: { description: "Research the auth flow", prompt: "Research the auth flow" },
      },
      {
        toolCallId: "wait-1",
        toolName: "wait_agent",
        nativeName: "wait_agent",
        input: { targets: [CHILD_THREAD_ID] },
      },
      {
        toolCallId: "send-1",
        toolName: "send_input",
        nativeName: "send_input",
        input: { target: CHILD_THREAD_ID, message: "Check the tests too" },
      },
      {
        toolCallId: "close-1",
        toolName: "close_agent",
        nativeName: "close_agent",
        input: { target: CHILD_THREAD_ID },
      },
      {
        toolCallId: "resume-1",
        toolName: "resume_agent",
        nativeName: "resume_agent",
        input: { target: CHILD_THREAD_ID },
      },
    ]);
    expect(results).toStrictEqual([
      {
        toolCallId: "spawn-1",
        result: { status: "async_launched", isAsync: true, agentId: CHILD_THREAD_ID },
      },
      { toolCallId: "wait-1", result: { timedOut: false, agents: [finished] } },
      { toolCallId: "send-1", result: { agents: [finished] } },
      { toolCallId: "close-1", result: { agents: [finished] } },
      {
        toolCallId: "resume-1",
        result: { agents: [{ agentId: CHILD_THREAD_ID, status: "pendingInit" }] },
      },
    ]);
    expect(typesOf(events).at(-1)).toBe("finish");
  }, 30_000);

  it("forwards child-thread notifications raw, including ones sent before the spawn", async () => {
    const childTurn = { turnId: "child-turn-1" };
    const events = await runTurn([
      [
        collabCall({ ...SPAWN, phase: "started", receivers: [] }),
        childStatus("active"),
        childNotification("turn/started", { turn: { id: "child-turn-1", status: "inProgress" } }),
        childNotification("item/completed", {
          ...childTurn,
          item: { type: "userMessage", id: "child-input", content: [] },
        }),
        collabCall({ ...SPAWN, phase: "completed", receivers: [CHILD_THREAD_ID] }),
        childNotification("item/agentMessage/delta", {
          ...childTurn,
          itemId: "reply",
          delta: "po",
        }),
        childNotification("item/agentMessage/delta", {
          ...childTurn,
          itemId: "reply",
          delta: "ng",
        }),
        childNotification("item/completed", {
          ...childTurn,
          item: { type: "agentMessage", id: "reply", text: "pong" },
        }),
        childNotification("warning", { message: "Child warning" }),
        childNotification("turn/completed", { turn: { id: "child-turn-1", status: "completed" } }),
        childStatus("idle"),
        agentMessage("turn-1", "Started a helper."),
        turnCompleted("turn-1"),
      ],
    ]);

    const children = rawOf(events, "reintersect_codex_child");
    const taskStartedAt = events.findIndex(({ rawValue }) => rawValue?.subtype === "task_started");
    const notification = rawOf(events, "system").find(
      ({ subtype }) => subtype === "task_notification",
    );

    expect(children.map(({ method }) => method)).toStrictEqual([
      "turn/started",
      "item/completed",
      "item/agentMessage/delta",
      "item/agentMessage/delta",
      "item/completed",
      "warning",
      "turn/completed",
    ]);
    expect(
      children.every(
        ({ parentToolCallId, childThreadId }) =>
          parentToolCallId === "spawn-1" && childThreadId === CHILD_THREAD_ID,
      ),
    ).toBe(true);
    expect(
      rawOf(events, "reintersect_codex_child_status").map(({ status }) => status),
    ).toStrictEqual(["active", "idle"]);
    expect(taskStartedAt).toBeGreaterThanOrEqual(0);
    expect(rawIndex(events, "reintersect_codex_child_status")).toBeGreaterThan(taskStartedAt);
    expect(rawIndex(events, "reintersect_codex_child")).toBeGreaterThan(taskStartedAt);
    expect(notification?.summary).toBe("pong");
    expect(texts(events)).toBe("Started a helper.");
    expect(
      events.flatMap(({ type, toolName }) => (type === "tool-call" ? [toolName] : [])),
    ).toStrictEqual(["Agent"]);
    expect(typesOf(events).at(-1)).toBe("finish");
  }, 30_000);

  it("forwards rate-limit snapshots and a structured usage limit before the error", async () => {
    const snapshot = {
      notification: { method: "account/rateLimits/updated", params: { rateLimits: RATE_LIMITS } },
    };
    const jittered = {
      notification: {
        method: "account/rateLimits/updated",
        params: {
          rateLimits: {
            ...RATE_LIMITS,
            primary: { ...RATE_LIMITS.primary, resetsAt: RATE_LIMITS.primary.resetsAt + 1 },
          },
        },
      },
    };
    const error = {
      message: "You've hit your usage limit.",
      codexErrorInfo: "usageLimitExceeded",
      additionalDetails: null,
    };
    const events = await runTurn([
      [
        snapshot,
        jittered,
        {
          notification: {
            method: "error",
            params: { threadId: THREAD_ID, turnId: "turn-1", willRetry: false, error },
          },
        },
      ],
    ]);

    expect(rawOf(events, "reintersect_codex_rate_limits")).toStrictEqual([
      {
        type: "reintersect_codex_rate_limits",
        limitId: "codex",
        planType: "pro",
        rateLimitReachedType: "rate_limit_reached",
        hasCredits: false,
        primary: WEEKLY_WINDOW,
        secondary: SESSION_WINDOW,
        session: SESSION_WINDOW,
        weekly: WEEKLY_WINDOW,
      },
    ]);
    expect(rawOf(events, "reintersect_codex_limit")).toStrictEqual([
      {
        type: "reintersect_codex_limit",
        kind: "usage_limit",
        willRetry: false,
        resetsAt: WEEKLY_WINDOW.resetsAt + 1,
        windowMinutes: WEEKLY_WINDOW.windowMinutes,
        usedPercent: 100,
        planType: "pro",
        limitId: "codex",
        rateLimitReachedType: "rate_limit_reached",
      },
    ]);
    expect(rawIndex(events, "reintersect_codex_limit")).toBeLessThan(
      typesOf(events).indexOf("error"),
    );
    expect(typesOf(events).at(-1)).toBe("error");
  }, 30_000);

  it("reports a rate limit from a failed turn that sent no error notification", async () => {
    const events = await runTurn([
      [
        {
          notification: {
            method: "turn/completed",
            params: {
              threadId: THREAD_ID,
              turn: {
                id: "turn-1",
                status: "failed",
                error: { message: "Rate limited.", codexErrorInfo: "rateLimitExceeded" },
              },
            },
          },
        },
      ],
    ]);

    expect(rawOf(events, "reintersect_codex_limit")).toStrictEqual([
      { type: "reintersect_codex_limit", kind: "rate_limit", willRetry: false },
    ]);
    expect(typesOf(events).at(-1)).toBe("error");
  }, 30_000);

  it("emits a capped final snapshot each time a child finishes", async () => {
    const childTurn = (id: string, items: ReadonlyArray<Record<string, unknown>>) => ({
      id,
      status: "completed",
      itemsView: "full",
      items,
    });
    const reply = { type: "agentMessage", id: "reply", text: "pong" };
    const oversized = { id: "oversized", padBytes: 600_000 };
    const pages = [
      [childTurn("child-turn-2", [reply]), childTurn("child-turn-1", [oversized])],
      [childTurn("child-turn-1", [oversized, reply])],
    ];
    const snapshot = { type: "reintersect_codex_child_snapshot", ...SPAWN_CHILD, truncated: true };
    const events = await runTurn(
      [
        [
          collabCall({ ...SPAWN, phase: "completed", receivers: [CHILD_THREAD_ID] }),
          childStatus("active"),
          childStatus("idle"),
          { delayMs: 100, ...childStatus("active") },
          childStatus("idle"),
          agentMessage("turn-1", "Started a helper."),
          turnCompleted("turn-1"),
        ],
      ],
      { FAKE_CODEX_TURN_PAGES: JSON.stringify(pages) },
    );

    expect(rawOf(events, "reintersect_codex_child_snapshot")).toStrictEqual([
      { ...snapshot, turns: [childTurn("child-turn-2", [reply])] },
      { ...snapshot, turns: [childTurn("child-turn-1", [reply])] },
    ]);
    expect(rawIndex(events, "reintersect_codex_child_snapshot")).toBeLessThan(
      typesOf(events).indexOf("finish"),
    );
    expect(typesOf(events).at(-1)).toBe("finish");
  }, 30_000);

  it("skips the final snapshot when Codex cannot read the child", async () => {
    const events = await runTurn([
      [
        collabCall({ ...SPAWN, phase: "completed", receivers: [CHILD_THREAD_ID] }),
        childStatus("active"),
        childStatus("idle"),
        agentMessage("turn-1", "Started a helper."),
        turnCompleted("turn-1"),
      ],
    ]);

    expect(rawOf(events, "reintersect_codex_child_snapshot")).toStrictEqual([]);
    expect(taskEvents(events)).toStrictEqual(["task_started:", "task_notification:completed"]);
    expect(typesOf(events)).not.toContain("error");
    expect(typesOf(events).at(-1)).toBe("finish");
  }, 30_000);
});
