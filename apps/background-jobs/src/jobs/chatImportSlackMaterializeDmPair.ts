import type { MaterializeDmPairOptions } from "#chatImport/slack/dmMaterialize";
import { Effect } from "effect";
import { materializeDmPair } from "#chatImport/slack/dmMaterialize";
import { ChatImportSlackMaterializeDmPairDefinition } from "#jobDefinitions/chatImportSlackMaterializeDmPair";
import { implementJob } from "#lib/jobs/index";

export const ChatImportSlackMaterializeDmPair = implementJob(
  ChatImportSlackMaterializeDmPairDefinition,
  {
    run: Effect.fn("ChatImportSlackMaterializeDmPairJob.run")(function* (payload) {
      yield* materializeDmPair(payload);
    }),
    onFinalFailure: ({ importId, fromSourceUserId, toSourceUserId }: MaterializeDmPairOptions) =>
      Effect.logWarning("Slack DM pair materialization exhausted its attempts", {
        importId,
        fromSourceUserId,
        toSourceUserId,
      }),
  },
);
