import type { FilesGroup, GroupStart } from "./filesGroups";
import type { FileItem, FilesType } from "./filesModel";
import type { LinkItem } from "./linksModel";
import { Array } from "effect";
import { groupStart } from "./filesGroups";

export const MEDIA_GAP_PX = 4;

export const SECTION_GAP_PX = 12;

const COMPACT_WIDTH = 640;

const TARGET_HEIGHT = 184;

const COMPACT_TARGET_HEIGHT = 120;

const STRIP_HEIGHT = 112;

const COMPACT_STRIP_HEIGHT = 88;

const HEADING_HEIGHT = 36;

const FILE_ROW_HEIGHT = 56;

const EXCERPT_ROW_HEIGHT = 94;

const LINK_ROW_HEIGHT = 36;

const LINK_LINE_HEIGHT = 18;

const LINK_SHARE_HEIGHT = 32;

const LINK_SHARES_INSET = 8;

const FILES_ITEM_SIZE = FILE_ROW_HEIGHT;

const GALLERY_ITEM_SIZE = 36;

export const LINKS_ITEM_SIZE = LINK_ROW_HEIGHT + LINK_LINE_HEIGHT;

interface MediaHeightOptions {
  readonly width: number;
  readonly strip: boolean;
}

interface FileEstimateOptions {
  readonly item: FileItem;
  readonly mediaHeight: number;
  readonly spaced: boolean;
  readonly slice: number | undefined;
}

interface LinkEstimateOptions {
  readonly item: LinkItem;
  readonly expanded: boolean;
}

export interface GroupedRow<Item> {
  readonly key: string;
  readonly item: Item;
  readonly group: FilesGroup;
}

interface RowEstimatesOptions<Item> {
  readonly rows: ReadonlyArray<GroupedRow<Item>>;
  readonly provenStart: boolean;
  readonly provenEnd: boolean;
  readonly sizeOf: (item: Item, spaced: boolean) => number;
}

export const mediaTargetHeight = ({ width, strip }: MediaHeightOptions) => {
  const narrow = width < COMPACT_WIDTH;

  if (strip) return narrow ? COMPACT_STRIP_HEIGHT : STRIP_HEIGHT;

  return narrow ? COMPACT_TARGET_HEIGHT : TARGET_HEIGHT;
};

export const continuesGroup = (group: FilesGroup, next: FilesGroup | null | undefined) =>
  next === null || (next !== undefined && next.key === group.key);

export const headingEstimate = ({ starts, first }: GroupStart) => {
  if (!starts) return 0;

  return first ? HEADING_HEIGHT : HEADING_HEIGHT + SECTION_GAP_PX;
};

export const filesItemSize = (type: FilesType) =>
  type === "media" ? GALLERY_ITEM_SIZE : FILES_ITEM_SIZE;

export const fileEstimate = ({ item, mediaHeight, spaced, slice }: FileEstimateOptions) => {
  if (item.type === "media") return slice ?? mediaHeight + (spaced ? MEDIA_GAP_PX : 0);

  return item.excerpt === null ? FILE_ROW_HEIGHT : EXCERPT_ROW_HEIGHT;
};

export const linkEstimate = ({ item, expanded }: LinkEstimateOptions) => {
  const lines = [item.why !== null, item.place?.kind === "conversation" || item.shares.length > 1];
  const shares = expanded ? LINK_SHARES_INSET + item.shares.length * LINK_SHARE_HEIGHT : 0;

  return LINK_ROW_HEIGHT + Array.filter(lines, Boolean).length * LINK_LINE_HEIGHT + shares;
};

export const rowEstimates = <Item>({
  rows,
  provenStart,
  provenEnd,
  sizeOf,
}: RowEstimatesOptions<Item>) => {
  const neighbour = (index: number, proven: boolean) =>
    rows[index]?.group ?? (proven ? undefined : null);

  return new Map(
    Array.map(rows, ({ key, item, group }, index): [string, number] => {
      const heading = headingEstimate(groupStart(group, neighbour(index - 1, provenStart)));
      const spaced = continuesGroup(group, neighbour(index + 1, provenEnd));

      return [key, heading + sizeOf(item, spaced)];
    }),
  );
};
