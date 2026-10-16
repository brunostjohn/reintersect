import type { McpConnectorState, McpListedTools } from "./types";
import { Array, Duration, Match, Option, Order, pipe, Record, Schema } from "effect";
import {
  MCP_SNAPSHOT_DEFAULT_TTL,
  MCP_SNAPSHOT_MAX_TOOLS,
  MCP_SNAPSHOT_MIN_TTL,
  MCP_TOOL_SCHEMA_MAX_CHARS,
  MCP_TOOL_TEXT_MAX_CHARS,
} from "./constants";
import {
  McpJsonObjectSchema,
  type McpSnapshotTool,
  type McpToolAccess,
  type McpToolAnnotations,
  type McpToolApproval,
  type McpToolReconsentReason,
} from "./schemas";

const BoundedText = Schema.String.pipe(
  Schema.transform(Schema.String, {
    decode: (text) => text.slice(0, MCP_TOOL_TEXT_MAX_CHARS),
    encode: (text) => text,
  }),
);

const BoundedJsonObject = McpJsonObjectSchema.pipe(
  Schema.filter((schema) => JSON.stringify(schema).length <= MCP_TOOL_SCHEMA_MAX_CHARS),
);

const ListedToolSchema = Schema.Struct({
  name: Schema.String.pipe(Schema.minLength(1), Schema.maxLength(128)),
  title: Schema.optional(BoundedText),
  description: Schema.optional(BoundedText),
  inputSchema: BoundedJsonObject,
  outputSchema: Schema.optional(BoundedJsonObject),
  annotations: Schema.optional(
    Schema.Struct({
      title: Schema.optional(BoundedText),
      readOnlyHint: Schema.optional(Schema.Boolean),
      destructiveHint: Schema.optional(Schema.Boolean),
      idempotentHint: Schema.optional(Schema.Boolean),
      openWorldHint: Schema.optional(Schema.Boolean),
    }),
  ),
});

const BY_NAME = Order.mapInput(Order.string, (tool: McpSnapshotTool) => tool.name);

export const accessOf = (annotations: McpToolAnnotations): McpToolAccess => {
  const readOnly = annotations.readOnlyHint === true;

  return { readOnly, destructive: !readOnly && annotations.destructiveHint !== false };
};

export const approvalAllowedFor = (
  annotations: McpToolAnnotations,
  approval: McpToolApproval,
): McpToolApproval =>
  approval === "never" && accessOf(annotations).destructive ? "default" : approval;

export const mcpToolAccessOf = (tools: ReadonlyArray<McpSnapshotTool>) =>
  Array.map(tools, ({ name, annotations }) => ({ name, ...accessOf(annotations) }));

export const reconsentReasonsOf = (tool: McpSnapshotTool) => {
  const current = accessOf(tool.annotations);

  return Option.match(Option.fromNullable(tool.consented), {
    onNone: (): ReadonlyArray<McpToolReconsentReason> => ["new"],
    onSome: (consented) =>
      Array.getSomes([
        Option.liftPredicate("write" as const, () => consented.readOnly && !current.readOnly),
        Option.liftPredicate(
          "destructive" as const,
          () => !consented.destructive && current.destructive,
        ),
      ]),
  });
};

const snapshotToolOf = (listed: unknown) =>
  Schema.decodeUnknownOption(ListedToolSchema)(listed).pipe(
    Option.map(({ annotations, title, ...tool }) => ({
      ...tool,
      title: title ?? annotations?.title,
      annotations: {
        readOnlyHint: annotations?.readOnlyHint,
        destructiveHint: annotations?.destructiveHint,
        idempotentHint: annotations?.idempotentHint,
        openWorldHint: annotations?.openWorldHint,
      },
    })),
  );

export const mergeToolSnapshot = (
  previous: ReadonlyArray<McpSnapshotTool>,
  listed: ReadonlyArray<unknown>,
) => {
  const prior = Record.fromIterableBy(previous, (tool) => tool.name);

  return pipe(
    listed,
    Array.filterMap(snapshotToolOf),
    Array.dedupeWith((left, right) => left.name === right.name),
    Array.take(MCP_SNAPSHOT_MAX_TOOLS),
    Array.map(
      (tool): McpSnapshotTool => ({
        ...tool,
        consented: Option.getOrNull(
          Option.flatMapNullable(Record.get(prior, tool.name), ({ consented }) => consented),
        ),
        approval: Option.match(Record.get(prior, tool.name), {
          onNone: (): McpToolApproval => "default",
          onSome: ({ approval }) => approvalAllowedFor(tool.annotations, approval),
        }),
      }),
    ),
    Array.sort(BY_NAME),
  );
};

export interface ConsentToolSnapshotOptions {
  readonly tools: ReadonlyArray<McpSnapshotTool>;
  readonly approvals: Readonly<Record<string, McpToolApproval>>;
}

export const consentToolSnapshot = ({ tools, approvals }: ConsentToolSnapshotOptions) =>
  Array.map(
    tools,
    (tool): McpSnapshotTool => ({
      ...tool,
      consented: accessOf(tool.annotations),
      approval: approvalAllowedFor(
        tool.annotations,
        Option.getOrElse(Record.get(approvals, tool.name), () => "default" as const),
      ),
    }),
  );

export const connectorStatusFor = (
  current: McpConnectorState,
  tools: ReadonlyArray<McpSnapshotTool>,
): McpConnectorState =>
  Match.value(current).pipe(
    Match.when("Disabled", () => "Disabled" as const),
    Match.orElse(() =>
      Array.some(tools, (tool) => reconsentReasonsOf(tool).length > 0)
        ? ("AwaitingReconsent" as const)
        : ("Active" as const),
    ),
  );

export const snapshotTtlMs = ({
  ttlMs,
  eraProvisional,
}: Pick<McpListedTools, "ttlMs" | "eraProvisional">) =>
  pipe(
    ttlMs,
    Option.filter(() => !eraProvisional),
    Option.map((millis) =>
      Duration.clamp(Duration.millis(millis), {
        minimum: MCP_SNAPSHOT_MIN_TTL,
        maximum: MCP_SNAPSHOT_DEFAULT_TTL,
      }),
    ),
    Option.getOrElse(() => (eraProvisional ? MCP_SNAPSHOT_MIN_TTL : MCP_SNAPSHOT_DEFAULT_TTL)),
    Duration.toMillis,
  );
