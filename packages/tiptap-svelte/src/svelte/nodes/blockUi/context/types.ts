import type {
  IntegrationBlockArgs,
  IntegrationBlockRow,
  IntegrationBlockTally,
  IntegrationBlockViewerValue,
  IntegrationBlockVoter,
} from "@reintersect/tiptap/isomorphic/blockUiView";
import type { FromAdapter } from "#svelte/adapters/reactiveQuery.ts";

export type {
  DispatchCompleted,
  DispatchFailed,
  DispatchFailureReason,
  DispatchNotice,
  DispatchOptions,
  DispatchOutcome,
  IntegrationBlockActionsAdapter,
  IntegrationBlockArgs,
  IntegrationBlockAudienceSlot,
  IntegrationBlockInputValue,
  IntegrationBlockInputValues,
  IntegrationBlockMode,
  IntegrationBlockRow,
  IntegrationBlockSearchOption,
  IntegrationBlockTally,
  IntegrationBlockView,
  IntegrationBlockViewerValue,
  IntegrationBlockVoter,
  SearchOptionsRequest,
  SearchOutcome,
  SetViewerValueOptions,
} from "@reintersect/tiptap/isomorphic/blockUiView";

export interface IntegrationBlockDataAdapter {
  readonly viewer: IntegrationBlockVoter | undefined;
  readonly useBlock: FromAdapter<IntegrationBlockRow | null, IntegrationBlockArgs>;
  readonly useViewerValues: FromAdapter<
    ReadonlyArray<IntegrationBlockViewerValue>,
    IntegrationBlockArgs
  >;
  readonly useTallies: FromAdapter<ReadonlyArray<IntegrationBlockTally>, IntegrationBlockArgs>;
}
