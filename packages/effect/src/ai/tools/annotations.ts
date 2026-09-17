import type { Tool } from "@effect/ai";
import type { InvocationStatusText } from "./types";
import { Context, Option } from "effect";

export class InvocationStatus extends Context.Tag("@reintersect/effect/ai/tools/InvocationStatus")<
  InvocationStatus,
  InvocationStatusText
>() {}

export const invocationMeta = ({ invoking, invoked }: InvocationStatusText) => ({
  "openai/toolInvocation/invoking": invoking,
  "openai/toolInvocation/invoked": invoked,
});

export const toolInvocationMeta = (tool: Tool.Any) =>
  Context.getOption(tool.annotations, InvocationStatus).pipe(
    Option.map(invocationMeta),
    Option.getOrUndefined,
  );
