import type { MutatorResult } from "@reintersect/database/zero";
import type {
  DispatchOptions,
  DispatchOutcome,
  IntegrationBlockActionsAdapter,
  SearchOptionsRequest,
  SearchOutcome,
} from "@reintersect/tiptap/isomorphic/blockUiView";
import { m } from "@reintersect/copy/messages";
import { useZero } from "@reintersect/database/zero/react";
import { mutators } from "@reintersect/zero";
import { Effect, Predicate, Record } from "effect";
import { useMemo } from "react";
import { ReintersectClientRuntime } from "@/lib/effect/client";
import { IntegrationBlocksRPCClient } from "@/lib/effect/rpc";
import { runMutation } from "@/lib/runMutation";
import { showToast } from "@/lib/toast";

const UNAVAILABLE: DispatchOutcome = { status: "failed", reason: "unavailable" };

const SEARCH_FAILED: SearchOutcome = { status: "failed" };

const dispatchAction = ({ input, ...options }: DispatchOptions) =>
  Effect.gen(function* () {
    const client = yield* IntegrationBlocksRPCClient;

    return yield* client.DispatchIntegrationBlockAction({
      ...options,
      ...(input === undefined ? {} : { input: Record.filter(input, Predicate.isNotNull) }),
    });
  }).pipe(
    Effect.catchAll((error) =>
      Effect.logWarning("Integration block action failed to reach the backend", { error }).pipe(
        Effect.as(UNAVAILABLE),
      ),
    ),
  );

const searchOptions = (request: SearchOptionsRequest) =>
  Effect.gen(function* () {
    const client = yield* IntegrationBlocksRPCClient;

    return yield* client.SearchIntegrationBlockOptions(request);
  }).pipe(Effect.orElseSucceed(() => SEARCH_FAILED));

const refreshBlock = (blockId: string) =>
  Effect.gen(function* () {
    const client = yield* IntegrationBlocksRPCClient;

    yield* client.RefreshIntegrationBlock({ blockId });
  }).pipe(
    Effect.catchAll((error) =>
      Effect.logWarning("Refreshing an integration block failed", { error }),
    ),
  );

const commit = (result: MutatorResult, failure: string) => {
  const notify = () => showToast({ kind: "error", title: failure });

  runMutation(result, { silent: true });
  void Promise.all([result.client, result.server]).then((outcomes) => {
    if (outcomes.some((outcome) => outcome.type === "error")) notify();
  }, notify);
};

export const useIntegrationBlockActions = () => {
  const z = useZero();

  return useMemo(
    (): IntegrationBlockActionsAdapter => ({
      dispatch: (options) => ReintersectClientRuntime.runPromise(dispatchAction(options)),
      setViewerValue: (options) =>
        commit(
          z.mutate(mutators.integrationBlock.setViewerValue(options)),
          m.integration_blocks_vote_failed(),
        ),
      reopen: (blockId) =>
        commit(
          z.mutate(mutators.integrationBlock.reopen({ blockId })),
          m.integration_blocks_reopen_failed(),
        ),
      searchOptions: (request) => ReintersectClientRuntime.runPromise(searchOptions(request)),
      refresh: (blockId) => void ReintersectClientRuntime.runPromise(refreshBlock(blockId)),
    }),
    [z],
  );
};
