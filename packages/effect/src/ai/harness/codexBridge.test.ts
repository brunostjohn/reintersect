import { type ChildProcess, spawn } from "node:child_process";
import { mkdir, mkdtemp, rm, symlink, writeFile } from "node:fs/promises";
import { createRequire } from "node:module";
import { tmpdir } from "node:os";
import { dirname, join } from "node:path";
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

interface BridgeEvent {
  readonly type: string;
  readonly delta?: string;
  readonly toolName?: string;
  readonly rawValue?: { readonly subtype?: string; readonly status?: string };
  readonly at: number;
}

const THREAD_ID = "thread-parent";

const FAKE_APP_SERVER = `
const turns = JSON.parse(process.env.FAKE_CODEX_SCRIPT ?? "[]");
const sleep = (ms) => new Promise((resolve) => setTimeout(resolve, ms));
const write = (message) => process.stdout.write(JSON.stringify(message) + "\\n");
let started = 0;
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

describe("Codex bridge", () => {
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
});
