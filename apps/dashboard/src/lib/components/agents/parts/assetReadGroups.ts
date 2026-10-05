import type { ChainRow } from "./reasoningGroups";
import type { PartByType } from "./types";
import { m } from "@reintersect/copy/messages";
import { Array, Option } from "effect";
import { ongoingLabel, settledLabel } from "./sentence";

export type AssetReadPart = PartByType<"tool-ViewAsset"> | PartByType<"tool-RenderAssetPage">;

export interface GroupedAssetRead {
  part: AssetReadPart;
  partIndex: number;
}

export interface AssetReadGroupItem {
  kind: "assetReads";
  partIndex: number;
  parts: Array.NonEmptyReadonlyArray<GroupedAssetRead>;
}

export type AssetChainRow = ChainRow | AssetReadGroupItem;

export type AssetUnitKind = "page" | "slide" | "sheet" | "section" | "segment";

interface AssetUnit {
  kind: AssetUnitKind;
  number: number;
}

type AssetReadUnits = { type: "units"; units: ReadonlyArray<AssetUnit> } | { type: "whole" };

const asAssetRead = (row: ChainRow): GroupedAssetRead | undefined => {
  if (row.kind !== "part") return;

  const { part, partIndex } = row;

  if (part.type !== "tool-ViewAsset" && part.type !== "tool-RenderAssetPage") return;
  if (part.state === "output-error" || part.state === "output-denied") return;

  return { part, partIndex };
};

const assetIdOf = ({ part }: GroupedAssetRead) => part.input?.assetId;

const joinsRun = (run: ReadonlyArray<GroupedAssetRead>, read: GroupedAssetRead) => {
  const runAssetId = run.map(assetIdOf).find((known) => known !== undefined);
  const assetId = assetIdOf(read);

  return runAssetId === undefined || assetId === undefined || runAssetId === assetId;
};

export const groupAssetReads = (rows: ReadonlyArray<ChainRow>): AssetChainRow[] => {
  const grouped: AssetChainRow[] = [];
  const run: GroupedAssetRead[] = [];

  const flush = () => {
    if (Array.isNonEmptyArray(run)) {
      const [first] = run;

      grouped.push(
        run.length > 1
          ? { kind: "assetReads", partIndex: first.partIndex, parts: Array.copy(run) }
          : { kind: "part", part: first.part, partIndex: first.partIndex },
      );
    }

    run.length = 0;
  };

  for (const row of rows) {
    const read = asAssetRead(row);

    if (!read) {
      flush();
      grouped.push(row);
      continue;
    }

    if (!joinsRun(run, read)) flush();
    run.push(read);
  }

  flush();
  return grouped;
};

const unitRange = (kind: AssetUnitKind, from: number, to: number): AssetUnit[] =>
  Array.makeBy(Math.max(0, to - from + 1), (offset) => ({ kind, number: from + offset }));

const unitsOf = ({ part }: GroupedAssetRead): AssetReadUnits | undefined => {
  if (part.state !== "output-available") return;
  if (part.type === "tool-RenderAssetPage") {
    const page = part.output?.page;

    return page === undefined
      ? undefined
      : { type: "units", units: [{ kind: "page", number: page }] };
  }

  const { output } = part;
  const range = output?.range;

  if (output?.delivery === "outline") return { type: "units", units: [] };
  if (range?.kind !== undefined && range.from !== undefined && range.to !== undefined) {
    return { type: "units", units: unitRange(range.kind, range.from, range.to) };
  }
  if (output?.pageCount !== undefined && output.pageCount > 0) {
    return { type: "units", units: unitRange("page", 1, output.pageCount) };
  }

  return { type: "whole" };
};

const COUNTED_MESSAGES = {
  page: {
    settled: m.agents_activity_asset_group_viewed_pages,
    ongoing: m.agents_activity_asset_group_viewing_pages,
  },
  slide: {
    settled: m.agents_activity_asset_group_viewed_slides,
    ongoing: m.agents_activity_asset_group_viewing_slides,
  },
  sheet: {
    settled: m.agents_activity_asset_group_viewed_sheets,
    ongoing: m.agents_activity_asset_group_viewing_sheets,
  },
  section: {
    settled: m.agents_activity_asset_group_viewed_sections,
    ongoing: m.agents_activity_asset_group_viewing_sections,
  },
  segment: {
    settled: m.agents_activity_asset_group_viewed_moments,
    ongoing: m.agents_activity_asset_group_viewing_moments,
  },
} as const;

interface CountedLabelOptions {
  text: string;
  count: number;
}

const countedParts = ({ text, count }: CountedLabelOptions) => {
  const number = String(count);
  const index = text.indexOf(number);

  if (index === -1) return;

  return {
    before: text.slice(0, index).trimEnd(),
    count,
    after: text.slice(index + number.length).trimStart(),
  };
};

const fileNameOf = (parts: ReadonlyArray<GroupedAssetRead>) =>
  Option.getOrUndefined(
    Array.findLast(
      parts.flatMap(({ part }) =>
        part.state === "output-available" ? [part.output?.fileName?.trim() ?? ""] : [],
      ),
      (fileName) => fileName.length > 0,
    ),
  );

const tally = (parts: ReadonlyArray<GroupedAssetRead>) => {
  const reads = parts.flatMap((read) => {
    const units = unitsOf(read);

    return units === undefined ? [] : [units];
  });
  const units = reads.flatMap((read) => (read.type === "units" ? read.units : []));

  return {
    kinds: Array.dedupe(units.map(({ kind }) => kind)),
    wholeViews: reads.filter((read) => read.type === "whole").length,
    countOf: (kind: AssetUnitKind) =>
      Array.dedupe(units.filter((unit) => unit.kind === kind).map(({ number }) => number)).length,
  };
};

const plainLabel = (fileName: string | undefined, ongoing: boolean) => {
  if (ongoing) {
    return ongoingLabel(
      fileName
        ? m.agents_activity_asset_group_viewing_named({ fileName })
        : m.agents_activity_view_asset_viewing(),
    );
  }

  return settledLabel(
    fileName
      ? m.agents_activity_view_asset_viewed_named({ fileName })
      : m.agents_activity_view_asset_viewed(),
  );
};

export const isAssetReadGroupOngoing = (parts: ReadonlyArray<GroupedAssetRead>) =>
  parts.some(({ part }) => part.state !== "output-available");

export const assetReadGroupLabel = (parts: ReadonlyArray<GroupedAssetRead>) => {
  const ongoing = isAssetReadGroupOngoing(parts);
  const fileName = fileNameOf(parts);
  const { kinds, wholeViews, countOf } = tally(parts);
  const [kind] = kinds;

  if (fileName && kind !== undefined && kinds.length === 1 && wholeViews === 0) {
    const count = countOf(kind);
    const message = COUNTED_MESSAGES[kind][ongoing ? "ongoing" : "settled"]({ count, fileName });
    const text = ongoing ? ongoingLabel(message) : settledLabel(message);

    return { text, counted: countedParts({ text, count }), ongoing };
  }

  if (fileName && kinds.length === 0 && wholeViews > 1 && !ongoing) {
    const text = settledLabel(
      m.agents_activity_asset_group_viewed_times({ count: wholeViews, fileName }),
    );

    return { text, counted: undefined, ongoing };
  }

  return { text: plainLabel(fileName, ongoing), counted: undefined, ongoing };
};
