import type { AnalyticsClient, AnalyticsOptions } from "./types";
import { carriesInviteCode, redactInviteCodes } from "./redact";

export const REPLAY_BLOCK_SELECTOR = ".scene-frame";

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
      disable_session_recording: carriesInviteCode(window.location.search),
      before_send: redactInviteCodes,
    });
  } catch {
    return null;
  }
};
