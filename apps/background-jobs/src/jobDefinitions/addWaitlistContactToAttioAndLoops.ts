import { Schema } from "effect";
import { defineJob } from "#lib/jobs/defineJob";

export const AddWaitlistContactToAttioAndLoopsDefinition = defineJob({
  id: "add-waitlist-contact-to-attio-and-loops",
  payload: Schema.Struct({
    email: Schema.String,
  }),
});
