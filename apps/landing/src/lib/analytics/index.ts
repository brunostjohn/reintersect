import type {
  AnalyticsClient,
  AnalyticsEventName,
  AnalyticsEvents,
  AnalyticsOptions,
} from "./types";
import { loadPostHog } from "./posthog";
import { createAnalyticsQueue } from "./queue";
import { afterPageInteractive } from "./schedule";

export type { AnalyticsEvents, AnalyticsOptions, WaitlistSurface } from "./types";

type AnalyticsStatus = "idle" | "loading" | "ready" | "failed";

const runtime = {
  client: null as AnalyticsClient | null,
  status: "idle" as AnalyticsStatus,
};
const queue = createAnalyticsQueue();

export const capture = <Event extends AnalyticsEventName>(
  event: Event,
  properties: AnalyticsEvents[Event],
) => {
  try {
    if (runtime.client) runtime.client.capture(event, properties);
    else if (runtime.status !== "failed") queue.push({ kind: "capture", event, properties });
  } catch {
    return;
  }
};

export const identify = (distinctId: string) => {
  try {
    if (runtime.client) runtime.client.identify(distinctId);
    else if (runtime.status !== "failed") queue.push({ kind: "identify", distinctId });
  } catch {
    return;
  }
};

const activate = (client: AnalyticsClient | null) => {
  if (!client) {
    runtime.status = "failed";
    queue.clear();
    return;
  }

  runtime.client = client;
  runtime.status = "ready";
  queue.drain(client);
};

export const startAnalytics = (options: AnalyticsOptions) => {
  if (runtime.status !== "idle") return;

  runtime.status = "loading";
  afterPageInteractive(() => {
    void loadPostHog(options).then(activate);
  });
};
