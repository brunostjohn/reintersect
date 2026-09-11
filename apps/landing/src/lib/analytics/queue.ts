import type { AnalyticsClient, QueuedCall } from "./types";

export const ANALYTICS_QUEUE_LIMIT = 32;

const replay = (client: AnalyticsClient, call: QueuedCall) => {
  try {
    if (call.kind === "identify") client.identify(call.distinctId);
    else client.capture(call.event, call.properties);
  } catch {
    return;
  }
};

export const createAnalyticsQueue = (limit = ANALYTICS_QUEUE_LIMIT) => {
  const calls: QueuedCall[] = [];

  return {
    push: (call: QueuedCall) => {
      if (calls.length >= limit) return;

      calls.push(call);
    },
    drain: (client: AnalyticsClient) => {
      for (const call of calls.splice(0)) replay(client, call);
    },
    clear: () => {
      calls.splice(0);
    },
    get size() {
      return calls.length;
    },
  };
};
