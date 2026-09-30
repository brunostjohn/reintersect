import type { MemoryEnabledOptions } from "#memory/flag";
import { Effect } from "effect";
import { evaluateOrganizationFlag } from "#memory/flag";

export const CALLS_LIVE_FLAG = "callsLive";

export const callsLiveEnabled = Effect.fn("calls.liveFlag")((options: MemoryEnabledOptions) =>
  evaluateOrganizationFlag({ flag: CALLS_LIVE_FLAG, ...options }),
);
