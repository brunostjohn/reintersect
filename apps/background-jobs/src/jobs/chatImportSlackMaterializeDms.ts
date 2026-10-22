import { Effect } from "effect";
import { materializeDirectMessages } from "#chatImport/slack/dmMaterialize";
import { ChatImportSlackMaterializeDmsDefinition } from "#jobDefinitions/chatImportSlackMaterializeDms";
import { implementJob } from "#lib/jobs/index";

export const ChatImportSlackMaterializeDms = implementJob(ChatImportSlackMaterializeDmsDefinition, {
  run: Effect.fn("ChatImportSlackMaterializeDmsJob.run")(function* (payload) {
    yield* materializeDirectMessages(payload);
  }),
});
