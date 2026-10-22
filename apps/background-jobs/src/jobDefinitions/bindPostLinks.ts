import { Schema } from "effect";
import { defineJob } from "#lib/jobs/defineJob";

export const BIND_POST_LINKS_JOB = "bind-post-links";

export const BindPostLinksDefinition = defineJob({
  id: BIND_POST_LINKS_JOB,
  payload: Schema.Struct({ postId: Schema.String, derived: Schema.Boolean }),
  concurrency: 4,
});
