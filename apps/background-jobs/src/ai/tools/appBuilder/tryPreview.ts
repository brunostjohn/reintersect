import type { TryAppPreviewOutput, TryAppPreviewRun } from "@reintersect/database/agentTranscript";
import type { AppPreviewTryFailureReason, AppPreviewTryStatus } from "@reintersect/effect/services";
import type { TryAppPreviewRunRequest } from "./trySchemas";
import type { AppVersionRequest, LoadAppBuilderToolsOptions, TryTarget } from "./types";
import { AnalyticsService } from "@reintersect/effect/services";
import { logAndIgnoreFailure } from "@reintersect/effect/utils";
import { Effect, Either, Option, Record } from "effect";
import { followTry } from "./tryFollow";
import { refusedOutput, settledOutput, tryRunOf } from "./tryOutput";
import { prepareTry } from "./tryRun";
import { dispatchTry } from "./trySettle";
import { loadTryTarget } from "./tryTarget";

const ANALYTICS_FAILURES: Record.ReadonlyRecord<string, AppPreviewTryFailureReason> = {
  "unknown-command": "unknown_command",
  "unknown-action": "unknown_action",
  "invalid-input": "invalid_input",
  "app-error": "app_error",
  timeout: "timeout",
  unreachable: "unreachable",
  "invalid-answer": "invalid_answer",
  "not-installed": "not_installed",
};

export interface TryAppPreviewOptions extends AppVersionRequest {
  readonly turn: LoadAppBuilderToolsOptions;
  readonly run: TryAppPreviewRunRequest;
  readonly changesConnectedTools: boolean;
}

interface RunTryOptions {
  readonly turn: LoadAppBuilderToolsOptions;
  readonly target: TryTarget;
  readonly run: TryAppPreviewRunRequest;
  readonly tried: TryAppPreviewRun;
}

const runTry = Effect.fn("ai.appBuilder.runTry")(function* ({
  turn,
  target,
  run,
  tried,
}: RunTryOptions) {
  const prepared = yield* prepareTry({ user: turn.user, target, run });

  if (Either.isLeft(prepared)) return refusedOutput(tried, prepared.left);

  const { invocationId, settlement } = yield* dispatchTry({
    user: turn.user,
    target,
    prepared: prepared.right,
  });
  const followed = yield* followTry({ invocationId, target, settlement });

  return settledOutput({ target, run: tried, settlement: followed });
});

interface CaptureTryOptions extends Omit<TryAppPreviewOptions, "run"> {
  readonly tried: TryAppPreviewRun;
  readonly output: TryAppPreviewOutput;
}

const captureTry = Effect.fn("ai.appBuilder.captureTry")(function* ({
  turn,
  appId,
  versionId,
  changesConnectedTools,
  tried,
  output,
}: CaptureTryOptions) {
  const analytics = yield* AnalyticsService;

  const status: AppPreviewTryStatus = output.status;
  const failure =
    output.status === "failed" ? Record.get(ANALYTICS_FAILURES, output.reason) : Option.none();

  yield* analytics
    .forSubject({ userId: turn.user.userId, memberId: turn.user.memberId, orgId: turn.user.orgId })
    .capture("app_preview_tried", {
      app_id: appId,
      version_id: versionId,
      agent_kind: turn.agentKind,
      run_kind: tried.kind === "command" ? "command" : "message_action",
      status,
      ...Option.match(failure, {
        onNone: () => ({}),
        onSome: (reason) => ({ failure_reason: reason }),
      }),
      approval_required: changesConnectedTools,
    })
    .pipe(
      logAndIgnoreFailure({
        label: "Could not capture the app preview try",
        context: { appId, versionId },
      }),
    );
});

export const tryAppPreview = Effect.fn("ai.appBuilder.tryPreview")(function* ({
  turn,
  appId,
  versionId,
  run,
  changesConnectedTools,
}: TryAppPreviewOptions) {
  const tried = tryRunOf(run);
  const target = yield* loadTryTarget({
    user: turn.user,
    conversationId: turn.conversationId,
    appId,
    versionId,
  });

  if (Either.isLeft(target)) {
    return refusedOutput(tried, { reason: target.left, message: Option.none(), findings: [] });
  }

  const output = yield* runTry({ turn, target: target.right, run, tried });

  yield* captureTry({ turn, appId, versionId, changesConnectedTools, tried, output });

  return output;
});
