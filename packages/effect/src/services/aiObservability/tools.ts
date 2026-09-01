import { Tool } from "@effect/ai";
import { Array, Option, Schema } from "effect";
import { safeJson } from "#services/aiObservability/messages/postHog";
import { utf8ByteLength } from "#services/aiObservability/payloadBudget";

export const PostHogTool = Schema.Struct({
  type: Schema.Literal("function"),
  function: Schema.Struct({
    name: Schema.String,
    description: Schema.optional(Schema.String),
    parameters: Schema.Unknown,
  }),
});

export type PostHogTool = typeof PostHogTool.Type;

export const TOOLS_BUDGET_BYTES = 500_000;

const OPAQUE_PARAMETERS = { type: "object" } as const;

interface ToolDefinition {
  readonly name: string;
  readonly description?: string | undefined;
  readonly parameters: unknown;
}

const postHogTool = ({ name, description, parameters }: ToolDefinition): PostHogTool => ({
  type: "function",
  function: { name, ...(description === undefined ? {} : { description }), parameters },
});

export const toolsFromEffectTools = (tools: ReadonlyArray<Tool.Any>): ReadonlyArray<PostHogTool> =>
  Array.filterMap(tools, (tool) =>
    Tool.isUserDefined(tool)
      ? Option.some(
          postHogTool({
            name: tool.name,
            description: tool.description,
            parameters: Tool.getJsonSchemaFromSchemaAst(tool.parametersSchema.ast),
          }),
        )
      : Option.none(),
  );

interface ToolkitLike {
  readonly tools: Record<string, Tool.Any>;
}

export const toolsFromEffectToolkit = (toolkit: ToolkitLike): ReadonlyArray<PostHogTool> =>
  toolsFromEffectTools(Object.values(toolkit.tools));

const AiSdkPreparedTool = Schema.Struct({
  type: Schema.Literal("function"),
  name: Schema.String,
  description: Schema.optional(Schema.String),
  inputSchema: Schema.Unknown,
});

const decodePreparedTool = Schema.decodeUnknownOption(AiSdkPreparedTool);

export const toolsFromAiSdkPreparedTools = (
  tools: ReadonlyArray<Record<string, unknown>> | undefined,
): ReadonlyArray<PostHogTool> =>
  Array.filterMap(tools ?? [], (tool) =>
    Option.map(decodePreparedTool(tool), (prepared) =>
      postHogTool({
        name: prepared.name,
        description: prepared.description,
        parameters: prepared.inputSchema,
      }),
    ),
  );

export const fitToolsToBudget = (tools: ReadonlyArray<PostHogTool>) =>
  utf8ByteLength(safeJson(tools)) <= TOOLS_BUDGET_BYTES
    ? { tools, truncated: false }
    : {
        tools: tools.map((tool) => ({
          ...tool,
          function: { ...tool.function, parameters: OPAQUE_PARAMETERS },
        })),
        truncated: true,
      };
