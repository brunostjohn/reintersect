import type { ReactiveQuery } from "#svelte/adapters/reactiveQuery.ts";
import type {
  DispatchOutcome,
  IntegrationBlockActionsAdapter,
  IntegrationBlockDataAdapter,
  IntegrationBlockInputValue,
  IntegrationBlockSearchOption,
  IntegrationBlockTally,
  IntegrationBlockViewerValue,
  IntegrationBlockVoter,
  SearchOutcome,
} from "#svelte/nodes/blockUi/context/index.ts";
import { selectionOf } from "@reintersect/tiptap/isomorphic/blockUiView";
import { Array, pipe, String } from "effect";

export type StoryDispatch =
  | "completed"
  | "notice"
  | "fieldErrors"
  | "failed"
  | "unavailable"
  | "stale";

export type StorySearch = "results" | "empty" | "failed";

export interface StoryBackendOptions {
  readonly viewerValues: ReadonlyArray<IntegrationBlockViewerValue>;
  readonly tallies: ReadonlyArray<IntegrationBlockTally>;
  readonly talliesLoading: boolean;
  readonly dispatch: StoryDispatch;
  readonly search: StorySearch;
  readonly fieldErrors: { readonly [input: string]: string };
}

export const STORY_VIEWER: IntegrationBlockVoter = {
  memberId: "viewer",
  name: "Bruno St John",
  imageUrl: undefined,
};

export const STORY_SEARCH_OPTIONS: ReadonlyArray<IntegrationBlockSearchOption> = [
  { value: "web", label: "web", description: "Next.js storefront" },
  { value: "api", label: "api", description: "Public REST and GraphQL API" },
  { value: "worker", label: "worker", description: "Background jobs" },
  { value: "webhooks", label: "webhooks", description: "Inbound webhook router" },
  { value: "web-admin", label: "web-admin", description: "Internal admin console" },
];

const DISPATCH_DELAY_MS = 700;
const SEARCH_DELAY_MS = 400;
const TALLY_DELAY_MS = 500;

const wait = (ms: number) => new Promise<void>((resolve) => setTimeout(resolve, ms));

const query = <T>(read: () => T, loading: () => boolean): ReactiveQuery<T> => ({
  get current() {
    return loading() ? undefined : read();
  },
  get status() {
    return loading() ? "loading" : "complete";
  },
  stale: false,
  error: undefined,
  details: { source: "static" },
});

const retally = (
  rows: ReadonlyArray<IntegrationBlockTally>,
  input: string,
  value: IntegrationBlockInputValue,
) => {
  const chosen = selectionOf(value);
  const withoutViewer = Array.map(rows, (row) =>
    row.input === input && Array.some(row.voters, (voter) => voter.memberId === "viewer")
      ? {
          ...row,
          count: row.count - 1,
          voters: Array.filter(row.voters, (voter) => voter.memberId !== "viewer"),
        }
      : row,
  );
  const missing = Array.filter(
    chosen,
    (entry) => !Array.some(withoutViewer, (row) => row.input === input && row.value === entry),
  );
  const seeded = [
    ...withoutViewer,
    ...Array.map(missing, (entry) => ({ input, value: entry, count: 0, voters: [] })),
  ];

  return Array.map(seeded, (row) =>
    row.input === input && Array.contains(chosen, row.value)
      ? { ...row, count: row.count + 1, voters: [STORY_VIEWER, ...row.voters] }
      : row,
  );
};

const OUTCOMES: {
  readonly [Scenario in StoryDispatch]: (options: StoryBackendOptions) => DispatchOutcome;
} = {
  completed: () => ({ status: "completed" }),
  notice: () => ({
    status: "completed",
    notice: { tone: "success", text: "Promoted web v2.4.0 to production." },
  }),
  fieldErrors: (options) => ({ status: "completed", fieldErrors: options.fieldErrors }),
  failed: () => ({ status: "failed", reason: "failed" }),
  unavailable: () => ({ status: "failed", reason: "unavailable" }),
  stale: () => ({ status: "failed", reason: "stale" }),
};

const searchFor = (scenario: StorySearch, text: string): SearchOutcome => {
  if (scenario === "failed") return { status: "failed" };
  if (scenario === "empty") return { status: "completed", options: [] };

  return {
    status: "completed",
    options: Array.filter(STORY_SEARCH_OPTIONS, (option) =>
      pipe(option.label, String.toLowerCase, String.includes(String.toLowerCase(text))),
    ),
  };
};

export class StoryBlockBackend {
  readonly #options: StoryBackendOptions;
  #viewerValues = $state<ReadonlyArray<IntegrationBlockViewerValue>>([]);
  #tallies = $state<ReadonlyArray<IntegrationBlockTally>>([]);

  constructor(options: StoryBackendOptions) {
    this.#options = options;
    this.#viewerValues = options.viewerValues;
    this.#tallies = options.tallies;
  }

  get data(): IntegrationBlockDataAdapter {
    return {
      viewer: STORY_VIEWER,
      useBlock: () =>
        query(
          () => null,
          () => false,
        ),
      useViewerValues: () =>
        query(
          () => this.#viewerValues,
          () => false,
        ),
      useTallies: () =>
        query(
          () => this.#tallies,
          () => this.#options.talliesLoading,
        ),
    };
  }

  get actions(): IntegrationBlockActionsAdapter {
    return {
      dispatch: async () => {
        await wait(DISPATCH_DELAY_MS);
        return OUTCOMES[this.#options.dispatch](this.#options);
      },
      setViewerValue: ({ input, value }) => {
        this.#viewerValues = [
          ...Array.filter(this.#viewerValues, (row) => row.input !== input),
          { input, value },
        ];
        void wait(TALLY_DELAY_MS).then(() => {
          this.#tallies = retally(this.#tallies, input, value);
        });
      },
      reopen: () => undefined,
      searchOptions: async ({ query: text }) => {
        await wait(SEARCH_DELAY_MS);
        return searchFor(this.#options.search, text);
      },
    };
  }
}
