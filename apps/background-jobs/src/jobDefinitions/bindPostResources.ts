import { Schema } from "effect";
import { defineJob } from "#lib/jobs/defineJob";

export const BIND_POST_RESOURCES_JOB = "bind-post-resources";

export const BindPostResourcesDefinition = defineJob({
  id: BIND_POST_RESOURCES_JOB,
  payload: Schema.Struct({ postId: Schema.String }),
  concurrency: 4,
});
