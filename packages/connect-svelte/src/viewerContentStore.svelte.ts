import type { TanstackQueryLike } from "@reintersect/tiptap-svelte/adapters";
import type {
  ViewerContentOptions,
  ViewerFetchStatus,
  ViewerQueryStatus,
  ViewerResourceSource,
  ViewResources,
} from "./types";
import {
  provideContentMutations,
  provideVideoPlayerRegistry,
  setRichContentInteractive,
} from "@reintersect/tiptap-svelte/adapters";
import { Array, Option, pipe, Record } from "effect";
import { getContext, setContext } from "svelte";
import { resolveNullableBackendUrl } from "./backendUrl";
import { provideConnectHydration } from "./connectHydration.svelte";
import { provideViewerData } from "./viewerDataAdapters";
import { provideViewerMedia } from "./viewerMediaAdapters";
import { viewerReferenceContexts } from "./viewerReferenceWhy";
import { mergeViewerResources } from "./viewerResources";

const VIEWER_CONTENT_KEY = Symbol("viewerContent");

const statusOf = (sources: ReadonlyArray<ViewerResourceSource>): ViewerQueryStatus => {
  const statuses = Array.map(sources, ({ status }) => status);

  if (Array.contains(statuses, "success")) return "success";
  if (statuses.length === 0 || Array.contains(statuses, "pending")) return "pending";

  return "error";
};

const fetchStatusOf = (sources: ReadonlyArray<ViewerResourceSource>): ViewerFetchStatus => {
  const statuses = Array.map(sources, ({ fetchStatus }) => fetchStatus);

  if (Array.contains(statuses, "fetching")) return "fetching";

  return Array.contains(statuses, "paused") ? "paused" : "idle";
};

const errorOf = (sources: ReadonlyArray<ViewerResourceSource>) =>
  pipe(
    Array.findFirst(sources, ({ status }) => status === "error"),
    Option.map(({ error }) => error),
    Option.getOrUndefined,
  );

export class ViewerContentStore {
  readonly #options: ViewerContentOptions;
  #resources: ViewResources;
  #referenceContexts: ReturnType<typeof viewerReferenceContexts>;
  #status: ViewerQueryStatus;
  #fetchStatus: ViewerFetchStatus;
  #error: unknown;

  constructor(options: ViewerContentOptions) {
    this.#options = options;
    this.#resources = $derived(
      mergeViewerResources(Array.flatMap(options.sources(), ({ pages }) => pages)),
    );
    this.#referenceContexts = $derived(viewerReferenceContexts(this.#resources));
    this.#status = $derived(statusOf(options.sources()));
    this.#fetchStatus = $derived(fetchStatusOf(options.sources()));
    this.#error = $derived(errorOf(options.sources()));
  }

  get resources() {
    return this.#resources;
  }

  get referenceContexts() {
    return this.#referenceContexts;
  }

  get backendUrl() {
    return this.#options.backendUrl();
  }

  resolveUrl(url: string | null) {
    return resolveNullableBackendUrl(this.backendUrl, url);
  }

  get circle() {
    return this.#options.circle();
  }

  get homeHref() {
    return this.#options.homeHref();
  }

  navigate(path: string) {
    return this.#options.navigate(path);
  }

  reportError(error: unknown) {
    this.#options.onError?.(error);
  }

  lookup<T>(read: (resources: ViewResources) => T | undefined): TanstackQueryLike<T> {
    const resources = () => this.#resources;
    const status = () => this.#status;
    const fetchStatus = () => this.#fetchStatus;
    const error = () => this.#error;

    return {
      get data() {
        return read(resources());
      },
      get status() {
        return status();
      },
      get fetchStatus() {
        return fetchStatus();
      },
      get error() {
        return error();
      },
    };
  }

  refreshVideo(fileUploadId: string) {
    const owner = Array.findFirst(this.#options.sources(), ({ pages }) =>
      Array.some(pages, ({ videos }) => Record.has(videos, fileUploadId)),
    );

    if (Option.isSome(owner)) owner.value.refetch();
  }
}

export const provideViewerContent = (options: ViewerContentOptions) => {
  const store = new ViewerContentStore(options);

  setContext(VIEWER_CONTENT_KEY, store);
  provideConnectHydration();
  provideContentMutations(() => false);
  setRichContentInteractive(() => true);
  provideVideoPlayerRegistry();
  provideViewerMedia(store);
  provideViewerData(store);
};

export const useViewerContent = () =>
  getContext<ViewerContentStore | undefined>(VIEWER_CONTENT_KEY);

interface ResourceQuery<TData> {
  readonly data: TData | undefined;
  readonly status: ViewerQueryStatus;
  readonly fetchStatus: ViewerFetchStatus;
  readonly error: unknown;
  readonly refetch: () => Promise<unknown>;
}

export const queryResources = <TData>(
  query: ResourceQuery<TData>,
  pagesOf: (data: TData) => ReadonlyArray<ViewResources>,
): ViewerResourceSource => ({
  get pages() {
    return query.data === undefined ? [] : pagesOf(query.data);
  },
  get status() {
    return query.status;
  },
  get fetchStatus() {
    return query.fetchStatus;
  },
  get error() {
    return query.error;
  },
  refetch: () => void query.refetch(),
});
