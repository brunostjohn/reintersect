interface SearchProgressOptions {
  readonly current: { readonly filter: string; readonly query: string } | null | undefined;
  readonly enabled: boolean;
  readonly failed: boolean;
  readonly filter: string;
  readonly loading: boolean;
  readonly query: string;
}

export const searchIsPending = ({
  current,
  enabled,
  failed,
  filter,
  loading,
  query,
}: SearchProgressOptions) =>
  query.length > 0 &&
  enabled &&
  !failed &&
  (loading || current?.query !== query || current.filter !== filter);
