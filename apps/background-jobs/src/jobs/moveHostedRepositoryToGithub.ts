import { Effect } from "effect";
import { moveHostedRepositoryToGithub } from "#hostedRepositories/index";
import { MoveHostedRepositoryToGithubDefinition } from "#jobDefinitions/moveHostedRepositoryToGithub";
import { implementJob } from "#lib/jobs/index";

export const MoveHostedRepositoryToGithub = implementJob(MoveHostedRepositoryToGithubDefinition, {
  run: Effect.fn("jobs.moveHostedRepositoryToGithub")(function* (payload) {
    yield* moveHostedRepositoryToGithub(payload);
  }),
});
