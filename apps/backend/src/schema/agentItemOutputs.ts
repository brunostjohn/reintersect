import { Schema } from "effect";

export type AgentItemOutputJson =
  | string
  | number
  | boolean
  | null
  | ReadonlyArray<AgentItemOutputJson>
  | { readonly [key: string]: AgentItemOutputJson };

const AgentItemOutputJsonSchema: Schema.Schema<AgentItemOutputJson> = Schema.suspend(() =>
  Schema.Union(
    Schema.String,
    Schema.JsonNumber,
    Schema.Boolean,
    Schema.Null,
    Schema.Array(AgentItemOutputJsonSchema),
    Schema.Record({ key: Schema.String, value: AgentItemOutputJsonSchema }),
  ).annotations({ description: "The tool output exactly as the agent received it." }),
).annotations({ identifier: "AgentItemOutputJson" });

export const AgentItemOutputSchema = Schema.Struct({ output: AgentItemOutputJsonSchema });

export type AgentItemOutput = typeof AgentItemOutputSchema.Type;
