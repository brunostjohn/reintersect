import type { ProposalChannel } from "./types.ts";
import { Array, Option } from "effect";

export const FOLD_QUIET_DAYS = 7;

const DAY_MS = 86_400_000;

interface StillLiveOptions {
  readonly isArchived: boolean;
  readonly newestMessageAtMs: number | null;
  readonly exportNewestMs: number;
}

export const isChannelStillLive = ({
  isArchived,
  newestMessageAtMs,
  exportNewestMs,
}: StillLiveOptions) =>
  !isArchived &&
  newestMessageAtMs !== null &&
  exportNewestMs - newestMessageAtMs < FOLD_QUIET_DAYS * DAY_MS;

export const exportNewestMessageMs = (channels: ReadonlyArray<ProposalChannel>) =>
  Array.match(
    Array.filterMap(channels, (channel) => Option.fromNullable(channel.newestMessageAtMs)),
    {
      onEmpty: () => Option.none<number>(),
      onNonEmpty: (values) => Option.some(Math.max(...values)),
    },
  );
