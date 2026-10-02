import type { CommandTerminalTransportOptions } from "./types.ts";
import { NotFoundError } from "@reintersect/effect/errors";
import { Deferred, Effect } from "effect";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { liveCommandTerminalTransport } from "./commandTerminalConnection";

interface OutputPage {
  readonly chunks: ReadonlyArray<{ cursor: number; stream: "Stdout"; content: string }>;
  readonly cursor: number;
  readonly hasMore: boolean;
}

const api = vi.hoisted(() => ({
  output: (_afterCursor: number): unknown => undefined,
  input: (_input: string): unknown => undefined,
  outputRequests: [] as number[],
}));

vi.mock("$lib/effect/api", async () => {
  const { Context } = await import("effect");

  return { APIClient: Context.GenericTag<unknown>("test/APIClient") };
});

vi.mock("$lib/effect/client", async () => {
  const { Layer, ManagedRuntime } = await import("effect");
  const { APIClient } = await import("$lib/effect/api");
  const client = {
    Chat: {
      codingCommandOutput: ({ urlParams }: { urlParams: { afterCursor: number } }) => {
        api.outputRequests.push(urlParams.afterCursor);

        return api.output(urlParams.afterCursor);
      },
      codingCommandInput: ({ payload }: { payload: { input: string } }) => api.input(payload.input),
    },
  };

  return {
    ReintersectClientRuntime: ManagedRuntime.make(
      Layer.succeed(APIClient as never, client as never),
    ),
  };
});

const page = (cursor: number, contents: ReadonlyArray<string>, hasMore = false): OutputPage => ({
  chunks: contents.map((content, index) => ({ cursor: cursor - index, stream: "Stdout", content })),
  cursor,
  hasMore,
});

const open = () => {
  const outputs: string[] = [];
  const options: CommandTerminalTransportOptions = {
    conversationId: "conversation-1",
    commandId: "command-1",
    onOutput: (content) => {
      outputs.push(content);
    },
    onMissing: vi.fn(),
    onOutputFailed: vi.fn(),
    onInputFailed: vi.fn(),
  };
  const handle = liveCommandTerminalTransport(options);

  return { handle, options, outputs };
};

beforeEach(() => {
  api.outputRequests.length = 0;
});

afterEach(() => {
  vi.restoreAllMocks();
});

describe("liveCommandTerminalTransport output", () => {
  it("replays every page from the start, then fetches only new output", async () => {
    const pages: Record<number, OutputPage> = {
      0: page(10, ["Python 3.12\r\n", ">>> "], true),
      10: page(20, ["print(1)\r\n1\r\n"]),
      20: page(30, [">>> "]),
    };
    api.output = (afterCursor) => Effect.succeed(pages[afterCursor]);
    const { handle, outputs } = open();

    handle.follow(20);
    await vi.waitFor(() => expect(outputs).toHaveLength(3));

    handle.follow(20);
    handle.follow(30);
    await vi.waitFor(() => expect(outputs).toHaveLength(4));

    expect(outputs).toStrictEqual(["Python 3.12\r\n", ">>> ", "print(1)\r\n1\r\n", ">>> "]);
    expect(api.outputRequests).toStrictEqual([0, 10, 20]);
    handle.stop();
  });

  it("reports a command the caller can no longer read", async () => {
    api.output = () => Effect.fail(new NotFoundError({ message: "Command not found" }));
    const { handle, options } = open();

    handle.follow(5);
    await vi.waitFor(() => expect(options.onMissing).toHaveBeenCalledTimes(1));

    expect(options.onOutputFailed).not.toHaveBeenCalled();
    handle.stop();
  });
});

describe("liveCommandTerminalTransport input", () => {
  it("sends keystrokes in order, batching what queued behind a send in flight", async () => {
    const sent: string[] = [];
    const release = Effect.runSync(Deferred.make<void>());
    api.input = (input) => {
      const first = sent.length === 0;

      return Effect.sync(() => sent.push(input)).pipe(
        Effect.zipRight(first ? Deferred.await(release) : Effect.void),
      );
    };
    const { handle } = open();

    handle.write("l");
    await vi.waitFor(() => expect(sent).toStrictEqual(["l"]));

    handle.write("s");
    handle.write("\r");
    Effect.runSync(Deferred.succeed(release, undefined));
    await vi.waitFor(() => expect(sent).toStrictEqual(["l", "s\r"]));

    handle.stop();
  });
});
