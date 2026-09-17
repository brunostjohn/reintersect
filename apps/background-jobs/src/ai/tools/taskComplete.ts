import { Tool } from "@effect/ai";
import { InvocationStatus } from "@reintersect/effect/ai";
import { Effect, Schema } from "effect";
import { SentenceText } from "#ai/tools/lib";

export const TaskComplete = Tool.make("TaskComplete", {
  description:
    "Declare that you finished the task, in one sentence describing what you actually did. Call this exactly once, as the very last thing you emit in the turn, AFTER you have written your reply as normal text, never instead of that reply and never before it. The sentence is shown to everyone following this run and sent to them as a notification, so write it for someone who has not read the conversation: concrete, past tense, no preamble, no markdown, no questions.",
  parameters: {
    summary: Schema.propertySignature(SentenceText).annotations({
      description:
        'One sentence naming what you did and where the result lives, for example "Filed three Linear issues for the retry ladder and linked them in the conversation."',
    }),
  },
  success: Schema.Struct({ acknowledged: Schema.Literal(true) }),
  failure: Schema.Any,
})
  .annotate(Tool.Title, "Task Complete")
  .annotate(InvocationStatus, { invoking: "Wrapping up the task", invoked: "Wrapped up the task" })
  .annotate(Tool.Readonly, false)
  .annotate(Tool.Destructive, false)
  .annotate(Tool.Idempotent, true)
  .annotate(Tool.OpenWorld, false);

export const TaskCompleteLive = () => Effect.succeed({ acknowledged: true } as const);
