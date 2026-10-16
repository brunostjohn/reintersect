import type {
  DispatchOptions,
  DispatchOutcome,
  SearchOptionsRequest,
  SearchOutcome,
} from "@reintersect/tiptap-svelte/integrationBlocks";
import { m } from "@reintersect/copy/messages";
import { setIntegrationBlockActionsAdapter } from "@reintersect/tiptap-svelte/integrationBlocks";
import { mutators } from "@reintersect/zero";
import { Effect, Predicate, Record } from "effect";
import { useZeroMutation } from "$lib/components/zero";
import { IntegrationBlocksRPCClient, ReintersectClientRuntime } from "$lib/effect";

const UNAVAILABLE: DispatchOutcome = { status: "failed", reason: "unavailable" };

const SEARCH_FAILED: SearchOutcome = { status: "failed" };

export const dispatchIntegrationBlock = ({ input, ...options }: DispatchOptions) =>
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

export const searchIntegrationBlockOptions = (request: SearchOptionsRequest) =>
  Effect.gen(function* () {
    const client = yield* IntegrationBlocksRPCClient;

    return yield* client.SearchIntegrationBlockOptions(request);
  }).pipe(Effect.catchAll(() => Effect.succeed(SEARCH_FAILED)));

export const provideIntegrationBlockActions = () => {
  const setViewerValue = useZeroMutation(() => ({
    mutator: mutators.integrationBlock.setViewerValue,
    errorMessage: m.integration_blocks_vote_failed(),
  }));
  const reopen = useZeroMutation(() => ({
    mutator: mutators.integrationBlock.reopen,
    errorMessage: m.integration_blocks_reopen_failed(),
  }));

  setIntegrationBlockActionsAdapter({
    dispatch: (options) => ReintersectClientRuntime.runPromise(dispatchIntegrationBlock(options)),
    setViewerValue: (options) => void setViewerValue.mutate(options),
    reopen: (blockId) => void reopen.mutate({ blockId }),
    searchOptions: (request) =>
      ReintersectClientRuntime.runPromise(searchIntegrationBlockOptions(request)),
    refresh: (blockId) =>
      void ReintersectClientRuntime.runPromise(
        Effect.gen(function* () {
          const client = yield* IntegrationBlocksRPCClient;

          yield* client.RefreshIntegrationBlock({ blockId });
        }).pipe(
          Effect.catchAll((error) =>
            Effect.logWarning("Refreshing an integration block failed", { error }),
          ),
        ),
      ),
  });
};
