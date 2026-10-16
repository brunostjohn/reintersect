import type { ReactiveQuery, ReactiveQueryStatus } from "@reintersect/tiptap-svelte";

interface ZeroResult<Raw> {
  readonly current: Raw | undefined;
  readonly details?: { readonly type: string; readonly error?: unknown } | undefined;
}

export interface PreferHostedOptions<Raw, T> {
  readonly live: ZeroResult<Raw>;
  readonly hosted: () => Raw | undefined;
  readonly same: (live: NonNullable<Raw>, hosted: NonNullable<Raw>) => boolean;
  readonly transform: (raw: Raw) => T;
}

const isEmpty = (raw: unknown) =>
  raw === undefined || raw === null || (Array.isArray(raw) && raw.length === 0);

const liveStatus = (type: string, raw: unknown): ReactiveQueryStatus => {
  if (type === "error") return "error";
  if (type === "complete") return raw === undefined || raw === null ? "notFound" : "complete";

  return isEmpty(raw) ? "loading" : "incomplete";
};

export const preferHosted = <Raw, T>({
  live,
  hosted,
  same,
  transform,
}: PreferHostedOptions<Raw, T>): ReactiveQuery<T> => {
  const type = $derived(live.details?.type ?? "unknown");
  const held = $derived(hosted());
  const raw = $derived.by(() => {
    const { current } = live;

    if (held === undefined || held === null) return current;
    if (current === undefined || current === null || isEmpty(current)) {
      return type === "complete" ? current : held;
    }

    return same(current, held) ? held : current;
  });
  const fromHeld = $derived(held !== undefined && raw === held);
  const current = $derived(raw === undefined ? undefined : transform(raw));
  const status = $derived<ReactiveQueryStatus>(fromHeld ? "complete" : liveStatus(type, raw));
  const error = $derived(type === "error" ? live.details?.error : undefined);

  return {
    get current() {
      return current;
    },
    get status() {
      return status;
    },
    stale: false,
    get error() {
      return error;
    },
    get details() {
      return { source: "zero" as const, type: fromHeld ? "complete" : type };
    },
  };
};

export const mapQuery = <A, B>(
  query: ReactiveQuery<A>,
  transform: (value: A) => B,
): ReactiveQuery<B> => {
  const current = $derived(query.current === undefined ? undefined : transform(query.current));

  return {
    get current() {
      return current;
    },
    get status() {
      return query.status;
    },
    get stale() {
      return query.stale;
    },
    get error() {
      return query.error;
    },
    get details() {
      return query.details;
    },
  };
};
