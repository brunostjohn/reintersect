import { PrismaService } from "@reintersect/database";
import { CUSTOM_EMOJI_SHORTCODE_PATTERN } from "@reintersect/effect/schema";
import { isStandardEmojiShortcode } from "@reintersect/tiptap/isomorphic/emoji";
import { Array, Effect, HashMap, HashSet, Option, Order, pipe } from "effect";

export const CUSTOM_EMOJI_LEGEND_RENDER_LIMIT = 40;

export const SHORTCODE_PATTERN = new RegExp(CUSTOM_EMOJI_SHORTCODE_PATTERN.source, "gi");

export interface CustomEmojiLegendEntry {
  readonly name: string;
  readonly meaning: string | null;
  readonly removed: boolean;
  readonly aliasOf?: string;
}

export interface CustomEmojiRef {
  readonly id: string;
  readonly name: string;
}

export interface CustomEmojiLegendRow {
  readonly id: string;
  readonly name: string;
  readonly activeName: string | null;
  readonly meaning: string | null;
  readonly caption: string | null;
  readonly deletedAt: Date | null;
  readonly aliases: ReadonlyArray<{ readonly name: string }>;
}

export const CUSTOM_EMOJI_LEGEND_SELECT = {
  id: true,
  name: true,
  activeName: true,
  meaning: true,
  caption: true,
  deletedAt: true,
  aliases: { select: { name: true } },
} as const;

export const collectShortcodes = (texts: ReadonlyArray<string>): ReadonlyArray<string> =>
  pipe(
    texts,
    Array.flatMap((text) =>
      Array.filterMap(Array.fromIterable(text.matchAll(SHORTCODE_PATTERN)), (match) =>
        Option.fromNullable(match[1]),
      ),
    ),
    Array.map((name) => name.toLowerCase()),
    Array.dedupe,
    Array.filter((name) => !isStandardEmojiShortcode(name)),
  );

export const customEmojiModelMeaning = (row: Pick<CustomEmojiLegendRow, "meaning" | "caption">) =>
  row.meaning ?? row.caption ?? null;

const byNewestDeletion = Order.reverse(
  Order.mapInput(Order.Date, (removed: { readonly deletedAt: Date }) => removed.deletedAt),
);

export const newestRemovedNamed = <Row extends CustomEmojiLegendRow>(
  rows: ReadonlyArray<Row>,
  name: string,
) =>
  pipe(
    rows,
    Array.filterMap((row) =>
      Option.map(
        Option.filter(Option.fromNullable(row.deletedAt), () => row.name === name),
        (deletedAt) => ({ row, deletedAt }),
      ),
    ),
    Array.sort(byNewestDeletion),
    Array.head,
    Option.map(({ row }) => row),
  );

interface CustomEmojiLegendCoreOptions {
  readonly names: ReadonlyArray<string>;
  readonly refs: ReadonlyArray<CustomEmojiRef>;
  readonly rows: ReadonlyArray<CustomEmojiLegendRow>;
}

const legendEntry = (name: string, row: CustomEmojiLegendRow): CustomEmojiLegendEntry => ({
  name,
  meaning: customEmojiModelMeaning(row),
  removed: row.deletedAt !== null,
});

export const liveRowAliased = <Row extends CustomEmojiLegendRow>(
  rows: ReadonlyArray<Row>,
  name: string,
) =>
  Array.findFirst(
    rows,
    (row) => row.deletedAt === null && Array.some(row.aliases, (alias) => alias.name === name),
  );

export const customEmojiLegendCore = ({ names, refs, rows }: CustomEmojiLegendCoreOptions) => {
  const rowsById = HashMap.fromIterable(Array.map(rows, (row) => [row.id, row] as const));
  const refNames = HashSet.fromIterable(Array.map(refs, (ref) => ref.name));
  const refEntries = Array.filterMap(refs, (ref) =>
    Option.map(HashMap.get(rowsById, ref.id), (row) => legendEntry(ref.name, row)),
  );
  const nameEntries = pipe(
    names,
    Array.filter((name) => !HashSet.has(refNames, name)),
    Array.filterMap((name) =>
      pipe(
        Array.findFirst(rows, (row) => row.activeName === name),
        Option.map((row) => legendEntry(name, row)),
        Option.orElse(() =>
          Option.map(liveRowAliased(rows, name), (row) => ({
            ...legendEntry(name, row),
            aliasOf: row.name,
          })),
        ),
        Option.orElse(() =>
          Option.map(newestRemovedNamed(rows, name), (row) => legendEntry(name, row)),
        ),
      ),
    ),
  );

  return Array.dedupeWith(
    [...refEntries, ...nameEntries],
    (left, right) => left.name === right.name,
  );
};

interface ResolveCustomEmojiLegendOptions {
  readonly orgId: string;
  readonly names: ReadonlyArray<string>;
  readonly refs?: ReadonlyArray<CustomEmojiRef>;
  readonly circleIds?: ReadonlyArray<string>;
}

export const resolveCustomEmojiLegend = Effect.fn("customEmoji.resolveLegend")(function* ({
  orgId,
  names,
  refs = [],
  circleIds,
}: ResolveCustomEmojiLegendOptions) {
  const db = yield* PrismaService;

  if (Array.isEmptyReadonlyArray(names) && Array.isEmptyReadonlyArray(refs)) {
    return Array.empty<CustomEmojiLegendEntry>();
  }

  const rows = yield* db.customEmoji.findMany({
    where: {
      organizationId: orgId,
      OR: [
        { id: { in: Array.map(refs, (ref) => ref.id) } },
        { activeName: { in: [...names] } },
        { name: { in: [...names] } },
        { aliases: { some: { name: { in: [...names] } } } },
      ],
      ...(circleIds === undefined
        ? {}
        : { AND: [{ OR: [{ teamId: null }, { teamId: { in: [...circleIds] } }] }] }),
    },
    select: CUSTOM_EMOJI_LEGEND_SELECT,
    orderBy: { deletedAt: "desc" },
  });

  return customEmojiLegendCore({ names, refs, rows });
});

interface RenderCustomEmojiLegendOptions {
  readonly heading?: string;
}

const aliasNote = (aliasOf: string | undefined) =>
  Option.match(Option.fromNullable(aliasOf), {
    onNone: () => "",
    onSome: (canonical) => ` (alias of :${canonical}:)`,
  });

const legendLine = ({ name, meaning, removed, aliasOf }: CustomEmojiLegendEntry) =>
  `:${name}:${aliasNote(aliasOf)} - ${meaning ?? "meaning not described"} (${removed ? "removed custom emoji" : "custom emoji"})`;

export const renderCustomEmojiLegend = (
  entries: ReadonlyArray<CustomEmojiLegendEntry>,
  { heading }: RenderCustomEmojiLegendOptions = {},
) =>
  Array.match(entries, {
    onEmpty: () => "",
    onNonEmpty: (present) =>
      pipe(
        Array.map(present, legendLine),
        Array.prependAll(Option.toArray(Option.fromNullable(heading))),
        Array.join("\n"),
      ),
  });
