import type { StagedUploads } from "@reintersect/database/browser";
import type { QueryResultType } from "@reintersect/database/zero";
import type { queries } from "@reintersect/zero";
import type { RowContext } from "$lib/components/circleChat/rowSources";
import type { ChatMessageRow } from "$lib/components/circleChat/types";
import type { ChatNeighbour } from "./chatGrouping";
import { StagedUploadsSchema } from "@reintersect/database/browser";
import { Array, Option, Schema } from "effect";
import { messageRow } from "$lib/components/circleChat/rows";
import { dmMessageRow } from "$lib/components/dms/chatRows";
import { continuesChatGroup, startsChatDay } from "./chatGrouping";

export interface StagedChatRow {
  readonly row: ChatMessageRow;
  readonly uploads: StagedUploads;
}

export interface PlacedStagedRow extends StagedChatRow {
  readonly grouped: boolean;
  readonly day: boolean;
}

type CircleStagedMessageRow = QueryResultType<typeof queries.circleChat.stagedMessages>[number];

type DirectStagedMessageRow = QueryResultType<typeof queries.people.stagedMessages>[number];

const decodeStagedUploads = Schema.decodeUnknownOption(StagedUploadsSchema);

const stagedUploadsOf = (stagedUploads: unknown) =>
  Option.getOrElse(decodeStagedUploads(stagedUploads), (): StagedUploads => []);

export const circleStagedRow = (
  message: CircleStagedMessageRow,
  context: RowContext,
): StagedChatRow => ({
  row: messageRow(
    { ...message, reactions: [], attachments: [] },
    { ...context, entryId: message.id },
  ),
  uploads: stagedUploadsOf(message.stagedUploads),
});

export const directStagedRow = (
  message: DirectStagedMessageRow,
  viewerId: string,
): StagedChatRow => ({
  row: dmMessageRow({ ...message, reactions: [], attachments: [] }, { viewerId }),
  uploads: stagedUploadsOf(message.stagedUploads),
});

export const placeStagedRows = (
  rows: ReadonlyArray<StagedChatRow>,
  latest: ChatNeighbour,
): ReadonlyArray<PlacedStagedRow> =>
  Array.map(rows, (staged, index) => {
    const previous = index === 0 ? latest : rows[index - 1]?.row;

    if (previous === null) return { ...staged, grouped: false, day: false };

    return {
      ...staged,
      grouped: continuesChatGroup({ row: staged.row, previous, mark: "none", firstUnread: false }),
      day: startsChatDay({ row: staged.row, previous }),
    };
  });
