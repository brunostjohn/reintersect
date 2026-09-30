import type { MemoryEnabledOptions } from "#memory/flag";
import { Effect } from "effect";
import { evaluateOrganizationFlag } from "#memory/flag";

export const CALLS_FLAG = "calls";

export const callsEnabled = Effect.fn("calls.flag")((options: MemoryEnabledOptions) =>
  evaluateOrganizationFlag({ flag: CALLS_FLAG, ...options }),
);
