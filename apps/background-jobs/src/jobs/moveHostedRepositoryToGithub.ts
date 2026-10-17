import { Effect, Schema } from "effect";
import { moveHostedRepositoryToGithub } from "#hostedRepositories/index";
import { createJob } from "#lib/jobs/index";

export const MoveHostedRepositoryToGithub = createJob({
  id: "move-hosted-repository-to-github",
  payload: Schema.Struct({
    repositoryId: Schema.String,
    owner: Schema.String,
    name: Schema.String,
    wireDeploys: Schema.Boolean,
    memberId: Schema.String,
  }),
  run: Effect.fn("jobs.moveHostedRepositoryToGithub")(function* (payload) {
    yield* moveHostedRepositoryToGithub(payload);
  }),
});
