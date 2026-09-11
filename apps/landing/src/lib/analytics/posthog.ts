import type { AnalyticsClient, AnalyticsOptions } from "./types";

export const REPLAY_BLOCK_SELECTOR = ".product-replica";

export const loadPostHog = async ({
  token,
  apiHost,
  uiHost,
  defaults,
}: AnalyticsOptions): Promise<AnalyticsClient | null> => {
  try {
    const { default: posthog } = await import("posthog-js");

    return posthog.init(token, {
      api_host: apiHost,
      ui_host: uiHost,
      defaults,
      session_recording: { blockSelector: REPLAY_BLOCK_SELECTOR },
    });
  } catch {
    return null;
  }
};
