import type { RedisConnections } from "./types";
import { makeRedisReadCommands } from "./commands/read";
import { makeRedisServerCommands } from "./commands/server";
import { makeRedisWriteCommands } from "./commands/write";

export const makeRedisCommands = (connections: RedisConnections) => {
  const read = makeRedisReadCommands(connections);

  return {
    ...read,
    ...makeRedisServerCommands(connections),
    ...makeRedisWriteCommands(connections, read.get),
  };
};
