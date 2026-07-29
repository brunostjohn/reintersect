interface SearchProgressOptions {
  readonly accessScope: string | undefined;
  readonly current:
    | {
        readonly accessScope: string;
        readonly filter: string;
        readonly orgId: string;
        readonly query: string;
      }
    | null
    | undefined;
  readonly enabled: boolean;
  readonly failed: boolean;
  readonly filter: string;
  readonly loading: boolean;
  readonly orgId: string;
  readonly query: string;
}

export const searchIsPending = ({
  accessScope,
  current,
  enabled,
  failed,
  filter,
  loading,
  orgId,
  query,
}: SearchProgressOptions) =>
  query.length > 0 &&
  enabled &&
  !failed &&
  (loading ||
    current === null ||
    current === undefined ||
    current.accessScope !== accessScope ||
    current.query !== query ||
    current.filter !== filter ||
    current.orgId !== orgId);
