import type { ChainPart, IndexedChainPart } from "$lib/components/agents/parts/types";
import type { IntegrationNoticeTone, IntegrationToolKind, IntegrationToolPart } from "./types";
import {
  IntegrationActionOutput,
  IntegrationInsertOutput,
  McpInputRequestedOutput,
} from "@reintersect/background-jobs/ai/integrations";
import { Array, Match, Option, Record, Schema } from "effect";
import { approvalRequestOf } from "$lib/components/agents/approvals/approvalRequest";

const INSERT_TOOL_TYPE = /^tool-integration_insert_([a-z0-9-]+)_([a-z0-9-]+)(?:_dev)?$/u;

const ACTION_TOOL_TYPE = /^tool-integration_action_([a-z0-9-]+)_([a-z0-9-]+)_(.+?)(?:_dev)?$/u;

const MCP_TOOL_TYPE = /^tool-mcp_(.+?)__(.+)$/u;

const McpToolOutputStatus = Schema.Struct({
  status: Schema.Literal(
    "completed",
    "connection-required",
    "scope-required",
    "input-required",
    "failed",
  ),
  isError: Schema.optional(Schema.Boolean),
});

export type McpToolOutputStatus = typeof McpToolOutputStatus.Type;

export const integrationToolKindOf = (type: string): Option.Option<IntegrationToolKind> =>
  Option.firstSomeOf([
    Option.map(
      Option.fromNullable(INSERT_TOOL_TYPE.exec(type)),
      ([, slug = "", blockType = ""]) => ({
        kind: "insert" as const,
        slug,
        blockType,
      }),
    ),
    Option.map(
      Option.fromNullable(ACTION_TOOL_TYPE.exec(type)),
      ([, slug = "", blockType = "", action = ""]) => ({
        kind: "action" as const,
        slug,
        blockType,
        action,
      }),
    ),
    Option.map(Option.fromNullable(MCP_TOOL_TYPE.exec(type)), ([, slug = "", tool = ""]) => ({
      kind: "mcp" as const,
      slug,
      tool,
    })),
  ]);

export const isIntegrationToolPart = (part: {
  readonly type: string;
}): part is IntegrationToolPart => Option.isSome(integrationToolKindOf(part.type));

export const toolDisplayName = (name: string) => name.replace(/[_-]+/gu, " ").trim();

export const settledOutputOf = (part: IntegrationToolPart) =>
  part.state === "output-available" && part.preliminary !== true ? part.output : undefined;

export const insertOutputOf = Schema.decodeUnknownOption(IntegrationInsertOutput);

export const actionOutputOf = Schema.decodeUnknownOption(IntegrationActionOutput);

export const mcpOutputOf = Schema.decodeUnknownOption(McpToolOutputStatus);

const decodeInputRequest = Schema.decodeUnknownOption(McpInputRequestedOutput);

export const inputRequestOf = (part: IntegrationToolPart) =>
  part.state === "output-available" && part.preliminary === true
    ? decodeInputRequest(part.output)
    : Option.none();

export const noticeToneOf = (tone: string): IntegrationNoticeTone =>
  Match.value(tone).pipe(
    Match.whenOr("success", "warning", "danger", "info", (known) => known),
    Match.when("error", () => "danger" as const),
    Match.orElse(() => "neutral" as const),
  );

export const offeredArgumentLines = (
  offered: ReadonlyArray<Record.ReadonlyRecord<string, unknown>>,
) =>
  Array.map(offered, (args) =>
    Array.join(
      Array.map(Record.toEntries(args), ([key, value]) => `${key}: ${JSON.stringify(value)}`),
      ", ",
    ),
  );

export const safeExternalUrl = (url: string) =>
  Option.liftThrowable(() => new URL(url))().pipe(
    Option.filter(({ protocol }) => protocol === "https:"),
    Option.map(({ href }) => href),
  );

const awaitsMember = (part: IntegrationToolPart) =>
  Option.isSome(inputRequestOf(part)) ||
  (part.state === "output-available" &&
    part.preliminary === true &&
    Option.isSome(approvalRequestOf(part.output)));

const integrationPartOf = (part: { readonly type: string }) =>
  isIntegrationToolPart(part) ? Option.some(part) : Option.none<IntegrationToolPart>();

export const pendingRequestParts = (
  items: ReadonlyArray<IndexedChainPart>,
  fullParts: ReadonlyMap<number, ChainPart>,
) =>
  Array.filterMap(items, ({ part, partIndex }) =>
    integrationPartOf(fullParts.get(partIndex) ?? part).pipe(
      Option.filter(awaitsMember),
      Option.map((found) => ({ part: found, partIndex })),
    ),
  );
