import type { FileUploadPartKind } from "@reintersect/database";
import type { AssetPartSummary } from "#ai/tools/assetParts";
import { Array, Either, Match, Option, pipe } from "effect";
import { assetPartKind, partNumber } from "#ai/tools/assetParts";

const LISTED_LABELS_MAX = 50;

export interface AssetRangeRequest {
  readonly page?: number | undefined;
  readonly pageEnd?: number | undefined;
  readonly sheet?: string | undefined;
  readonly rowStart?: number | undefined;
  readonly rowEnd?: number | undefined;
  readonly slide?: number | undefined;
  readonly section?: string | undefined;
}

export interface RangeSelection {
  readonly kind: ReturnType<typeof assetPartKind>;
  readonly from: number;
  readonly to: number;
  readonly parts: Array.NonEmptyReadonlyArray<AssetPartSummary>;
  readonly sliceRows: boolean;
}

export const hasRangeRequest = ({
  page,
  pageEnd,
  rowEnd,
  rowStart,
  section,
  sheet,
  slide,
}: AssetRangeRequest) =>
  Array.some(
    [page, pageEnd, sheet, rowStart, rowEnd, slide, section],
    (value) => value !== undefined,
  );

const listedLabels = (parts: ReadonlyArray<AssetPartSummary>) => {
  const labels = Array.map(Array.take(parts, LISTED_LABELS_MAX), ({ label }) => `"${label}"`);
  const more =
    parts.length > LISTED_LABELS_MAX ? `, and ${parts.length - LISTED_LABELS_MAX} more` : "";

  return `${labels.join(", ")}${more}`;
};

const selected = (
  parts: Array.NonEmptyReadonlyArray<AssetPartSummary>,
  sliceRows = false,
): RangeSelection => ({
  kind: assetPartKind(Array.headNonEmpty(parts).kind),
  from: partNumber(Array.headNonEmpty(parts)),
  to: partNumber(Array.lastNonEmpty(parts)),
  parts,
  sliceRows,
});

const normalizedLabel = (label: string) => label.trim().toLowerCase();

const byExactLabel = (parts: ReadonlyArray<AssetPartSummary>, wanted: string) => {
  const needle = normalizedLabel(wanted);

  return pipe(
    Array.findFirst(parts, ({ label }) => label === wanted),
    Option.orElse(() => Array.findFirst(parts, ({ label }) => normalizedLabel(label) === needle)),
  );
};

const byPartialLabel = (parts: ReadonlyArray<AssetPartSummary>, wanted: string) =>
  Array.findFirst(parts, ({ label }) => normalizedLabel(label).includes(normalizedLabel(wanted)));

const byLabel = (parts: ReadonlyArray<AssetPartSummary>, wanted: string) =>
  pipe(
    byExactLabel(parts, wanted),
    Option.orElse(() => byPartialLabel(parts, wanted)),
  );

const byPosition = (parts: ReadonlyArray<AssetPartSummary>, wanted: string) =>
  /^\d+$/u.test(wanted) ? Array.get(parts, Number(wanted) - 1) : Option.none();

const DIMENSIONS = {
  Page: { noun: "pages", hint: "pass page and pageEnd" },
  Slide: { noun: "slides", hint: "pass slide and pageEnd" },
  Sheet: {
    noun: "sheets",
    hint: "pass sheet, or page for its position, with rowStart and rowEnd for rows",
  },
  Section: { noun: "sections", hint: "pass section, or page for its position in the outline" },
  Segment: { noun: "transcript segments", hint: "pass page and pageEnd for their positions" },
} as const satisfies Record<FileUploadPartKind, { readonly noun: string; readonly hint: string }>;

const askedNoun = (request: AssetRangeRequest) =>
  pipe(
    Array.findFirst(
      [
        [[request.sheet, request.rowStart, request.rowEnd], "sheets"],
        [[request.section], "sections"],
        [[request.slide], "slides"],
        [[request.page, request.pageEnd], "pages"],
      ] as const,
      ([fields]) => Array.some(fields, (value) => value !== undefined),
    ),
    Option.match({ onNone: () => "that", onSome: ([, noun]) => noun }),
  );

const mismatch = (kind: FileUploadPartKind, request: AssetRangeRequest) =>
  Either.left(
    `This file has ${DIMENSIONS[kind].noun}, not ${askedNoun(request)}; ${DIMENSIONS[kind].hint}.`,
  );

interface NumberedSelectionOptions {
  readonly first: number | undefined;
  readonly kind: FileUploadPartKind;
  readonly parts: ReadonlyArray<AssetPartSummary>;
  readonly request: AssetRangeRequest;
}

const numberedSelection = ({ first, kind, parts, request }: NumberedSelectionOptions) => {
  if (first === undefined && request.pageEnd === undefined) return mismatch(kind, request);

  const from = first ?? 1;
  const to = Math.max(from, request.pageEnd ?? from);
  const inRange = Array.filter(parts, (part) => partNumber(part) >= from && partNumber(part) <= to);

  return Array.match(inRange, {
    onEmpty: () =>
      Either.left(`This file has ${parts.length} ${DIMENSIONS[kind].noun}; ask for one of those.`),
    onNonEmpty: (found) => Either.right(selected(found)),
  });
};

const sheetSelection = (sheets: ReadonlyArray<AssetPartSummary>, request: AssetRangeRequest) => {
  const sliceRows = request.rowStart !== undefined || request.rowEnd !== undefined;
  const wanted = request.sheet;
  if (wanted === undefined && !sliceRows) {
    return numberedSelection({ first: request.page, kind: "Sheet", parts: sheets, request });
  }

  const found =
    wanted === undefined
      ? Array.head(sheets)
      : pipe(
          byExactLabel(sheets, wanted),
          Option.orElse(() => byPosition(sheets, wanted)),
          Option.orElse(() => byPartialLabel(sheets, wanted)),
        );

  return Option.match(found, {
    onNone: () =>
      Either.left(`No sheet matches "${wanted}". The sheets are ${listedLabels(sheets)}.`),
    onSome: (sheet) => Either.right(selected([sheet], sliceRows)),
  });
};

const sectionSelection = (
  sections: ReadonlyArray<AssetPartSummary>,
  request: AssetRangeRequest,
) => {
  const wanted = request.section;
  if (wanted === undefined) {
    return numberedSelection({ first: request.page, kind: "Section", parts: sections, request });
  }

  return Option.match(byLabel(sections, wanted), {
    onNone: () =>
      Either.left(`No section matches "${wanted}". The sections are ${listedLabels(sections)}.`),
    onSome: (section) => Either.right(selected([section])),
  });
};

export const selectRange = (parts: ReadonlyArray<AssetPartSummary>, request: AssetRangeRequest) =>
  Option.match(Array.head(parts), {
    onNone: () => Either.left("This file has no readable parts."),
    onSome: ({ kind }) => {
      const same = Array.filter(parts, (part) => part.kind === kind);

      return Match.value(kind).pipe(
        Match.when("Page", () =>
          numberedSelection({ first: request.page ?? request.slide, kind, parts: same, request }),
        ),
        Match.when("Slide", () =>
          numberedSelection({ first: request.slide ?? request.page, kind, parts: same, request }),
        ),
        Match.when("Sheet", () => sheetSelection(same, request)),
        Match.when("Section", () => sectionSelection(same, request)),
        Match.when("Segment", () =>
          numberedSelection({ first: request.page, kind, parts: same, request }),
        ),
        Match.exhaustive,
      );
    },
  });
