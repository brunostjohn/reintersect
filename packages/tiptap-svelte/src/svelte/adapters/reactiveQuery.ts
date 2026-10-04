export type ReactiveQueryStatus = "loading" | "incomplete" | "complete" | "notFound" | "error";

export type ReactiveQueryDetails =
  | { readonly source: "zero"; readonly type: string }
  | {
      readonly source: "http";
      readonly status: "pending" | "error" | "success";
      readonly fetchStatus: "fetching" | "paused" | "idle";
    }
  | { readonly source: "static" };

export interface ReactiveQuery<T> {
  readonly current: T | undefined;
  readonly status: ReactiveQueryStatus;
  readonly stale: boolean;
  readonly error: unknown;
  readonly details: ReactiveQueryDetails;
}

export type FromAdapter<T, Args = never> = [Args] extends [never]
  ? () => ReactiveQuery<T>
  : (args: () => Args) => ReactiveQuery<T>;

export const settledQuery = <T = never>(value?: T): ReactiveQuery<T> => ({
  current: value,
  status: value === undefined ? "notFound" : "complete",
  stale: false,
  error: undefined,
  details: { source: "static" },
});

export const hasQueryData = ({ status }: ReactiveQuery<unknown>) =>
  status === "complete" || status === "incomplete";

export const isQuerySettled = ({ status }: ReactiveQuery<unknown>) =>
  status === "complete" || status === "notFound" || status === "error";

export const fallbackWhenNotFound = <T>(
  primary: ReactiveQuery<T>,
  fallback: ReactiveQuery<T>,
): ReactiveQuery<T> => {
  const active = () => (primary.status === "notFound" ? fallback : primary);

  return {
    get current() {
      return active().current;
    },
    get status() {
      return active().status;
    },
    get stale() {
      return active().stale;
    },
    get error() {
      return active().error;
    },
    get details() {
      return active().details;
    },
  };
};
