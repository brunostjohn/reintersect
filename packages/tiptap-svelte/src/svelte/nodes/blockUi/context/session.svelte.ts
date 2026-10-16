import type { ContentMutations } from "#svelte/adapters/contentMutations.ts";
import type { ReactiveQuery } from "#svelte/adapters/reactiveQuery.ts";
import type { IntegrationBlockStore } from "./store.svelte";
import type {
  DispatchOutcome,
  IntegrationBlockActionsAdapter,
  IntegrationBlockInputValue,
  IntegrationBlockInputValues,
  IntegrationBlockMode,
  IntegrationBlockTally,
  IntegrationBlockView,
  IntegrationBlockViewerValue,
  IntegrationBlockVoter,
  SearchOutcome,
} from "./types";
import {
  requestedUrlOf,
  resolveInteraction,
  storedViewerValue,
} from "@reintersect/tiptap/isomorphic/blockUiView";
import { Array, Option, pipe } from "effect";
import { getContext, setContext } from "svelte";
import { useContentMutations } from "#svelte/adapters/contentMutations.ts";
import { hasQueryData, settledQuery } from "#svelte/adapters/reactiveQuery.ts";
import { useIntegrationBlockActionsAdapter, useIntegrationBlockDataAdapter } from "./adapters";

const SESSION_KEY: unique symbol = Symbol.for("@reintersect/tiptap/integration-block-session");

const FAILED: DispatchOutcome = { status: "failed", reason: "failed" };
const FORBIDDEN: DispatchOutcome = { status: "failed", reason: "forbidden" };
const SEARCH_FAILED: SearchOutcome = { status: "failed" };

const openRequestedUrl = (outcome: DispatchOutcome) => {
  const url = requestedUrlOf(outcome);

  if (url) window.open(url, "_blank", "noopener,noreferrer");

  return outcome;
};

export interface ProvideIntegrationBlockOptions {
  readonly blockId: () => string;
  readonly mode: () => IntegrationBlockMode;
  readonly block: () => IntegrationBlockView | undefined;
  readonly store: IntegrationBlockStore;
}

class IntegrationBlockSession {
  readonly #options: ProvideIntegrationBlockOptions;
  readonly #actions: IntegrationBlockActionsAdapter | undefined;
  readonly #mutations: ContentMutations;
  readonly #viewer: IntegrationBlockVoter | undefined;
  readonly #viewerValues: ReactiveQuery<ReadonlyArray<IntegrationBlockViewerValue>>;
  readonly #tallies: ReactiveQuery<ReadonlyArray<IntegrationBlockTally>>;
  readonly #mode: IntegrationBlockMode;

  constructor(options: ProvideIntegrationBlockOptions) {
    const data = useIntegrationBlockDataAdapter();
    const args = () => ({ blockId: options.blockId() });

    this.#options = options;
    this.#actions = useIntegrationBlockActionsAdapter();
    this.#mutations = useContentMutations();
    this.#viewer = data?.viewer;
    this.#viewerValues = data?.useViewerValues(args) ?? settledQuery();
    this.#tallies = data?.useTallies(args) ?? settledQuery();
    this.#mode = $derived(
      resolveInteraction({
        mode: this.#options.mode(),
        block: this.#options.block(),
        hasActions: this.#actions !== undefined,
        mutationsEnabled: this.#mutations.enabled,
      }),
    );
  }

  get mode() {
    return this.#mode;
  }

  get writable() {
    return this.#mode.kind === "interactive";
  }

  get block() {
    return this.#options.block();
  }

  get viewer() {
    return this.#viewer;
  }

  get store() {
    return this.#options.store;
  }

  viewerValue(input: string) {
    return pipe(
      this.#viewerValues.current ?? [],
      Array.findFirst((row) => row.input === input),
      Option.map((row) => row.value),
      Option.getOrUndefined,
    );
  }

  tallies(input: string) {
    if (!hasQueryData(this.#tallies)) return undefined;

    return Array.filter(this.#tallies.current ?? [], (row) => row.input === input);
  }

  setViewerValue(input: string, value: IntegrationBlockInputValue) {
    const { block, writable } = this;

    if (!(writable && block && this.#actions)) return;

    this.#actions.setViewerValue({ blockId: block.id, input, value: storedViewerValue(value) });
  }

  dispatch(ref: string, input?: IntegrationBlockInputValues) {
    const { block, writable } = this;

    if (!(writable && block && this.#actions)) return Promise.resolve(FORBIDDEN);

    return this.#actions
      .dispatch({ blockId: block.id, revision: block.revision, ref, input })
      .then(openRequestedUrl, () => FAILED);
  }

  search(ref: string, query: string) {
    const { block, mode } = this;

    if (!(block && this.#actions) || mode.kind === "static") return Promise.resolve(SEARCH_FAILED);

    return this.#actions
      .searchOptions({ blockId: block.id, revision: block.revision, ref, query })
      .catch(() => SEARCH_FAILED);
  }
}

export const provideIntegrationBlock = (options: ProvideIntegrationBlockOptions) =>
  setContext(SESSION_KEY, new IntegrationBlockSession(options));

export const useIntegrationBlock = () =>
  getContext<IntegrationBlockSession | undefined>(SESSION_KEY);
