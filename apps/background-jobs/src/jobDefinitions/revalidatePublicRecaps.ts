import { Schema } from "effect";
import { defineJob } from "#lib/jobs/defineJob";

export const RevalidatePublicRecapsDefinition = defineJob({
  id: "revalidate-public-recaps",
  payload: Schema.Struct({ callIds: Schema.NonEmptyArray(Schema.String) }),
});
