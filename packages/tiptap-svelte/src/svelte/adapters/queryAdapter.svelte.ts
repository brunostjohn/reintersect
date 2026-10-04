import type {
  ReactiveQuery,
  ReactiveQueryDetails,
  ReactiveQueryStatus,
} from "#svelte/adapters/reactiveQuery.ts";

export interface ZeroQueryLike<Raw> {
  readonly current: Raw | undefined;
  readonly details?: { readonly type: string; readonly error?: unknown } | undefined;
  readonly stale?: boolean;
}

export interface TanstackQueryLike<Raw> {
  readonly data: Raw | undefined;
  readonly status: "pending" | "error" | "success";
  readonly fetchStatus: "fetching" | "paused" | "idle";
  readonly error: unknown;
}

export interface TransformOptions<Raw, T> {
  readonly transformData: (raw: Raw) => T;
}

export interface TanstackAdapterOptions {
  readonly isNotFoundError?: (error: unknown) => boolean;
}

const isEmpty = (raw: unknown) =>
  raw === undefined || raw === null || (Array.isArray(raw) && raw.length === 0);

const zeroStatus = (type: string | undefined, raw: unknown): ReactiveQueryStatus => {
  if (type === "error") return "error";
  if (type === "complete") return isEmpty(raw) ? "notFound" : "complete";

  return isEmpty(raw) ? "loading" : "incomplete";
};

const tanstackStatus = (
  query: TanstackQueryLike<unknown>,
  isNotFoundError: ((error: unknown) => boolean) | undefined,
): ReactiveQueryStatus => {
  if (query.status === "pending") return "loading";
  if (query.status === "success") return isEmpty(query.data) ? "notFound" : "complete";

  return isNotFoundError?.(query.error) === true ? "notFound" : "error";
};

const identity = <T>(value: T) => value;

interface AdaptOptions<Raw, T> {
  readonly read: () => Raw | undefined;
  readonly readStatus: () => ReactiveQueryStatus;
  readonly readStale: () => boolean;
  readonly readError: () => unknown;
  readonly readDetails: () => ReactiveQueryDetails;
  readonly transformData: (raw: Raw) => T;
}

const adapt = <Raw, T>(options: AdaptOptions<Raw, T>): ReactiveQuery<T> => {
  const raw = $derived(options.read());
  const current = $derived(raw === undefined ? undefined : options.transformData(raw));
  const status = $derived(options.readStatus());
  const stale = $derived(options.readStale());
  const error = $derived(options.readError());
  const details = $derived(options.readDetails());

  return {
    get current() {
      return current;
    },
    get status() {
      return status;
    },
    get stale() {
      return stale;
    },
    get error() {
      return error;
    },
    get details() {
      return details;
    },
  };
};

export function fromZeroQuery<Raw>(query: ZeroQueryLike<Raw>): ReactiveQuery<Raw>;
export function fromZeroQuery<Raw, T>(
  query: ZeroQueryLike<Raw>,
  options: TransformOptions<Raw, T>,
): ReactiveQuery<T>;
export function fromZeroQuery<Raw, T>(
  query: ZeroQueryLike<Raw>,
  options?: TransformOptions<Raw, T>,
): ReactiveQuery<Raw | T> {
  return adapt<Raw, Raw | T>({
    read: () => query.current,
    readStatus: () => zeroStatus(query.details?.type, query.current),
    readStale: () => query.stale ?? false,
    readError: () => (query.details?.type === "error" ? query.details.error : undefined),
    readDetails: () => ({ source: "zero", type: query.details?.type ?? "unknown" }),
    transformData: options?.transformData ?? identity,
  });
}

export function fromTanstackQuery<Raw>(
  query: TanstackQueryLike<Raw>,
  options?: TanstackAdapterOptions,
): ReactiveQuery<Raw>;
export function fromTanstackQuery<Raw, T>(
  query: TanstackQueryLike<Raw>,
  options: TanstackAdapterOptions & TransformOptions<Raw, T>,
): ReactiveQuery<T>;
export function fromTanstackQuery<Raw, T>(
  query: TanstackQueryLike<Raw>,
  options?: TanstackAdapterOptions & Partial<TransformOptions<Raw, T>>,
): ReactiveQuery<Raw | T> {
  return adapt<Raw, Raw | T>({
    read: () => query.data,
    readStatus: () => tanstackStatus(query, options?.isNotFoundError),
    readStale: () => query.status === "success" && query.fetchStatus === "fetching",
    readError: () => query.error ?? undefined,
    readDetails: () => ({ source: "http", status: query.status, fetchStatus: query.fetchStatus }),
    transformData: options?.transformData ?? identity,
  });
}
