import type Redis from "ioredis";
import { describe, expect, it } from "@effect/vitest";
import { Effect, Fiber } from "effect";
import { vi } from "vitest";
import { makeRedisStreamCommands } from "./commands";
import { makeRedisStreamTransport } from "./transport";

const redisWith = (methods: Partial<Redis>) => methods as Redis;
const commandsWith = (methods: Partial<Redis>) =>
  makeRedisStreamCommands(makeRedisStreamTransport(redisWith(methods)));

describe("Redis stream commands", () => {
  it.effect("keeps XRANGE and XREVRANGE boundaries in public Redis order", () =>
    Effect.gen(function* () {
      const xrange = vi.fn().mockResolvedValue([]);
      const xrevrange = vi.fn().mockResolvedValue([]);
      const stream = commandsWith({ xrange, xrevrange });

      yield* stream.xrange({ key: "events" });
      yield* stream.xrevrange({ key: "events" });
      yield* stream.xrevrange({
        key: "events",
        start: "20-0",
        end: "10-0",
        count: 5,
      });

      expect(xrange).toHaveBeenNthCalledWith(1, "events", "-", "+");
      expect(xrevrange).toHaveBeenNthCalledWith(1, "events", "+", "-");
      expect(xrevrange).toHaveBeenNthCalledWith(2, "events", "20-0", "10-0", "COUNT", 5);
    }),
  );

  it.effect("normalizes XREAD tuples into named stream results", () =>
    Effect.gen(function* () {
      const xread = vi.fn().mockResolvedValue([
        [
          "events",
          [
            ["10-0", ["kind", "created", "payload", '{"id":"event"}']],
            ["11-0", ["kind", "updated"]],
          ],
        ],
      ]);
      const stream = commandsWith({ xread });

      const result = yield* stream.xread({
        streams: [{ key: "events", after: "9-0" }],
      });

      expect(xread).toHaveBeenCalledExactlyOnceWith("STREAMS", "events", "9-0");
      expect(result).toStrictEqual([
        {
          key: "events",
          entries: [
            {
              id: "10-0",
              fields: { kind: "created", payload: '{"id":"event"}' },
            },
            { id: "11-0", fields: { kind: "updated" } },
          ],
        },
      ]);
    }),
  );

  it.effect("disconnects an isolated reader when a blocking XREAD is interrupted", () =>
    Effect.gen(function* () {
      const disconnect = vi.fn();
      const xread = vi.fn(
        () =>
          new Promise<never>(() => {
            // The Effect interruption disconnects this otherwise-blocked reader.
          }),
      );
      const duplicate = vi.fn(() => redisWith({ disconnect, xread }));
      const stream = commandsWith({ duplicate });
      const fiber = yield* Effect.fork(
        stream.xread({
          streams: [{ key: "events", after: "$" }],
          block: "1 second",
        }),
      );

      yield* Effect.yieldNow();
      yield* Fiber.interrupt(fiber);

      expect(duplicate).toHaveBeenCalledOnce();
      expect(xread).toHaveBeenCalledExactlyOnceWith("BLOCK", 1000, "STREAMS", "events", "$");
      expect(disconnect).toHaveBeenCalled();
    }),
  );
});
