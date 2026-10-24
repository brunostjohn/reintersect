import type Redis from "ioredis";
import type { Subscriber } from "resumable-stream/generic";

export const settledSubscriber = (client: Redis): Subscriber => {
  const handlers = new Map<string, (message: string) => void>();
  const onMessage = (channel: string, message: string) => handlers.get(channel)?.(message);

  return {
    connect: () => Promise.resolve(),
    subscribe: async (channel, callback) => {
      if (handlers.size === 0) client.on("message", onMessage);
      handlers.set(channel, callback);
      await client.subscribe(channel);
    },
    unsubscribe: (channel) => {
      handlers.delete(channel);
      if (handlers.size === 0) client.removeListener("message", onMessage);

      return client.unsubscribe(channel).catch(() => 0);
    },
  };
};
