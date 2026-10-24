import type { Schema } from "effect";
import { InvocationStatus } from "@reintersect/effect/ai";
import { Context, JSONSchema, Option } from "effect";
import { describe, expect, it } from "vitest";
import { AppBuilderToolkit } from "#ai/tools/appBuilder/tools";
import { CodingToolkit } from "#ai/tools/coding/tools";
import { HostedRepositoryToolkit } from "#ai/tools/hostedRepositories/tools";
import { ConversationStatusToolkit } from "#circleAgent/conversationStatus/toolkit";
import { DmReachSearchReintersect, ReadMyDirectMessages } from "#circleAgent/dmReach/index";
import { NotepadToolkit } from "#circleAgent/notepad/tools";
import { OpenSharedConversation } from "#circleAgent/outcomeToolkit";
import { ScheduleCall } from "#circleAgent/scheduleCallTool";
import { DirectScopedToolkit } from "#dmExtras/agent/scopedTools";
import {
  AgentOnlyReintersectToolkit,
  ExecuteToolkit,
  PrivateConversationToolkit,
  ReintersectToolkit,
} from "./reintersectToolkit";

interface JsonSchemaNode {
  readonly $ref?: string;
  readonly $defs?: Record<string, JsonSchemaNode>;
  readonly type?: string;
  readonly description?: string;
  readonly properties?: Record<string, JsonSchemaNode>;
  readonly items?: JsonSchemaNode;
  readonly anyOf?: ReadonlyArray<JsonSchemaNode>;
  readonly oneOf?: ReadonlyArray<JsonSchemaNode>;
  readonly propertyNames?: JsonSchemaNode;
  readonly patternProperties?: Record<string, JsonSchemaNode>;
  readonly additionalProperties?: JsonSchemaNode | boolean;
}

interface ToolDefinition {
  readonly name: string;
  readonly description: string;
  readonly parametersSchema: Schema.Schema.AnyNoContext;
  readonly annotations: Context.Context<never>;
}

const STATUS_TEXT_LIMIT = 64;

const invocationStatusProblems = (tool: ToolDefinition) =>
  Context.getOption(tool.annotations, InvocationStatus).pipe(
    Option.match({
      onNone: () => [`${tool.name}: missing InvocationStatus`],
      onSome: ({ invoking, invoked }) =>
        [invoking, invoked]
          .filter((text) => text.trim().length === 0 || text.length > STATUS_TEXT_LIMIT)
          .map((text) => `${tool.name}: ${JSON.stringify(text)}`),
    }),
  );

const AUTOMATIC_DESCRIPTION =
  /^(a string|an integer|a number|a positive|a non-negative|a boolean|a value|an array|an object)\b/i;

const toolsOf = (toolkit: { readonly tools: Record<string, unknown> }) =>
  Object.values(toolkit.tools) as ReadonlyArray<ToolDefinition>;

const tools = [
  ...new Map(
    [
      AppBuilderToolkit,
      CodingToolkit,
      HostedRepositoryToolkit,
      ReintersectToolkit,
      AgentOnlyReintersectToolkit,
      ExecuteToolkit,
      PrivateConversationToolkit,
    ]
      .flatMap(toolsOf)
      .concat([ScheduleCall as unknown as ToolDefinition])
      .map((tool) => [tool.name, tool] as const),
  ).values(),
  ...toolsOf(DirectScopedToolkit),
  ...toolsOf(NotepadToolkit),
  ...toolsOf(ConversationStatusToolkit),
  ...[ReadMyDirectMessages, DmReachSearchReintersect, OpenSharedConversation].map(
    (tool) => tool as unknown as ToolDefinition,
  ),
];

const referencedNode = (root: JsonSchemaNode, node: JsonSchemaNode) => {
  const name = node.$ref?.split("/").at(-1);

  return name === undefined ? node : (root.$defs?.[name] ?? node);
};

const childNodes = (node: JsonSchemaNode): ReadonlyArray<readonly [string, JsonSchemaNode]> => [
  ...Object.entries(node.properties ?? {}).map(([key, child]) => [`.${key}`, child] as const),
  ...(node.items === undefined ? [] : [["[]", node.items] as const]),
  ...[...(node.anyOf ?? []), ...(node.oneOf ?? [])]
    .filter((member) => member.type !== "null")
    .map((member) => ["", member] as const),
  ...(node.propertyNames === undefined ? [] : [["{key}", node.propertyNames] as const]),
  ...Object.values(node.patternProperties ?? {}).map((child) => ["{value}", child] as const),
  ...(typeof node.additionalProperties === "object"
    ? [["{value}", node.additionalProperties] as const]
    : []),
];

const undocumentedParameters = (tool: ToolDefinition) => {
  const root = JSONSchema.make(tool.parametersSchema) as unknown as JsonSchemaNode;
  const walk = (node: JsonSchemaNode, path: string): ReadonlyArray<string> => {
    const target = referencedNode(root, node);
    const description = node.description ?? target.description;
    const offender =
      description === undefined || AUTOMATIC_DESCRIPTION.test(description)
        ? [`${path}: ${description ?? "missing"}`]
        : [];

    return [
      ...offender,
      ...childNodes(target).flatMap(([suffix, child]) => walk(child, `${path}${suffix}`)),
    ];
  };

  return Object.entries(root.properties ?? {}).flatMap(([name, property]) =>
    walk(property, `${tool.name}.${name}`),
  );
};

describe("tool descriptions", () => {
  it("describes every tool the model can call", () => {
    expect(
      tools.filter((tool) => tool.description.trim().length === 0).map((tool) => tool.name),
    ).toEqual([]);
  });

  it("describes every parameter, nested field, array item, and record key", () => {
    expect(tools.flatMap(undocumentedParameters)).toEqual([]);
  });

  it("gives every tool short invoking and invoked status text", () => {
    expect(tools.flatMap(invocationStatusProblems)).toEqual([]);
  });
});
