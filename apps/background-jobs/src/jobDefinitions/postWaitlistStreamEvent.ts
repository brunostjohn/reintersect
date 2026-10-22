import { WaitlistStreamEvent } from "@reintersect/effect/workspaceAccess";
import { defineJob } from "#lib/jobs/defineJob";

export const PostWaitlistStreamEventDefinition = defineJob({
  id: "post-waitlist-stream-event",
  payload: WaitlistStreamEvent,
});
