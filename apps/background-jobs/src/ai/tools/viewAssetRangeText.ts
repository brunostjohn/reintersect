import type { AssetPartSummary } from "#ai/tools/assetParts";
import type { AssetRangeRequest, RangeSelection } from "#ai/tools/viewAssetRange";
import { neutralizeSystemMetadataSentinel } from "@reintersect/effect/utils";
import { Array, HashMap, Match, Option, pipe, Schema } from "effect";
import { partNumber } from "#ai/tools/assetParts";
import { assetNote } from "#ai/tools/viewAssetText";
import { SheetPartMeta } from "#assets/partMeta";
import { TRUNCATION_MARKER, utf8ByteLength, utf8Prefix } from "#assets/textCap";

const RANGE_TEXT_MAX_BYTES = 40 * 1024;

const encoder = new TextEncoder();

const marker = (part: AssetPartSummary) =>
  Match.value(part.kind).pipe(
    Match.when("Page", () => `[page ${partNumber(part)}]`),
    Match.when("Slide", () => `[slide ${partNumber(part)}]`),
    Match.when("Sheet", () => `[sheet ${part.label}]`),
    Match.when("Section", () => `[section ${part.label}]`),
    Match.when("Segment", () => `[moment ${part.label}]`),
    Match.exhaustive,
  );

interface SheetRowsOptions {
  readonly codingEnabled: boolean;
  readonly part: AssetPartSummary;
  readonly request: AssetRangeRequest;
  readonly text: string;
}

const sheetRows = ({ codingEnabled, part, request, text }: SheetRowsOptions) => {
  const all = text.split("\n");
  const lines = Array.dropRight(all, all.at(-1) === TRUNCATION_MARKER ? 1 : 0);
  const stored = lines.length;
  const from = request.rowStart ?? 1;
  const to = Math.min(request.rowEnd ?? stored, stored);
  const body = from > to ? [] : lines.slice(from - 1, to);
  const rows = from > 1 ? [...Array.take(lines, 1), ...body] : body;
  const total = pipe(
    Schema.decodeUnknownOption(SheetPartMeta)(part.meta),
    Option.map((meta) => Math.max(meta.rows, stored)),
    Option.getOrElse(() => stored),
  );
  const pastStored = from > stored || (request.rowEnd ?? 0) > stored;
  const note = Match.value({ pastStored, truncated: total > stored }).pipe(
    Match.when({ pastStored: true, truncated: true }, () =>
      assetNote({
        codingEnabled,
        sandboxAction: "read the remaining rows in the sandbox",
        summary: `Only the first ${stored} of its ${total} rows are stored here.`,
      }),
    ),
    Match.when({ pastStored: true }, () => `The sheet ends at row ${stored}.`),
    Match.orElse(() => undefined),
  );

  return { text: rows.join("\n"), rows: { from, to: Math.max(from, to) }, note };
};

const capRangeText = (text: string) => {
  if (utf8ByteLength(text) <= RANGE_TEXT_MAX_BYTES) return { text, truncated: false };

  const head = utf8Prefix(encoder.encode(text), RANGE_TEXT_MAX_BYTES);
  const lineEnd = head.lastIndexOf("\n");

  return { text: lineEnd > 0 ? head.slice(0, lineEnd) : head, truncated: true };
};

export interface RangeTextViewOptions {
  readonly codingEnabled: boolean;
  readonly request: AssetRangeRequest;
  readonly selection: RangeSelection;
  readonly texts: HashMap.HashMap<number, string>;
}

export const rangeTextView = ({
  codingEnabled,
  request,
  selection,
  texts,
}: RangeTextViewOptions) => {
  const textOf = (part: AssetPartSummary) =>
    Option.getOrElse(HashMap.get(texts, part.index), () => "");
  const sheet = pipe(
    Array.head(selection.parts),
    Option.filter(() => selection.sliceRows),
    Option.map((part) => ({
      part,
      ...sheetRows({ codingEnabled, part, request, text: textOf(part) }),
    })),
  );
  const joined = Option.match(sheet, {
    onNone: () =>
      Array.map(selection.parts, (part) => `${marker(part)}\n${textOf(part)}`).join("\n\n"),
    onSome: ({ part, text }) => `${marker(part)}\n${text}`,
  });
  const named =
    selection.kind === "sheet" || selection.kind === "section" || selection.kind === "segment";
  const capped = capRangeText(neutralizeSystemMetadataSentinel(joined));
  const notes = Array.getSomes([
    Option.flatMapNullable(sheet, ({ note }) => note),
    capped.truncated
      ? Option.some("The text stops at 40 KB. Ask for a narrower range to read the rest.")
      : Option.none(),
  ]);

  return {
    delivery: "text" as const,
    text: capped.text,
    range: {
      kind: selection.kind,
      from: selection.from,
      to: selection.to,
      ...(named && { label: Array.headNonEmpty(selection.parts).label }),
      ...Option.match(sheet, { onNone: () => ({}), onSome: ({ rows }) => ({ rows }) }),
    },
    ...(notes.length > 0 && { note: notes.join(" ") }),
  };
};
