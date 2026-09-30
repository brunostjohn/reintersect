import type { EffectToolFn } from "@reintersect/effect/ai";
import { Tool } from "@effect/ai";
import { PrismaService } from "@reintersect/database";
import { InvocationStatus } from "@reintersect/effect/ai";
import { CurrentUser } from "@reintersect/effect/services";
import { Array, Effect, Schema } from "effect";
import {
  agentCallsOf,
  CallNotFoundError,
  callDetailText,
  findReadableCall,
  transcriptStats,
} from "#ai/calls/index";
import { EntityId, ToolExecutionFailedError, withSafeToolFailure } from "#ai/tools/lib";

export const GetCall = Tool.make("GetCall", {
  parameters: {
    callId: Schema.propertySignature(EntityId).annotations({
      description: "The call id from GetCalls, a SearchReintersect call result, or the message.",
    }),
  },
  description:
    "Read one call: when it happened, who joined, its summary with key points, what it agreed, action items with owners and open questions, and how much transcript and chat it has. Summary items cite transcript segments as [s12]; read around a segment with ReadCallTranscript before quoting what someone said.",
  dependencies: [CurrentUser, PrismaService],
  success: Schema.Struct({
    text: Schema.String.annotations({ description: "The call as markdown." }),
  }),
  failure: Schema.Union(CallNotFoundError, ToolExecutionFailedError),
})
  .annotate(Tool.Title, "Get Call")
  .annotate(InvocationStatus, { invoking: "Opening a call", invoked: "Opened a call" })
  .annotate(Tool.Readonly, true)
  .annotate(Tool.Destructive, false)
  .annotate(Tool.Idempotent, true)
  .annotate(Tool.OpenWorld, false);

export const GetCallLive = Effect.fn("ai.GetCallLive")(function* ({
  callId,
}: Tool.Parameters<typeof GetCall>): EffectToolFn<typeof GetCall> {
  const row = yield* findReadableCall(callId);

  const [calls, stats] = yield* withSafeToolFailure(
    Effect.all([agentCallsOf([row]), transcriptStats(row)]),
  );

  return {
    text: Array.match(calls, {
      onEmpty: () => `Call ${callId} could not be read.`,
      onNonEmpty: (loaded) => callDetailText({ call: Array.headNonEmpty(loaded), stats }),
    }),
  };
});
