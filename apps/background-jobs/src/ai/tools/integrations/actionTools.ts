import type { ToolApprovalSummary } from "#ai/approvals/index";
import type { IntegrationActionOutput } from "./schemas";
import type {
  AgentApp,
  AgentManifestAction,
  AgentManifestBlock,
  IntegrationActionRequest,
  IntegrationTurnUser,
} from "./types";
import { authorizeIntegrationBlock, loadIntegrationBlock } from "@reintersect/effect/services";
import { untrustedContent, untrustedText } from "@reintersect/effect/utils";
import { type JSONSchema7, jsonSchema, tool } from "ai";
import { Array, Effect, Match, Option, Predicate, pipe, Record, Runtime } from "effect";
import { approvalPreviewOf } from "./approvalPreview";
import { invokeIntegrationAction } from "./invokeAction";
import { describedSchema, modelJsonSchema, objectSchema } from "./jsonSchema";

const OFFERED_TEXT_MAX_CHARS = 2000;

const ACTION_REPLY_SOURCE = "the app that ran the action";

export interface IntegrationActionToolOptions {
  readonly app: AgentApp;
  readonly block: AgentManifestBlock;
  readonly action: AgentManifestAction;
  readonly user: IntegrationTurnUser;
  readonly runtime: Runtime.Runtime<
    Effect.Effect.Context<ReturnType<typeof invokeIntegrationAction>>
  >;
}

export const actionNeedsApproval = ({
  app,
  action,
}: Pick<IntegrationActionToolOptions, "app" | "action">) =>
  !(app.trusted && action.hints.readOnly) || action.hints.destructive || action.input !== undefined;

const actionInputSchema = (action: AgentManifestAction) =>
  objectSchema({
    properties: {
      blockId: {
        type: "string",
        description:
          "The blockId of the block to act on, copied from the blockId of an <AppBlock> in a conversation you read.",
      },
      ...Option.match(Option.fromNullable(action.args), {
        onNone: () => ({}),
        onSome: (args) => ({
          args: describedSchema(
            modelJsonSchema(args),
            "Arguments for the action. Leave them out when the block offers the action only one way.",
          ),
        }),
      }),
      ...Option.match(Option.fromNullable(action.input), {
        onNone: () => ({}),
        onSome: (input) => ({
          input: describedSchema(
            modelJsonSchema(input),
            "Values the member would fill in on the block before running the action.",
          ),
        }),
      }),
    },
    required: ["blockId"],
  });

const actionDescription = ({ app, block, action }: IntegrationActionToolOptions) =>
  Array.join(
    Array.filter(
      [
        `Run the ${action.name} action.`,
        `It acts on a ${untrustedText(block.title)} block from ${untrustedText(app.name)}.`,
        Option.match(Option.fromNullable(action.description), {
          onNone: () => "",
          onSome: (text) => untrustedContent({ source: app.name, text }),
        }),
        action.hints.readOnly ? "It only reads." : "It changes the block or data in the app.",
        app.trusted
          ? ""
          : 'It acts only on blocks whose <AppBlock> shows "Install: dev", which come from a development version of the app.',
        actionNeedsApproval({ app, action })
          ? "The member is asked to approve it before it runs."
          : "",
        "The result includes what the block shows afterwards.",
      ],
      (sentence) => sentence.length > 0,
    ),
    " ",
  );

const offeredText = (offered: ReadonlyArray<unknown> | undefined) =>
  JSON.stringify(offered ?? []).slice(0, OFFERED_TEXT_MAX_CHARS);

const FAILURE_TEXT: Record<
  Extract<IntegrationActionOutput, { status: "failed" }>["reason"],
  string
> = {
  "not-found":
    'No block of this kind from this install of the app has that blockId. Copy the blockId from the conversation; blocks whose <AppBlock> shows "Install: dev" use the tools ending in _dev.',
  "not-offered": "The block does not offer this action right now with these arguments.",
  ambiguous: "The block offers this action in more than one way. Pass args matching one of them.",
  "invalid-input": "The input did not match what the action accepts. Fix the values and try again.",
  forbidden: "The member cannot act on this block, so nothing ran.",
  closed: "The block is closed, so its actions no longer run.",
  stale: "The block changed while you were acting. Read it again before you retry.",
  unavailable: "The app is unavailable right now, so nothing ran. Continue without it.",
  failed: "The app could not run the action.",
};

const appReplyText = (output: Extract<IntegrationActionOutput, { status: "completed" }>) =>
  Array.join(
    [
      ...Option.toArray(
        Option.map(Option.fromNullable(output.notice), ({ text }) => `The app said: ${text}`),
      ),
      ...Option.toArray(
        Option.map(
          Option.fromNullable(output.fieldErrors),
          (errors) =>
            `The app rejected some values: ${Array.join(
              Array.map(Record.toEntries(errors), ([field, message]) => `${field}: ${message}`),
              "; ",
            )}`,
        ),
      ),
      ...Option.toArray(
        Option.map(Option.fromNullable(output.openUrl), (url) => `The app returned a link: ${url}`),
      ),
    ],
    "\n",
  );

const completedText = (output: Extract<IntegrationActionOutput, { status: "completed" }>) =>
  Array.join(
    [
      "The action ran.",
      ...Option.toArray(
        Option.map(
          Option.liftPredicate(appReplyText(output), (text) => text.length > 0),
          (text) => untrustedContent({ source: ACTION_REPLY_SOURCE, text }),
        ),
      ),
      ...Option.toArray(
        Option.map(Option.fromNullable(output.text), (text) => `The block now reads:\n${text}`),
      ),
    ],
    "\n",
  );

const actionModelOutput = (output: IntegrationActionOutput, appName: string) =>
  Match.value(output).pipe(
    Match.when({ status: "completed" }, (completed) => ({
      type: "text" as const,
      value: completedText(completed),
    })),
    Match.when({ status: "failed" }, ({ reason, offered }) => ({
      type: "error-text" as const,
      value: Match.value(reason).pipe(
        Match.whenOr(
          "not-offered",
          "ambiguous",
          (offeredReason) =>
            `${FAILURE_TEXT[offeredReason]} Offered args:\n${untrustedContent({ source: appName, text: offeredText(offered) })}`,
        ),
        Match.orElse((other) => FAILURE_TEXT[other]),
      ),
    })),
    Match.exhaustive,
  );

const NO_PREVIEW: Pick<ToolApprovalSummary, "preview" | "previewBlock"> = {};

export const approvalValue = (value: unknown) =>
  pipe(
    Option.liftPredicate(value, Predicate.isString),
    Option.getOrElse(() => String(JSON.stringify(value))),
  );

export const describeActionApproval =
  ({
    app,
    block,
    action,
    user,
  }: Pick<IntegrationActionToolOptions, "app" | "block" | "action" | "user">) =>
  (request: IntegrationActionRequest) =>
    Effect.gen(function* () {
      const preview = yield* loadIntegrationBlock(request.blockId).pipe(
        Effect.flatMap((stored) =>
          Effect.if(stored.installId === app.installId, {
            onTrue: () =>
              Effect.as(
                authorizeIntegrationBlock(stored, user),
                approvalPreviewOf(stored, block.title),
              ),
            onFalse: () => Effect.succeed(NO_PREVIEW),
          }),
        ),
        Effect.catchTags({
          IntegrationBlockNotFoundError: () => Effect.succeed(NO_PREVIEW),
          IntegrationBlockForbiddenError: () => Effect.succeed(NO_PREVIEW),
        }),
      );

      return {
        appName: app.name,
        appId: app.appId,
        toolTitle: action.name,
        summary: action.description ?? block.description ?? block.title,
        arguments: pipe(
          [...Record.toEntries(request.args ?? {}), ...Record.toEntries(request.input ?? {})],
          Array.map(([label, value]) => ({ label, value: approvalValue(value) })),
        ),
        destructive: action.hints.destructive,
        ...preview,
      } satisfies ToolApprovalSummary;
    });

export const integrationActionTool = (options: IntegrationActionToolOptions) =>
  tool({
    description: actionDescription(options),
    inputSchema: jsonSchema<IntegrationActionRequest>(
      actionInputSchema(options.action) as JSONSchema7,
    ),
    execute: (request, { abortSignal }) =>
      Runtime.runPromise(
        options.runtime,
        invokeIntegrationAction({
          user: options.user,
          installId: options.app.installId,
          blockType: options.block.type,
          action: options.action.name,
          request,
        }),
        { signal: abortSignal },
      ),
    toModelOutput: ({ output }) => actionModelOutput(output, options.app.name),
  });
