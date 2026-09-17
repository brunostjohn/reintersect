import { Tool } from "@effect/ai";
import { InvocationStatus } from "@reintersect/effect/ai";
import { Effect, Schema } from "effect";
import { SentenceText } from "#ai/tools/lib";

export const TaskFailed = Tool.make("TaskFailed", {
  description:
    "Declare that you could not finish the task, in one sentence explaining why. Call this exactly once, as the very last thing you emit in the turn, AFTER you have written your reply as normal text. Use it when the task is genuinely blocked, not when you merely need a person to decide something; ask with multiChoice instead. The sentence is shown to everyone following this run and sent to them as a notification, so name the obstacle plainly and in past tense: no preamble, no markdown, no questions.",
  parameters: {
    reason: Schema.propertySignature(SentenceText).annotations({
      description:
        'One sentence naming what stopped you, for example "The Linear workspace has no Platform team, so the issues could not be filed."',
    }),
  },
  success: Schema.Struct({ acknowledged: Schema.Literal(true) }),
  failure: Schema.Any,
})
  .annotate(Tool.Title, "Task Failed")
  .annotate(InvocationStatus, {
    invoking: "Reporting the failure",
    invoked: "Reported the failure",
  })
  .annotate(Tool.Readonly, false)
  .annotate(Tool.Destructive, false)
  .annotate(Tool.Idempotent, true)
  .annotate(Tool.OpenWorld, false);

export const TaskFailedLive = () => Effect.succeed({ acknowledged: true } as const);
