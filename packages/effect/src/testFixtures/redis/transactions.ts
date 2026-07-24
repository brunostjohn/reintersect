import type {
  FakeRedisMulti,
  FakeRedisPipeline,
  MakeRedisTransactionOptions,
  RedisMultiCommand,
  RedisPipelineCommand,
} from "./types";
import { Array, MutableList, pipe } from "effect";
import { runRedisAdapterCommand } from "./adapter";
import { getRedisSortedSet, sliceByRedisRange } from "./ranges";

export const makeRedisMulti = ({ deliver, state }: MakeRedisTransactionOptions): FakeRedisMulti => {
  const commands = MutableList.empty<RedisMultiCommand>();
  const append = (command: RedisMultiCommand) => MutableList.append(commands, command);
  const multi: FakeRedisMulti = {
    exec: () =>
      runRedisAdapterCommand("multi.exec", () =>
        pipe(
          commands,
          Array.fromIterable,
          Array.map((command) => {
            command();
            return [null, 1] as const;
          }),
        ),
      ),
    expire: (key, seconds) => {
      append(() => {
        state.expirations.set(key, seconds);
      });
      return multi;
    },
    publish: (channel, message) => {
      append(() => {
        deliver(channel, message);
      });
      return multi;
    },
    sadd: (key, ...members) => {
      append(() => {
        const set = state.sets.get(key) ?? new Set<string>();
        members.forEach((member) => {
          set.add(member);
        });
        state.sets.set(key, set);
      });
      return multi;
    },
    zadd: (key, score, member) => {
      append(() => {
        getRedisSortedSet(state.zsets, key).set(member, score);
      });
      return multi;
    },
    zrem: (key, member) => {
      append(() => {
        state.zsets.get(key)?.delete(member);
      });
      return multi;
    },
  };
  return multi;
};

export const makeRedisPipeline = ({
  deliver,
  state,
  values: valueStore,
}: MakeRedisTransactionOptions): FakeRedisPipeline => {
  const commands = MutableList.empty<RedisPipelineCommand>();
  const append = (command: RedisPipelineCommand) => MutableList.append(commands, command);
  const pipeline: FakeRedisPipeline = {
    del: (key) => {
      append(() => {
        const deleted =
          state.store.delete(key) ||
          state.lists.delete(key) ||
          state.sets.delete(key) ||
          state.zsets.delete(key);
        state.expirations.delete(key);
        return [null, deleted ? 1 : 0];
      });
      return pipeline;
    },
    exec: () =>
      runRedisAdapterCommand("pipeline.exec", () =>
        pipe(
          commands,
          Array.fromIterable,
          Array.map((command) => command()),
        ),
      ),
    lpush: (key, ...incoming) => {
      append(() => {
        const current = state.lists.get(key) ?? Array.empty<string>();
        const values = pipe(incoming, Array.reverse, Array.appendAll(current));
        state.lists.set(key, values);
        return [null, values.length];
      });
      return pipeline;
    },
    lrange: (key, start, stop) => {
      append(() => [null, sliceByRedisRange(state.lists.get(key) ?? [], start, stop)]);
      return pipeline;
    },
    publish: (channel, message) => {
      append(() => [null, deliver(channel, message)]);
      return pipeline;
    },
    set: (key, value, mode) => {
      append(() => {
        if (mode !== undefined && mode !== "NX") {
          return [new Error(`Unsupported Redis SET mode in test fixture: ${mode}`), null];
        }
        if (mode === "NX" && valueStore.read({ key, now: Date.now() }) !== undefined) {
          return [null, null];
        }
        valueStore.write({ key, now: Date.now(), value: String(value) });
        return [null, "OK"];
      });
      return pipeline;
    },
  };
  return pipeline;
};
