import { ULID_LENGTH, withUlidTimestamp } from "#ulid";

const EARLIEST_ULID = "0".repeat(ULID_LENGTH);

export interface InitialChatReadEntryIdOptions {
  readonly latestStreamEntryId: string | null;
  readonly at: number;
}

export const initialChatReadEntryId = ({
  latestStreamEntryId,
  at,
}: InitialChatReadEntryIdOptions) => latestStreamEntryId ?? withUlidTimestamp(EARLIEST_ULID, at);
