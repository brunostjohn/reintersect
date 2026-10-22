import { Effect } from "effect";
import { releaseWindow, whenWindowDue } from "#circleChat/jobs/pass";
import { DM_STRUCTURE_JOB, DM_STRUCTURE_WINDOW, dmStructureWindowKey } from "#dmExtras/constants";
import { runDmStructuring } from "#dmExtras/run";
import { DmExtrasScheduling, dmWindowJobKey } from "#dmExtras/scheduling";
import { StructureDmPairDefinition } from "#jobDefinitions/structureDmPair";
import { implementJob } from "#lib/jobs/index";

export const StructureDmPair = implementJob(StructureDmPairDefinition, {
  run: Effect.fn("StructureDmPairJob.run")(function* ({ pairKey, deadlineAt }) {
    const scheduling = yield* DmExtrasScheduling;

    yield* whenWindowDue({
      key: dmStructureWindowKey(pairKey),
      timing: DM_STRUCTURE_WINDOW,
      deadlineAt,
      digest: runDmStructuring({
        pairKey,
        requestKey: `${DM_STRUCTURE_JOB}-${dmWindowJobKey({ pairKey, deadlineAt })}`,
      }).pipe(Effect.as(true)),
      reschedule: (window) => scheduling.structure({ pairKey, deadlineAt: window.deadlineAt }),
    });
  }),
  onFinalFailure: ({ pairKey, deadlineAt }) =>
    releaseWindow({ key: dmStructureWindowKey(pairKey), deadlineAt }),
});
