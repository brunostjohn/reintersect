export interface MockPageShape {
  dir: string;
  limit: number;
  start: unknown;
}

export interface MockQueryMarker extends MockPageShape {
  key: string;
}

export const pageKey = (kind: string, page: MockPageShape) =>
  JSON.stringify({ kind, dir: page.dir, limit: page.limit, start: page.start });

export const pageMarker = (kind: string, page: MockPageShape): MockQueryMarker => ({
  key: pageKey(kind, page),
  dir: page.dir,
  limit: page.limit,
  start: page.start,
});

let version = $state(0);

const completedByKey = new Map<string, unknown>();
const failedKeys = new Set<string>();
const getters: Array<() => MockQueryMarker | undefined> = [];
const prefetchGetters: Array<() => { queries?: MockQueryMarker }> = [];
const refetchedKeys: string[] = [];

type AutoServe = ((marker: MockQueryMarker) => unknown) | null;

const served = { autoServe: null as AutoServe };

const bump = () => {
  version += 1;
};

export const activeQueryKeys = () =>
  getters.flatMap((get) => {
    const marker = get();
    return marker === undefined ? [] : [marker.key];
  });

export const activePrefetchKeys = () =>
  prefetchGetters.flatMap((get) => {
    const { queries } = get();
    return queries === undefined ? [] : [queries.key];
  });

export const refetchedQueryKeys = () => [...refetchedKeys];

export const zeroQueryMock = {
  get autoServe() {
    return served.autoServe;
  },
  set autoServe(value: AutoServe) {
    served.autoServe = value;
    bump();
  },
  complete(key: string, rows: unknown) {
    completedByKey.set(key, rows);
    bump();
  },
  fail(key: string) {
    failedKeys.add(key);
    bump();
  },
  unfail(key: string) {
    failedKeys.delete(key);
    bump();
  },
  reset() {
    completedByKey.clear();
    failedKeys.clear();
    getters.length = 0;
    prefetchGetters.length = 0;
    refetchedKeys.length = 0;
    zeroQueryMock.autoServe = null;
    bump();
  },
};

const rowsFor = (marker: MockQueryMarker) =>
  completedByKey.has(marker.key)
    ? completedByKey.get(marker.key)
    : zeroQueryMock.autoServe?.(marker);

export const useZeroQuery = (getQuery: () => MockQueryMarker | undefined) => {
  getters.push(getQuery);
  return queryView(getQuery);
};

export const usePrefetch = (getOptions: () => { queries?: MockQueryMarker }) => {
  prefetchGetters.push(getOptions);
  return {
    get complete() {
      void version;
      return getOptions().queries !== undefined;
    },
    get fetching() {
      return false;
    },
  };
};

const queryView = (getQuery: () => MockQueryMarker | undefined) => ({
  refetch() {
    const marker = getQuery();
    if (marker === undefined) return;

    refetchedKeys.push(marker.key);
    bump();
  },
  get stale() {
    return false;
  },
  get current() {
    void version;
    const marker = getQuery();
    return marker === undefined ? undefined : rowsFor(marker);
  },
  get details() {
    void version;
    const marker = getQuery();
    if (marker === undefined) return undefined;
    if (failedKeys.has(marker.key)) {
      return { type: "error", error: { message: "mock query failure" } };
    }

    return rowsFor(marker) === undefined ? { type: "unknown" } : { type: "complete" };
  },
});
