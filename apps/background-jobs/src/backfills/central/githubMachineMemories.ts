import { Effect, Schema } from "effect";
import { MemoryFollowupsBestEffort } from "#memory/followups";
import { defineBackfill } from "./definition";
import { discoverGithubMachineMemories } from "./githubMachineMemoriesDiscovery";
import { retractGithubMachineMemories } from "./githubMachineMemoriesProcessing";

export const GithubMachineMemoriesParametersSchema = Schema.Struct({
  dryRun: Schema.optionalWith(Schema.Boolean, { default: () => true }).annotations({
    default: true,
    description:
      "Look up every source on GitHub and report what would be retracted without retracting anything. Set to false to retract.",
  }),
});

export type GithubMachineMemoriesParameters = typeof GithubMachineMemoriesParametersSchema.Type;

export const GithubMachineMemoriesBackfill = defineBackfill({
  id: "github-machine-memories",
  title: "Machine-written GitHub memories",
  description:
    "Retract GitHub pull request memories whose only sources are comments or reviews a bot or app wrote, or the description of a pull request an app opened, including deleted comments whose memory names a bot or only repeats the pull request description, and imported memories quoted only from bot reviews or from an app-opened pull request's description. Every source is looked up on GitHub, and anything it can't settle is kept.",
  completion:
    "No current memory from the pull request rests only on comments or reviews a bot or app wrote, or on the description of a pull request an app opened. Search indexes and profiles refresh asynchronously.",
  version: 1,
  maxConcurrency: 1,
  parameters: GithubMachineMemoriesParametersSchema,
  discover: discoverGithubMachineMemories,
  process: (options) =>
    retractGithubMachineMemories(options).pipe(Effect.locally(MemoryFollowupsBestEffort, true)),
});
