import { Schema } from "effect";
import { defineJob } from "#lib/jobs/defineJob";

export const MoveHostedRepositoryToGithubDefinition = defineJob({
  id: "move-hosted-repository-to-github",
  payload: Schema.Struct({
    repositoryId: Schema.String,
    owner: Schema.String,
    name: Schema.String,
    wireDeploys: Schema.Boolean,
    memberId: Schema.String,
  }),
});
