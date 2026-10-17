import type { IntegrationBlockInactiveReason } from "@reintersect/tiptap/isomorphic/blockUiView";
import type { ReactiveQuery, ReactiveQueryStatus } from "#svelte/adapters/reactiveQuery.ts";
import type {
  DispatchFailureReason,
  DispatchOutcome,
  IntegrationBlockAudienceSlot,
  IntegrationBlockRow,
} from "#svelte/nodes/blockUi/context/index.ts";
import type { BlockUiAttribution } from "#svelte/nodes/blockUi/frame/types.ts";
import { setIsPhoneContext } from "@reintersect/ui/isMobile";
import { provideContentHydration } from "#svelte/adapters/contentHydration.svelte.ts";
import { provideContentMutations } from "#svelte/adapters/contentMutations.ts";
import { settledQuery } from "#svelte/adapters/reactiveQuery.ts";
import {
  setIntegrationBlockActionsAdapter,
  setIntegrationBlockDataAdapter,
} from "#svelte/nodes/blockUi/context/index.ts";
import { setBlockUiAssetAdapter } from "#svelte/nodes/blockUi/data/assets.ts";
import { STORY_ASSETS } from "#svelte/nodes/blockUi/data/storyNodes.ts";
import { StoryBlockBackend } from "#svelte/nodes/blockUi/interactive/stories/storyBackend.svelte.ts";
import { setIntegrationAppAdapter } from "#svelte/nodes/externalReference/providers/integration/appAdapter.ts";

export type StoryRowState = "ready" | "loading" | "error" | "missing";

export interface StoryBlockRow {
  readonly id: string;
  readonly summary: string;
  readonly tree: unknown;
  readonly final: boolean;
  readonly reopenable: boolean;
  readonly canReopen: boolean;
  readonly slots: ReadonlyArray<IntegrationBlockAudienceSlot>;
  readonly staleAfter: number | null;
  readonly mirror?: BlockUiAttribution;
  readonly developerMemberId?: string;
  readonly inactive?: IntegrationBlockInactiveReason;
}

export interface StoryIntegrationHostOptions {
  readonly row: StoryBlockRow;
  readonly state: StoryRowState;
  readonly readOnly: boolean;
  readonly adapters: boolean;
  readonly app: BlockUiAttribution;
  readonly dispatchFailure?: DispatchFailureReason;
  readonly onReopen?: (blockId: string) => void;
  readonly onRefresh?: (blockId: string) => void;
}

const STATUS: { readonly [State in StoryRowState]: ReactiveQueryStatus } = {
  ready: "complete",
  loading: "loading",
  error: "error",
  missing: "notFound",
};

const failedDispatch = (reason: DispatchFailureReason) => () =>
  Promise.resolve<DispatchOutcome>({ status: "failed", reason });

class StoryBlockQuery implements ReactiveQuery<IntegrationBlockRow | null> {
  readonly #options: StoryIntegrationHostOptions;
  #final = $state(false);

  constructor(options: StoryIntegrationHostOptions) {
    this.#options = options;
    this.#final = options.row.final;
  }

  get current() {
    const { row, state } = this.#options;

    if (state !== "ready") return undefined;

    return {
      id: row.id,
      revision: 1,
      final: this.#final,
      tree: row.tree,
      summary: row.summary,
      reopenable: row.reopenable,
      canReopen: row.canReopen,
      audienceSlots: row.slots,
      staleAfter: row.staleAfter,
      developerMemberId: row.developerMemberId,
      ...(row.mirror === undefined ? {} : { readOnly: true, attribution: row.mirror }),
      ...(row.inactive === undefined
        ? {}
        : { readOnly: true, inactive: row.inactive, attribution: this.#options.app }),
    };
  }

  get status() {
    return STATUS[this.#options.state];
  }

  get stale() {
    return false;
  }

  get error() {
    return this.#options.state === "error" ? new Error("Block query failed") : undefined;
  }

  get details() {
    return { source: "static" } as const;
  }

  reopen() {
    this.#final = false;
  }
}

export const provideStoryIntegrationHost = (options: StoryIntegrationHostOptions) => {
  const backend = new StoryBlockBackend({
    viewerValues: [],
    tallies: [],
    talliesLoading: false,
    dispatch: "notice",
    search: "results",
    fieldErrors: {},
  });
  const block = new StoryBlockQuery(options);

  setIsPhoneContext();
  provideContentHydration();
  provideContentMutations(() => !options.readOnly);
  setBlockUiAssetAdapter(STORY_ASSETS);
  setIntegrationAppAdapter({
    useApp: () => settledQuery(options.row.inactive === undefined ? options.app : undefined),
  });

  if (!options.adapters) return;

  setIntegrationBlockDataAdapter({ ...backend.data, useBlock: () => block });
  setIntegrationBlockActionsAdapter({
    ...backend.actions,
    ...(options.dispatchFailure === undefined
      ? {}
      : { dispatch: failedDispatch(options.dispatchFailure) }),
    reopen: (blockId) => {
      block.reopen();
      options.onReopen?.(blockId);
    },
    refresh: (blockId) => options.onRefresh?.(blockId),
  });
};
