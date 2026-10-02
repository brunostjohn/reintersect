import type { TaskChunkCallbacks, TaskOutputChunk } from "./types.ts";
import { GenericError, NotFoundError } from "@reintersect/effect/errors";
import { Effect } from "effect";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { LIVE_ACTIVITY_TRANSPORTS } from "./taskChunkConnection";

interface OutputPage {
  readonly chunks: ReadonlyArray<TaskOutputChunk>;
  readonly cursor: number;
  readonly hasMore: boolean;
}

const api = vi.hoisted(() => ({
  taskOutput: (_afterCursor: number): unknown => undefined,
  commandOutput: (_afterCursor: number): unknown => undefined,
  taskParts: (_afterCursor: number): unknown => undefined,
  requests: [] as string[],
}));

vi.mock("$lib/effect/api", async () => {
  const { Context } = await import("effect");

  return { APIClient: Context.GenericTag<unknown>("test/APIClient") };
});

vi.mock("$lib/effect/client", async () => {
  const { Layer, ManagedRuntime } = await import("effect");
  const { APIClient } = await import("$lib/effect/api");
  const request =
    (name: "taskOutput" | "commandOutput" | "taskParts") =>
    ({ urlParams }: { urlParams: { afterCursor: number } }) => {
      api.requests.push(`${name}:${urlParams.afterCursor}`);

      return api[name](urlParams.afterCursor);
    };
  const client = {
    ChatTasks: { taskOutput: request("taskOutput"), taskParts: request("taskParts") },
    Chat: { codingCommandOutput: request("commandOutput") },
  };

  return {
    ReintersectClientRuntime: ManagedRuntime.make(
      Layer.succeed(APIClient as never, client as never),
    ),
  };
});

const page = (cursor: number, contents: ReadonlyArray<string>, hasMore = false): OutputPage => ({
  chunks: contents.map((content, index) => ({
    cursor: cursor - contents.length + index + 1,
    stream: "Stdout",
    content,
  })),
  cursor,
  hasMore,
});

const EMPTY = (cursor: number): OutputPage => ({ chunks: [], cursor, hasMore: false });

const callbacks = () => {
  const received: string[] = [];
  const spies: TaskChunkCallbacks<TaskOutputChunk> = {
    onChunks: (chunks) => {
      received.push(...chunks.map(({ content }) => content));
    },
    onRead: vi.fn(),
    onMissing: vi.fn(),
    onFailed: vi.fn(),
  };

  return { received, spies };
};

const BACKGROUND = {
  kind: "taskOutput",
  conversationId: "conversation-1",
  taskId: "task-1",
} as const;

beforeEach(() => {
  api.requests.length = 0;
  vi.useFakeTimers();
});

afterEach(() => {
  vi.useRealTimers();
});

describe("task chunk transport", () => {
  it("pages through everything, then polls from its cursor only while the task runs", async () => {
    const pages: Record<number, OutputPage> = {
      0: page(2, ["$ pnpm dev\n", "ready on 3000\n"], true),
      2: page(3, ["GET / 200\n"]),
      3: EMPTY(3),
    };
    api.taskOutput = (afterCursor) => Effect.succeed(pages[afterCursor] ?? EMPTY(afterCursor));
    const { received, spies } = callbacks();
    const handle = LIVE_ACTIVITY_TRANSPORTS.output(BACKGROUND)(spies);

    handle.follow(true);
    await vi.waitFor(() => expect(spies.onRead).toHaveBeenCalledTimes(1));

    expect(received).toStrictEqual(["$ pnpm dev\n", "ready on 3000\n", "GET / 200\n"]);
    expect(api.requests).toStrictEqual(["taskOutput:0", "taskOutput:2"]);

    await vi.advanceTimersByTimeAsync(1000);
    await vi.waitFor(() => expect(api.requests).toHaveLength(3));

    expect(api.requests.at(-1)).toBe("taskOutput:3");

    handle.follow(false);
    await vi.waitFor(() => expect(spies.onRead).toHaveBeenCalledTimes(3));
    await vi.advanceTimersByTimeAsync(10_000);

    expect(api.requests).toHaveLength(4);
    handle.stop();
  });

  it("reads a Reintersect command from the command output route", async () => {
    api.commandOutput = () => Effect.succeed(page(1, ["done\n"]));
    const { received, spies } = callbacks();
    const handle = LIVE_ACTIVITY_TRANSPORTS.output({
      kind: "commandOutput",
      conversationId: "conversation-1",
      commandId: "command-1",
    })(spies);

    handle.follow(false);
    await vi.waitFor(() => expect(spies.onRead).toHaveBeenCalledTimes(1));

    expect(received).toStrictEqual(["done\n"]);
    expect(api.requests).toStrictEqual(["commandOutput:0"]);
    handle.stop();
  });

  it("gives up after a bounded number of retries and waits for the caller to retry", async () => {
    api.taskOutput = () => Effect.fail(new GenericError({ message: "Upstream failed" }));
    const { spies } = callbacks();
    const handle = LIVE_ACTIVITY_TRANSPORTS.output(BACKGROUND)(spies);

    handle.follow(true);
    await vi.advanceTimersByTimeAsync(60_000);
    await vi.waitFor(() => expect(spies.onFailed).toHaveBeenCalledTimes(1));

    expect(api.requests).toHaveLength(5);

    await vi.advanceTimersByTimeAsync(60_000);

    expect(api.requests).toHaveLength(5);

    api.taskOutput = () => Effect.succeed(EMPTY(0));
    handle.follow(false);
    await vi.waitFor(() => expect(spies.onRead).toHaveBeenCalledTimes(1));
    handle.stop();
  });

  it("reports a task the caller can no longer read without retrying", async () => {
    api.taskParts = () => Effect.fail(new NotFoundError({ message: "Task not found" }));
    const onMissing = vi.fn();
    const handle = LIVE_ACTIVITY_TRANSPORTS.parts({
      conversationId: "conversation-1",
      taskId: "task-1",
    })({ onChunks: vi.fn(), onRead: vi.fn(), onMissing, onFailed: vi.fn() });

    handle.follow(true);
    await vi.waitFor(() => expect(onMissing).toHaveBeenCalledTimes(1));
    await vi.advanceTimersByTimeAsync(10_000);

    expect(api.requests).toStrictEqual(["taskParts:0"]);
    handle.stop();
  });
});
