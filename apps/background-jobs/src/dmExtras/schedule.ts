import type { QuietWindowActivity } from "#lib/jobs/quietWindow";
import { logAndIgnoreFailure } from "@reintersect/effect/utils";
import { dmPairKey } from "@reintersect/zero/mutations";
import { Effect, Option } from "effect";
import { advanceQuietWindows } from "#lib/jobs/quietWindow";
import { DM_STRUCTURE_WINDOW, dmStructureWindowKey } from "./constants.ts";
import { DmExtrasScheduling } from "./scheduling.ts";

export interface ScheduleDmExtrasOptions {
  readonly fromMemberId: string;
  readonly toMemberId: string;
  readonly activity: QuietWindowActivity;
}

export const scheduleDmExtras = Effect.fn("dmExtras.schedule")(function* ({
  fromMemberId,
  toMemberId,
  activity,
}: ScheduleDmExtrasOptions) {
  const scheduling = yield* DmExtrasScheduling;

  if (fromMemberId === toMemberId) return;

  const pairKey = dmPairKey(fromMemberId, toMemberId);
  const windows = yield* advanceQuietWindows({
    activity,
    windows: [{ key: dmStructureWindowKey(pairKey), timing: DM_STRUCTURE_WINDOW }],
  });

  yield* Effect.forEach(
    windows,
    ({ deadlineAt }) => scheduling.structure({ pairKey, deadlineAt }),
    { discard: true },
  );
});

export interface SchedulePromiseExtractionOptions {
  readonly source: "call";
  readonly callId: string;
  readonly transcriptVersion: number;
}

export const schedulePromiseExtraction = Effect.fn("dmExtras.schedule.callPromises")(
  function* ({ callId, transcriptVersion }: SchedulePromiseExtractionOptions) {
    const scheduling = yield* Effect.serviceOption(DmExtrasScheduling);

    if (Option.isNone(scheduling)) {
      return yield* Effect.logWarning("No job scheduler here; call promises aren't extracted", {
        callId,
      });
    }

    yield* scheduling.value.callPromises({ callId, transcriptVersion });
  },
  logAndIgnoreFailure({ label: "Couldn't schedule promise extraction for a call" }),
);
