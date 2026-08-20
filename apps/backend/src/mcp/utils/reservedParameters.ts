import type { Tool } from "@effect/ai";
import { Effect, SchemaAST } from "effect";

const declaresContextParameter = (tool: Tool.Any) =>
  SchemaAST.getPropertySignatures(tool.parametersSchema.ast).some(
    (property) => property.name === "context",
  );

export const ensureNoReservedContextParameter = (tools: ReadonlyArray<Tool.Any>) => {
  const offenders = tools.filter(declaresContextParameter).map((tool) => tool.name);

  return Effect.dieMessage(
    `"context" is a reserved MCP tool parameter: analytics injects it into every advertised input schema and strips it from arguments before decoding, so a tool-declared "context" never reaches its handler. Rename the parameter on: ${offenders.join(", ")}`,
  ).pipe(Effect.when(() => offenders.length > 0));
};
