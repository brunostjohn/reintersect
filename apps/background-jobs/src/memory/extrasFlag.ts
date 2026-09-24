import type { MemoryEnabledOptions, MemoryOffSkipOptions } from "#memory/flag";
import { Effect } from "effect";
import { evaluateOrganizationFlag, logMemoryOff, memoryEnabled } from "#memory/flag";

export const MEMORY_EXTRAS_FLAG = "memoryExtras";

export const memoryExtrasEnabled = Effect.fn("memory.extrasFlag")((options: MemoryEnabledOptions) =>
  evaluateOrganizationFlag({ flag: MEMORY_EXTRAS_FLAG, ...options }),
);

export const logMemoryExtrasOff = ({ job, organizationId }: MemoryOffSkipOptions) =>
  Effect.logInfo("Skipped memory extras work because the extras are turned off", {
    job,
    organizationId,
  });

export interface MemoryExtrasGateOptions extends MemoryEnabledOptions {
  readonly job: string;
}

export const memoryExtrasOn = Effect.fn("memory.extrasGate")(function* (
  options: MemoryExtrasGateOptions,
) {
  const memoryOn = yield* memoryEnabled(options);

  if (!memoryOn) {
    yield* logMemoryOff(options);

    return false;
  }

  const extrasOn = yield* memoryExtrasEnabled(options);

  if (!extrasOn) yield* logMemoryExtrasOff(options);

  return extrasOn;
});
