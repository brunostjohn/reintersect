import type {
  Context as AiSdkContext,
  ExecutableTool,
  Tool,
  ToolExecutionOptions,
} from "@ai-sdk/provider-utils";
import type { TryAppPreviewOutput } from "@reintersect/database/agentTranscript";
import type { ToolSet } from "ai";
import type { ToolApprovalSummary } from "#ai/approvals/index";
import type {
  TryAppPreviewInput,
  TryAppPreviewRunRequest,
  TryCommandOptionValue,
} from "./trySchemas";
import type { AppBuilderUser, LoadAppBuilderToolsOptions } from "./types";
import { m } from "@reintersect/copy/messages";
import { Array, Effect, Match, Option, Predicate, Record } from "effect";
import { makeToolApprovalGate, requireToolApproval } from "#ai/approvals/index";
import { TRY_APP_PREVIEW_NEEDS_APPROVAL } from "./constants";
import { refusedOutput, tryRunOf } from "./tryOutput";
import { loadOwnedVersion } from "./versions";

export type TryAppPreviewTool = ExecutableTool<
  Tool<TryAppPreviewInput, TryAppPreviewOutput, AiSdkContext>
>;

type TryExecutionOptions = ToolExecutionOptions<AiSdkContext>;

const optionText = (value: TryCommandOptionValue) =>
  Match.value(value).pipe(
    Match.when(Predicate.isString, (text) => text),
    Match.when(Predicate.isNumber, String),
    Match.when(Predicate.isBoolean, String),
    Match.when({ kind: "appObject" }, ({ title }) => title),
    Match.orElse(({ name }) => name),
  );

const runArguments = (run: TryAppPreviewRunRequest) =>
  Match.value(run).pipe(
    Match.discriminatorsExhaustive("kind")({
      command: ({ options = {} }) =>
        Array.map(Record.toEntries(options), ([label, value]) => ({
          label,
          value: optionText(value),
        })),
      messageAction: ({ message }) => [
        { label: m.agent_approvals_app_try_approval_test_message(), value: message.text },
      ],
    }),
  );

export const describeTryApproval =
  (user: AppBuilderUser) =>
  ({ appId, versionId, run }: TryAppPreviewInput) =>
    Effect.gen(function* () {
      const owned = yield* loadOwnedVersion({ user, appId, versionId });

      const tried = tryRunOf(run);
      const label = tried.kind === "command" ? `/${tried.name}` : tried.name;
      const appName = Option.match(owned, { onNone: () => appId, onSome: ({ app }) => app.name });

      return {
        appName,
        appId,
        toolTitle: label,
        summary: m.agent_approvals_app_try_approval_summary({
          run: label,
          appName,
          version: Option.match(owned, {
            onNone: () => versionId,
            onSome: ({ number }) => String(number),
          }),
        }),
        arguments: runArguments(run),
        destructive: false,
      } satisfies ToolApprovalSummary;
    });

const needsApproval = ({ run }: TryAppPreviewInput) =>
  refusedOutput(tryRunOf(run), {
    reason: "needs-approval",
    message: Option.some(TRY_APP_PREVIEW_NEEDS_APPROVAL),
    findings: [],
  });

export interface TryApprovalOptions {
  readonly tool: TryAppPreviewTool;
  readonly turn: LoadAppBuilderToolsOptions;
}

const refusingUnattended = (tool: TryAppPreviewTool): ToolSet[string] => ({
  ...tool,
  execute: (input: TryAppPreviewInput, options: TryExecutionOptions) =>
    input.changesConnectedTools ? needsApproval(input) : tool.execute(input, options),
});

const approvingWhenChanging = ({ tool, turn }: TryApprovalOptions) =>
  Effect.map(
    makeToolApprovalGate({
      conversationId: turn.conversationId,
      user: turn.user,
      agentKind: turn.agentKind,
    }),
    (approvals): ToolSet[string] =>
      approvals.apply<ToolSet>({
        TryAppPreview: requireToolApproval({
          tool,
          describe: describeTryApproval(turn.user),
          when: ({ changesConnectedTools }) => changesConnectedTools,
        }),
      }).TryAppPreview,
  );

export const withTryApproval = (options: TryApprovalOptions) =>
  Match.value(options.turn.mode).pipe(
    Match.when("unattended", () => Effect.succeed(refusingUnattended(options.tool))),
    Match.when("attended", () => approvingWhenChanging(options)),
    Match.exhaustive,
  );
