import type { ToolApprovalSummary } from "#ai/approvals/index";
import type { IntegrationInsertOutput } from "./schemas";
import type {
  AgentApp,
  AgentManifestBlock,
  IntegrationInsertHost,
  IntegrationInsertRequest,
  IntegrationTurnUser,
} from "./types";
import { untrustedContent, untrustedText } from "@reintersect/effect/utils";
import { type JSONSchema7, jsonSchema, tool } from "ai";
import { Array, Effect, Match, Option, Record, Runtime } from "effect";
import { MAX_CONNECTION_WRITES } from "#circleAgent/ledgerTools";
import { approvalValue } from "./actionTools";
import { insertAgentBlock } from "./insertBlock";
import { describedSchema, modelJsonSchema, objectSchema } from "./jsonSchema";

const EMPTY_PROPS_SCHEMA = { type: "object", properties: {} };

const INSERTED_BLOCK_SOURCE = "the app that rendered the block";

const CIRCLE_ID_PROPERTY = {
  type: "string",
  description:
    "The circle where the member will share the block, from GetCircles. Leave it out when they have not said.",
};

export interface InsertToolDefinitionOptions {
  readonly app: Pick<AgentApp, "name"> & Partial<Pick<AgentApp, "trusted">>;
  readonly block: Pick<AgentManifestBlock, "title" | "description" | "props">;
  readonly host: IntegrationInsertHost;
}

const insertInputSchema = ({ block, host }: InsertToolDefinitionOptions) =>
  objectSchema({
    properties: {
      props: describedSchema(
        Option.match(Option.fromNullable(block.props), {
          onNone: () => EMPTY_PROPS_SCHEMA,
          onSome: modelJsonSchema,
        }),
        `The ${block.title} block's settings.`,
      ),
      ...(host.kind === "chat" ? { circleId: CIRCLE_ID_PROPERTY } : {}),
    },
    required: ["props"],
  });

const HOST_GUIDANCE: Record<IntegrationInsertHost["kind"], string> = {
  chat: "Use it when the member asks for this block. The block is not posted anywhere: it appears in this chat for the member to place in a conversation, and it is discarded if nobody places it within a week.",
  reply:
    "Use it when someone asks for this block here. The block is added under your reply in this conversation, so keep your reply short and do not repeat what the block shows. It counts as your one change in connected apps for this turn.",
};

export const insertToolDefinition = (options: InsertToolDefinitionOptions) => ({
  description: Array.join(
    Array.filter(
      [
        `Prepare a new ${untrustedText(options.block.title)} block from ${untrustedText(options.app.name)}.`,
        Option.match(Option.fromNullable(options.block.description), {
          onNone: () => "",
          onSome: (text) => untrustedContent({ source: options.app.name, text }),
        }),
        HOST_GUIDANCE[options.host.kind],
        options.app.trusted === false
          ? "It uses a development version of the app, so use it only when the member asks for that version."
          : "",
      ],
      (sentence) => sentence.length > 0,
    ),
    " ",
  ),
  inputSchema: insertInputSchema(options),
});

const INSERT_FAILURE_TEXT: Record<
  Extract<IntegrationInsertOutput, { status: "failed" }>["reason"],
  string
> = {
  "invalid-props": "The settings did not match what the block accepts.",
  "circle-not-found": "The member is not in that circle, so the block was not prepared.",
  "read-only-circle": "That circle is read-only, so the block was not prepared.",
  "limit-reached": `You may make up to ${MAX_CONNECTION_WRITES} changes in connected apps per turn, and this turn already made ${MAX_CONNECTION_WRITES}, so the block was not added. Start a run for work that needs more than ${MAX_CONNECTION_WRITES} changes.`,
  unavailable: "The app is unavailable right now, so the block was not prepared.",
  failed: "The app could not prepare the block.",
};

const INSERTED_TEXT: Record<IntegrationInsertHost["kind"], string> = {
  chat: "It is shown in this chat for the member to place in a conversation.",
  reply: "It will appear under your reply.",
};

export const insertModelOutput =
  (host: IntegrationInsertHost) =>
  ({ output }: { readonly output: IntegrationInsertOutput }) =>
    Match.value(output).pipe(
      Match.when({ status: "inserted" }, ({ block, text }) => ({
        type: "text" as const,
        value: `Prepared the ${untrustedText(block.title)} block (blockId ${block.blockId}). ${INSERTED_TEXT[host.kind]} It reads:\n${untrustedContent({ source: INSERTED_BLOCK_SOURCE, text })}`,
      })),
      Match.when({ status: "failed" }, ({ reason, issues }) => ({
        type: "error-text" as const,
        value: Array.join([INSERT_FAILURE_TEXT[reason], ...(issues ?? [])], "\n"),
      })),
      Match.exhaustive,
    );

export const describeInsertApproval =
  ({ app, block }: Pick<IntegrationInsertToolOptions, "app" | "block">) =>
  (request: IntegrationInsertRequest) =>
    Effect.succeed({
      appName: app.name,
      appId: app.appId,
      toolTitle: block.title,
      summary: block.description ?? block.title,
      arguments: Array.map(Record.toEntries(request.props), ([label, value]) => ({
        label,
        value: approvalValue(value),
      })),
      destructive: false,
    } satisfies ToolApprovalSummary);

export interface IntegrationInsertToolOptions {
  readonly app: AgentApp;
  readonly block: AgentManifestBlock;
  readonly host: IntegrationInsertHost;
  readonly user: IntegrationTurnUser;
  readonly runtime: Runtime.Runtime<Effect.Effect.Context<ReturnType<typeof insertAgentBlock>>>;
}

export const integrationInsertTool = ({
  app,
  block,
  host,
  user,
  runtime,
}: IntegrationInsertToolOptions) => {
  const { description, inputSchema } = insertToolDefinition({ app, block, host });

  return tool({
    description,
    inputSchema: jsonSchema<IntegrationInsertRequest>(inputSchema as JSONSchema7),
    execute: (request, { abortSignal }) =>
      Runtime.runPromise(
        runtime,
        insertAgentBlock({
          user,
          installId: app.installId,
          blockType: block.type,
          host,
          request,
        }),
        { signal: abortSignal },
      ),
    toModelOutput: ({ output }) => insertModelOutput(host)({ output }),
  });
};
