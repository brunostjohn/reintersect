import type { Context, Tool } from "@ai-sdk/provider-utils";
import type { EffectClientTool } from "#ai/vercelSdk/types";
import { tool as toolVercel } from "ai";
import { toAiSchema } from "#ai/vercelSdk/utils";

export function clientTool<
  INPUT,
  OUTPUT,
  OUTPUT_ENCODED = OUTPUT,
  CONTEXT extends Context = Context,
>(tool: EffectClientTool<INPUT, CONTEXT, OUTPUT, OUTPUT_ENCODED>): Tool<INPUT, OUTPUT, CONTEXT>;

export function clientTool(tool: any): any {
  const { inputSchema, contextSchema, outputSchema, ...rest } = tool;

  return toolVercel({
    ...rest,
    execute: undefined,
    inputSchema: toAiSchema(inputSchema),
    contextSchema: contextSchema ? toAiSchema(contextSchema) : undefined,
    outputSchema: toAiSchema(outputSchema),
  });
}
