import type {
  TryAppPreviewFailureReason,
  TryAppPreviewRun,
} from "@reintersect/database/agentTranscript";
import type { ToolApprovalStatus } from "$lib/components/agents/approvals";
import type {
  AppBuilderActivity,
  AppBuilderActivityIcon,
  AppBuilderToolPart,
  AppTryAnswer,
} from "./types";
import { m } from "@reintersect/copy/messages";
import { TryAppPreviewOutput } from "@reintersect/database/agentTranscript";
import { decodeIntegrationBlockAttrs } from "@reintersect/tiptap/isomorphic";
import { Either, Match, Option, Schema } from "effect";
import {
  approvalRefusalOf,
  approvalRequestOf,
} from "$lib/components/agents/approvals/approvalRequest";

const TryAppPreviewInput = Schema.Struct({
  run: Schema.Union(
    Schema.Struct({ kind: Schema.Literal("command"), command: Schema.String }),
    Schema.Struct({ kind: Schema.Literal("messageAction"), action: Schema.String }),
  ),
});

const TRY_ANSWERS = {
  answered: (run: string) => m.agent_approvals_app_try_answered({ run }),
  streaming: (run: string) => m.agent_approvals_app_try_streaming({ run }),
  deferred: (run: string) => m.agent_approvals_app_try_deferred({ run }),
} satisfies Record<AppTryAnswer["status"], (run: string) => string>;

const TRY_FAILURES = {
  "not-found": (run: string) => m.agent_approvals_app_try_failed_not_found({ run }),
  "not-preview": (run: string) => m.agent_approvals_app_try_failed_not_preview({ run }),
  "not-this-conversation": (run: string) =>
    m.agent_approvals_app_try_failed_not_this_conversation({ run }),
  "not-installed": (run: string) => m.agent_approvals_app_try_failed_not_installed({ run }),
  "unknown-command": (run: string) => m.agent_approvals_app_try_failed_unknown_command({ run }),
  "unknown-action": (run: string) => m.agent_approvals_app_try_failed_unknown_action({ run }),
  "invalid-input": (run: string) => m.agent_approvals_app_try_failed_invalid_input({ run }),
  "app-error": (run: string) => m.agent_approvals_app_try_failed_app_error({ run }),
  timeout: (run: string) => m.agent_approvals_app_try_failed_timeout({ run }),
  unreachable: (run: string) => m.agent_approvals_app_try_failed_unreachable({ run }),
  "invalid-answer": (run: string) => m.agent_approvals_app_try_failed_invalid_answer({ run }),
  "needs-approval": (run: string) => m.agent_approvals_app_try_failed_needs_approval({ run }),
} satisfies Record<TryAppPreviewFailureReason, (run: string) => string>;

const decodeTry = Schema.decodeUnknownOption(TryAppPreviewOutput);

const decodeTryInput = Schema.decodeUnknownOption(TryAppPreviewInput);

const isAnswer = (output: TryAppPreviewOutput): output is AppTryAnswer =>
  output.status !== "failed";

const step = (icon: AppBuilderActivityIcon, label: string): AppBuilderActivity => ({
  icon,
  label,
});

const isTry = (part: AppBuilderToolPart) =>
  part.type === "tool-TryAppPreview" && part.state === "output-available";

const settledOutputOf = (part: AppBuilderToolPart) =>
  isTry(part) && part.preliminary !== true ? part.output : undefined;

const tryOutputOf = (part: AppBuilderToolPart) => decodeTry(settledOutputOf(part));

export const tryApprovalRequestOf = (part: AppBuilderToolPart) =>
  isTry(part) && part.preliminary === true ? approvalRequestOf(part.output) : Option.none();

const inputRunOf = (input: unknown) =>
  Option.map(
    decodeTryInput(input),
    ({ run }): TryAppPreviewRun =>
      run.kind === "command"
        ? { kind: run.kind, name: run.command }
        : { kind: run.kind, name: run.action },
  );

const runNameOf = (part: AppBuilderToolPart) =>
  tryOutputOf(part).pipe(
    Option.flatMapNullable(({ run }) => run),
    Option.orElse(() => inputRunOf(part.input)),
    Option.match({
      onNone: () => m.agent_approvals_app_try_run_fallback(),
      onSome: ({ kind, name }) => (kind === "command" ? `/${name}` : name),
    }),
  );

const approvalActivity = (status: ToolApprovalStatus, run: string) =>
  Match.value(status).pipe(
    Match.when("pending", () => step("approval", m.agent_approvals_app_try_waiting({ run }))),
    Match.when("approved", () => step("try", m.agent_approvals_app_try_running({ run }))),
    Match.when("denied", () => step("denied", m.agent_approvals_app_try_denied({ run }))),
    Match.when("expired", () => step("expired", m.agent_approvals_app_try_expired({ run }))),
    Match.exhaustive,
  );

const settledActivity = (part: AppBuilderToolPart, run: string) =>
  Option.firstSomeOf([
    Option.map(tryOutputOf(part), (output) =>
      isAnswer(output)
        ? step("try", TRY_ANSWERS[output.status](run))
        : step("alert", TRY_FAILURES[output.reason](run)),
    ),
    Option.map(approvalRefusalOf(settledOutputOf(part)), ({ status }) =>
      approvalActivity(status === "denied" ? "denied" : "expired", run),
    ),
  ]).pipe(Option.getOrElse(() => step("alert", m.agent_approvals_app_try_failed({ run }))));

export const tryActivity = (part: AppBuilderToolPart) => {
  const run = runNameOf(part);

  return Match.value(part.state).pipe(
    Match.when("output-available", () =>
      part.preliminary === true
        ? step("try", m.agent_approvals_app_try_running({ run }))
        : settledActivity(part, run),
    ),
    Match.when("output-denied", () => approvalActivity("denied", run)),
    Match.when("output-error", () => step("alert", m.agent_approvals_app_try_failed({ run }))),
    Match.orElse(() => step("try", m.agent_approvals_app_try_running({ run }))),
  );
};

export const tryApprovalActivity = (part: AppBuilderToolPart, status: ToolApprovalStatus) =>
  approvalActivity(status, runNameOf(part));

export const tryBlockOf = (part: AppBuilderToolPart) =>
  tryOutputOf(part).pipe(
    Option.filter(isAnswer),
    Option.flatMapNullable(({ block }) => block),
    Option.flatMap(({ blockId, appId, blockType, title, summary }) =>
      Either.getRight(
        decodeIntegrationBlockAttrs({
          blockId,
          appId,
          blockType,
          title,
          summary: summary.trim() === "" ? title : summary,
        }),
      ),
    ),
  );
