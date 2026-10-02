import type { CommandTerminalTransport, CommandTerminalTransportOptions } from "./types.ts";
import { Chunk, Effect, Fiber, Queue, Ref, Schedule } from "effect";
import { APIClient } from "$lib/effect/api";
import { ReintersectClientRuntime } from "$lib/effect/client";

export const COMMAND_INPUT_BATCH_LIMIT = 256;

const OUTPUT_RETRY = Schedule.exponential("500 millis").pipe(
  Schedule.jittered,
  Schedule.intersect(Schedule.recurs(4)),
);

const pathOf = ({ conversationId, commandId }: CommandTerminalTransportOptions) => ({
  id: conversationId,
  commandId,
});

const readPage = (options: CommandTerminalTransportOptions, cursor: Ref.Ref<number>) =>
  Effect.gen(function* () {
    const client = yield* APIClient;

    const afterCursor = yield* Ref.get(cursor);
    const page = yield* client.Chat.codingCommandOutput({
      path: pathOf(options),
      urlParams: { afterCursor },
    }).pipe(
      Effect.retry({
        schedule: OUTPUT_RETRY,
        while: (error) => error._tag !== "NotFoundError" && error._tag !== "UnauthorizedError",
      }),
    );

    for (const chunk of page.chunks) options.onOutput(chunk.content);

    yield* Ref.set(cursor, page.cursor);

    return page.hasMore;
  });

const followOutput = (options: CommandTerminalTransportOptions, targets: Queue.Queue<number>) =>
  Effect.gen(function* () {
    const cursor = yield* Ref.make(0);
    const settled = yield* Ref.make(0);

    const step = Effect.gen(function* () {
      const first = yield* Queue.take(targets);
      const target = Chunk.reduce(yield* Queue.takeAll(targets), first, (highest, next) =>
        Math.max(highest, next),
      );

      if (target <= (yield* Ref.get(settled))) return true;

      return yield* readPage(options, cursor).pipe(
        Effect.repeat({ while: (hasMore) => hasMore }),
        Effect.zipRight(Ref.set(settled, target)),
        Effect.as(true),
        Effect.catchTag("NotFoundError", () =>
          Effect.sync(options.onMissing).pipe(Effect.as(false)),
        ),
        Effect.catchAll(() => Effect.sync(options.onOutputFailed).pipe(Effect.as(true))),
      );
    });

    yield* step.pipe(Effect.repeat({ while: (following) => following }));
  });

const sendInput = (options: CommandTerminalTransportOptions, inputs: Queue.Queue<string>) =>
  Effect.gen(function* () {
    const client = yield* APIClient;

    const batch = yield* Queue.takeBetween(inputs, 1, COMMAND_INPUT_BATCH_LIMIT);

    yield* client.Chat.codingCommandInput({
      path: pathOf(options),
      payload: { input: Chunk.join(batch, "") },
    });
  }).pipe(
    Effect.catchAll(() => Effect.sync(options.onInputFailed)),
    Effect.forever,
  );

export const liveCommandTerminalTransport: CommandTerminalTransport = (options) => {
  const targets = Effect.runSync(Queue.unbounded<number>());
  const inputs = Effect.runSync(Queue.unbounded<string>());
  const fiber = ReintersectClientRuntime.runFork(
    Effect.all([followOutput(options, targets), sendInput(options, inputs)], {
      concurrency: "unbounded",
      discard: true,
    }).pipe(
      Effect.withSpan("terminal.command", {
        attributes: { conversationId: options.conversationId, commandId: options.commandId },
      }),
    ),
  );

  return {
    follow: (outputCursor) => Queue.unsafeOffer(targets, outputCursor),
    write: (input) => Queue.unsafeOffer(inputs, input),
    stop: () => ReintersectClientRuntime.runFork(Fiber.interrupt(fiber)),
  };
};
