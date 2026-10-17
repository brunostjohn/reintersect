import { Duration, Equal, Predicate, Record, Utils } from "effect";

export const CONNECTOR_RESOURCE_RESTAMP_AFTER = Duration.seconds(30);

interface SyncStampHoldsOptions {
  readonly stored: unknown;
  readonly next: unknown;
  readonly now: Date;
}

const syncStampHolds = ({ stored, next, now }: SyncStampHoldsOptions) =>
  next === undefined ||
  (next === null && stored === null) ||
  (Predicate.isDate(next) &&
    Predicate.isDate(stored) &&
    now.getTime() - stored.getTime() < Duration.toMillis(CONNECTOR_RESOURCE_RESTAMP_AFTER));

export interface ConnectorResourceWriteUnchangedOptions {
  readonly stored: Record.ReadonlyRecord<string, unknown>;
  readonly write: Record.ReadonlyRecord<string, unknown>;
  readonly now: Date;
}

export const connectorResourceWriteUnchanged = ({
  stored,
  write,
  now,
}: ConnectorResourceWriteUnchangedOptions) => {
  const { syncedAt, ...fields } = write;

  return (
    syncStampHolds({ stored: stored.syncedAt, next: syncedAt, now }) &&
    Utils.structuralRegion(() =>
      Record.every(fields, (value, key) => Equal.equals(value, stored[key])),
    )
  );
};
