import { Tool } from "@effect/ai";
import { m } from "@reintersect/copy/messages";
import { InvocationStatus } from "@reintersect/effect/ai";
import { Effect, Schema } from "effect";
import { CAPABILITY_GUIDE } from "./capabilityGuide";

export const ReadCapabilityGuide = Tool.make("ReadCapabilityGuide", {
  description:
    "Read the maintained Reintersect capability guide when someone asks what the agent can do, how the product works, or where to start with Reintersect. Includes example requests, prerequisites, and differences between @reintersect replies and full agent runs. This is product reference, not a report of current permissions or connected accounts. Reuse it while it remains in context; do not call it for routine tasks.",
  parameters: {},
  success: Schema.String,
})
  .annotate(InvocationStatus, {
    invoking: m.agents_activity_capability_guide_invoking(),
    invoked: m.agents_activity_capability_guide_invoked(),
  })
  .annotate(Tool.Readonly, true)
  .annotate(Tool.Destructive, false)
  .annotate(Tool.Idempotent, true)
  .annotate(Tool.OpenWorld, false);

export const ReadCapabilityGuideLive = () => Effect.succeed(CAPABILITY_GUIDE);
