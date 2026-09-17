import { Tool } from "@effect/ai";
import { InvocationStatus } from "@reintersect/effect/ai";
import { Effect, Schema } from "effect";
import { SentenceText } from "#ai/tools/lib";

export const ReportProgress = Tool.make("ReportProgress", {
  description:
    "Tell the people waiting on you what you have learned, while you are still working. Use it between tool calls, roughly every five to ten calls, and ONLY when something happened that a waiting person would want to know: a finding that changes the plan, a dead end, a new phase of the work starting. Saying nothing is the right call when nothing has changed. Never post on a schedule, never narrate mechanics you are about to perform, and never repeat an earlier update. This is never your answer or your final report, only a note from the middle of the work; you still write the reply itself as ordinary text at the end of the turn.",
  parameters: {
    update: Schema.propertySignature(SentenceText).annotations({
      description:
        "One or two sentences of ordinary prose, in Reintersect markdown, addressed to the people following the run.",
    }),
  },
  success: Schema.Struct({ acknowledged: Schema.Literal(true) }),
  failure: Schema.Any,
})
  .annotate(Tool.Title, "Report Progress")
  .annotate(InvocationStatus, { invoking: "Reporting progress", invoked: "Reported progress" })
  .annotate(Tool.Readonly, false)
  .annotate(Tool.Destructive, false)
  .annotate(Tool.Idempotent, false)
  .annotate(Tool.OpenWorld, false);

export const ReportProgressLive = () => Effect.succeed({ acknowledged: true } as const);
