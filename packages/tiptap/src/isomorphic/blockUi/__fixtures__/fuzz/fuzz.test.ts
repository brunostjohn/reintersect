import type { BlockUiDocument, BlockUiNode } from "#isomorphic/blockUi/types.ts";
import type { FuzzedBlock, FuzzMode } from "./types.ts";
import { describe, expect, it } from "@effect/vitest";
import {
  Array,
  Effect,
  HashSet,
  Match,
  Number,
  Option,
  Predicate,
  Record,
  type SchemaAST,
} from "effect";
import {
  AVATAR_STACK_MAX_PEOPLE,
  BLOCK_UI_STORED_ATTRS_SCHEMAS,
  CHART_MAX_POINTS,
  CHART_MAX_SERIES,
  graphemeLength,
  SELECT_MAX_OPTIONS,
  TABLE_UI_MAX_COLUMNS,
} from "#isomorphic/blockUi/attrs/index.ts";
import { APP_ICON, LUCIDE_ICON_NAMES } from "#isomorphic/blockUi/icons/index.ts";
import { BLOCK_UI_LIMITS } from "#isomorphic/blockUi/limits.ts";
import {
  BLOCK_UI_AUDIENCE_SLOT,
  BLOCK_UI_ROOT,
  BLOCK_UI_UNSUPPORTED,
  BLOCK_UI_UNSUPPORTED_INLINE,
} from "#isomorphic/blockUi/names.ts";
import { blockUiSchema } from "#isomorphic/blockUi/schema.ts";
import { validateBlockUiDocument } from "#isomorphic/blockUi/validate.ts";
import { ACTION, CHIP, DESCRIPTION, FILE, PERSON, SHORT, TITLE } from "./attrsShared.ts";
import { fuzzBlock, fuzzBlockSource, fuzzImageUrl } from "./index.ts";

const SEEDS = 1000;
const TIMEOUT = 300_000;
const NEVER_GENERATED = [BLOCK_UI_ROOT, BLOCK_UI_UNSUPPORTED, BLOCK_UI_UNSUPPORTED_INLINE, "text"];
const ZONE_CHILDREN = ["uiButton", "uiMenu"];

interface Visited {
  readonly node: BlockUiNode;
  readonly depth: number;
}

const visit = (node: BlockUiNode, depth: number): ReadonlyArray<Visited> =>
  node.type === "text"
    ? []
    : [{ node, depth }, ...Array.flatMap(node.content ?? [], (child) => visit(child, depth + 1))];

const visitTree = (document: BlockUiDocument) =>
  Array.flatMap(document.content, (child) => visit(child, 0));

const visitBlock = (block: FuzzedBlock) => [
  ...visitTree(block.document),
  ...Array.flatMap(block.slots, ({ tree }) => visitTree(tree)),
];

const textLength = (node: BlockUiNode): number =>
  node.type === "text"
    ? (node.text?.length ?? 0)
    : Number.sumAll(Array.map(node.content ?? [], textLength));

const inContext = (tree: BlockUiDocument): BlockUiDocument =>
  Array.some(tree.content, ({ type }) => ZONE_CHILDREN.includes(type))
    ? { ...tree, content: [{ type: "uiActions", content: tree.content }] }
    : tree;

const trees = (block: FuzzedBlock) => [
  block.document,
  ...Array.map(block.slots, ({ tree }) => inContext(tree)),
];

const issuesOf = (document: BlockUiDocument) =>
  Effect.runSync(
    validateBlockUiDocument(document, { stored: true }).pipe(
      Effect.match({
        onFailure: (error) =>
          Array.map(error.issues, ({ path, message }) => `${path.join(".")}: ${message}`),
        onSuccess: () => [],
      }),
    ),
  );

const blocksOf = (mode: FuzzMode) => Array.makeBy(SEEDS, (seed) => fuzzBlock({ seed, mode }));

const cache = new Map<FuzzMode, ReadonlyArray<FuzzedBlock>>();

const generated = (mode: FuzzMode) =>
  Option.getOrElse(Option.fromNullable(cache.get(mode)), () => {
    const blocks = blocksOf(mode);

    cache.set(mode, blocks);

    return blocks;
  });

const countChildren = (visited: ReadonlyArray<Visited>, parent: string, child: string) =>
  Math.max(
    0,
    ...Array.map(
      Array.filter(visited, ({ node }) => node.type === parent),
      ({ node }) => Array.length(Array.filter(node.content ?? [], ({ type }) => type === child)),
    ),
  );

const attrMax = (
  visited: ReadonlyArray<Visited>,
  type: string,
  measure: (attrs: { readonly [key: string]: unknown }) => number,
) =>
  Math.max(
    0,
    ...Array.map(
      Array.filter(visited, ({ node }) => node.type === type),
      ({ node }) => measure(node.attrs ?? {}),
    ),
  );

const lengthOf = (value: unknown) => (Array.isArray(value) ? value.length : 0);

const longestSeries = (attrs: { readonly [key: string]: unknown }) =>
  Math.max(
    0,
    ...Array.map(Array.filter(Array.ensure(attrs.series ?? []), Predicate.isRecord), (series) =>
      lengthOf(series.points),
    ),
  );

const propertyNames = (ast: SchemaAST.AST): ReadonlyArray<string> =>
  Match.value(ast).pipe(
    Match.tag("TypeLiteral", ({ propertySignatures }) =>
      Array.map(propertySignatures, ({ name }) => String(name)),
    ),
    Match.tag("Union", ({ types }) => Array.dedupe(Array.flatMap(types, propertyNames))),
    Match.tag("Refinement", ({ from }) => propertyNames(from)),
    Match.tag("Transformation", ({ to }) => propertyNames(to)),
    Match.orElse(() => []),
  );

const CAPPED_LABELS = [
  ["uiButton", "label", ACTION],
  ["uiMenu", "label", ACTION],
  ["uiMenuItem", "label", ACTION],
  ["uiTab", "label", ACTION],
  ["uiBadge", "label", CHIP],
  ["uiFact", "label", CHIP],
  ["uiMetric", "label", CHIP],
  ["uiSection", "title", SHORT],
  ["uiCallout", "title", TITLE],
  ["uiStep", "label", TITLE],
  ["uiStep", "description", DESCRIPTION],
  ["uiFile", "name", FILE],
  ["uiPerson", "name", PERSON],
] as const;

const graphemesAt = (key: string) => (attrs: { readonly [name: string]: unknown }) => {
  const value = attrs[key];

  return Predicate.isString(value) ? graphemeLength(value) : 0;
};

const heldTypes = (block: FuzzedBlock) =>
  Array.filterMap(block.slots, ({ tree }) =>
    Option.map(Array.head(tree.content), ({ type }) => type),
  );

const hasRootZone = (block: FuzzedBlock) =>
  Array.some(block.document.content, ({ type }) => type === "uiActions") ||
  Array.contains(heldTypes(block), "uiActions");

describe.each(["realistic", "chaos"] as const)("fuzzBlock %s", (mode) => {
  it(
    `produces ${SEEDS} documents and slot trees the stored validator accepts`,
    () => {
      const failures = Array.filterMap(generated(mode), (block) => {
        const issues = Array.flatMap(trees(block), issuesOf);

        return Array.isEmptyReadonlyArray(issues)
          ? Option.none()
          : Option.some({ seed: block.seed, issues, source: fuzzBlockSource(block) });
      });

      expect(failures.slice(0, 3)).toEqual([]);
    },
    TIMEOUT,
  );

  it("reproduces a seed exactly", () => {
    expect(fuzzBlock({ seed: 4242, mode })).toEqual(fuzzBlock({ seed: 4242, mode }));
  });

  it("prints a seed as JSX-ish source", () => {
    const source = fuzzBlockSource(fuzzBlock({ seed: 7, mode }));

    expect(source).toContain(`fuzzBlock({ seed: 7, mode: "${mode}" })`);
    expect(source).toContain("<Block");
    expect(source).toContain("</Block>");
  });
});

describe("fuzzBlock chaos coverage", () => {
  const visited = () => Array.flatMap(generated("chaos"), visitBlock);

  it(
    "generates every catalog node the schema allows",
    () => {
      const seen = HashSet.fromIterable(Array.map(visited(), ({ node }) => node.type));
      const missing = Array.filter(
        Object.keys(blockUiSchema().nodes),
        (name) => !(NEVER_GENERATED.includes(name) || HashSet.has(seen, name)),
      );

      expect(missing).toEqual([]);
    },
    TIMEOUT,
  );

  it(
    "uses every icon in the catalog",
    () => {
      const json = JSON.stringify(Array.map(generated("chaos"), ({ document }) => document));
      const unused = Array.filter(
        [...LUCIDE_ICON_NAMES, APP_ICON],
        (name) => !json.includes(`"${name}"`),
      );

      expect(unused).toEqual([]);
    },
    TIMEOUT,
  );

  it(
    "pushes structures to their limits",
    () => {
      const all = visited();
      const tables = (measure: (attrs: { readonly [key: string]: unknown }) => number) =>
        attrMax(all, "uiTable", measure);

      expect({
        depth: Math.max(...Array.map(all, ({ depth }) => depth)),
        text: Math.max(
          ...Array.map(
            Array.filter(all, ({ node }) => node.type === "uiText"),
            ({ node }) => textLength(node),
          ),
        ),
        buttons: countChildren(all, "uiActions", "uiButton"),
        menuItems: countChildren(all, "uiMenu", "uiMenuItem"),
        choices: countChildren(all, "uiChoiceGroup", "uiChoice"),
        columns: countChildren(all, "uiColumns", "uiColumn"),
        tableColumns: tables((attrs) => lengthOf(attrs.columns)),
        tableRows: tables((attrs) => lengthOf(attrs.rows)),
        rowButtons: countChildren(all, "uiRow", "uiButton"),
        tabs: countChildren(all, "uiTabs", "uiTab"),
        metrics: countChildren(all, "uiMetrics", "uiMetric"),
        metaItems: countChildren(all, "uiMetaList", "uiMetaItem"),
        series: attrMax(all, "uiChart", (attrs) => lengthOf(attrs.series)),
        points: attrMax(all, "uiChart", longestSeries),
        options: attrMax(all, "uiSelect", (attrs) => lengthOf(attrs.options)),
        people: attrMax(all, "uiAvatarStack", (attrs) => lengthOf(attrs.people)),
      }).toEqual({
        depth: BLOCK_UI_LIMITS.depth - 1,
        text: BLOCK_UI_LIMITS.textPerNode,
        buttons: BLOCK_UI_LIMITS.buttonsPerActions,
        menuItems: BLOCK_UI_LIMITS.menuItems,
        choices: BLOCK_UI_LIMITS.choices,
        columns: BLOCK_UI_LIMITS.columnsMax,
        rowButtons: BLOCK_UI_LIMITS.buttonsPerRow,
        tabs: BLOCK_UI_LIMITS.tabsMax,
        metrics: BLOCK_UI_LIMITS.metricsPerGroup,
        metaItems: BLOCK_UI_LIMITS.metaItems,
        tableColumns: TABLE_UI_MAX_COLUMNS,
        tableRows: 200,
        series: CHART_MAX_SERIES,
        points: CHART_MAX_POINTS,
        options: SELECT_MAX_OPTIONS,
        people: AVATAR_STACK_MAX_PEOPLE,
      });
    },
    TIMEOUT,
  );

  it(
    "sets every attribute the stored schemas allow",
    () => {
      const seen = HashSet.fromIterable(
        Array.flatMap(visited(), ({ node }) =>
          Array.map(Record.keys(node.attrs ?? {}), (key) => `${node.type}.${key}`),
        ),
      );
      const missing = Array.flatMap(
        Record.toEntries(BLOCK_UI_STORED_ATTRS_SCHEMAS),
        ([type, schema]) =>
          NEVER_GENERATED.includes(type)
            ? []
            : Array.filterMap(propertyNames(schema.ast), (key) =>
                key === "audience" || HashSet.has(seen, `${type}.${key}`)
                  ? Option.none()
                  : Option.some(`${type}.${key}`),
              ),
      );

      expect(missing).toEqual([]);
    },
    TIMEOUT,
  );

  it(
    "fills labels to their grapheme caps",
    () => {
      const all = visited();

      expect(
        Array.map(CAPPED_LABELS, ([type, key]) => attrMax(all, type, graphemesAt(key))),
      ).toEqual(Array.map(CAPPED_LABELS, ([, , cap]) => cap));
    },
    TIMEOUT,
  );

  it(
    "holds zones, single buttons, menus and sections in audience slots",
    () => {
      const held = HashSet.fromIterable(Array.flatMap(generated("chaos"), heldTypes));

      expect(
        Array.filter(
          ["uiActions", "uiButton", "uiMenu", "uiSection"],
          (type) => !HashSet.has(held, type),
        ),
      ).toEqual([]);
    },
    TIMEOUT,
  );

  it(
    "fills blocks up to the node and image limits",
    () => {
      const counts = Array.map(generated("chaos"), (block) => visitTree(block.document));

      expect(Math.max(...Array.map(counts, Array.length))).toBeGreaterThanOrEqual(200);
      expect(
        Math.max(
          ...Array.map(
            generated("chaos"),
            (block) =>
              Array.filter(visitBlock(block), ({ node }) => node.type === "uiImage").length,
          ),
        ),
      ).toBe(BLOCK_UI_LIMITS.images);
    },
    TIMEOUT,
  );
});

describe("fuzzBlock realistic shape", () => {
  it(
    "ends most blocks with a root action zone",
    () => {
      const blocks = generated("realistic");

      expect(Array.filter(blocks, hasRootZone).length / blocks.length).toBeGreaterThan(0.4);
    },
    TIMEOUT,
  );

  it(
    "never slots a button outside the root zone",
    () => {
      const zoneSlots = HashSet.fromIterable(
        Array.flatMap(generated("realistic"), (block) =>
          Array.flatMap(
            Array.filter(visitTree(block.document), ({ node }) => node.type === "uiActions"),
            ({ node }: Visited) =>
              Array.filterMap(node.content ?? [], (child: BlockUiNode) =>
                child.type === BLOCK_UI_AUDIENCE_SLOT
                  ? Option.liftPredicate(child.attrs?.slot, Predicate.isString)
                  : Option.none(),
              ),
          ),
        ),
      );
      const strays = Array.filter(
        Array.flatMap(generated("realistic"), (block) => block.slots),
        ({ slot, tree }) =>
          Array.some(tree.content, ({ type }) => type === "uiButton") &&
          !HashSet.has(zoneSlots, slot),
      );

      expect(strays).toEqual([]);
    },
    TIMEOUT,
  );
});

describe("fuzzImageUrl", () => {
  it("draws sized assets, breaks on purpose and leaves unknown ids unresolved", () => {
    expect(fuzzImageUrl("fuzz_4000x40_210")).toMatch(/^data:image\/svg\+xml,/u);
    expect(fuzzImageUrl("fuzz_broken")).toMatch(/^data:image\/png;base64,/u);
    expect(fuzzImageUrl("fuzz_missing")).toBeUndefined();
  });
});
