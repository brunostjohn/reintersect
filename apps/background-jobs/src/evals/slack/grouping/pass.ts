import type { CircleProposalDraft } from "@reintersect/chat-import/grouping";
import type { ChatImportGroupingConfig } from "#chatImport/grouping/config";
import type { GroupingStageStubs } from "#evals/slack/grouping/types";
import type { GeneratedWorkspace } from "#evals/slack/workspace/types";
import { Effect, Option } from "effect";
import { CHAT_IMPORT_GROUPING_CAPS } from "#chatImport/grouping/config";
import { runGroupingPipeline } from "#chatImport/grouping/pipeline";
import { isMapReusable, stubbedDraft } from "#evals/slack/grouping/offline";

const EVAL_REQUEST = 0;

export interface GroupingPassOptions {
  readonly importId: string;
  readonly workspace: GeneratedWorkspace;
  readonly previous: Option.Option<CircleProposalDraft>;
  readonly config: ChatImportGroupingConfig;
  readonly embeddings: boolean;
  readonly stubs: GroupingStageStubs;
}

export const runGroupingPass = Effect.fn("evals.slack.grouping.pass")(function* ({
  importId,
  workspace,
  previous,
  config,
  embeddings,
  stubs,
}: GroupingPassOptions) {
  const { input, workspaceName } = workspace;
  const mapReused = isMapReusable({ input, draft: previous });

  const prepared = yield* Effect.if((stubs.naming || stubs.escalation) && !mapReused, {
    onTrue: () =>
      Effect.asSome(
        stubbedDraft({ importId, request: EVAL_REQUEST, workspace, config, embeddings, stubs }),
      ),
    onFalse: () => Effect.succeedNone,
  });
  const grouped = yield* runGroupingPipeline({
    importId,
    workspaceName,
    request: EVAL_REQUEST,
    input,
    draft: Option.orElse(
      Option.map(prepared, ({ draft }) => draft),
      () => previous,
    ),
    saveDraft: () => Effect.void,
    config,
    caps: CHAT_IMPORT_GROUPING_CAPS,
    embeddings,
  });

  return {
    result: grouped.result,
    draft: grouped.draft,
    costUsd: grouped.costUsd,
    models: grouped.models,
    mapReused,
    timingsMs: Option.match(prepared, {
      onNone: () => grouped.timingsMs,
      onSome: ({ timingsMs }) => ({ ...grouped.timingsMs, ...timingsMs }),
    }),
  };
});
