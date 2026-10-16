import type { ComponentRenderConfig } from "@humanspeak/svelte-render";
import type { Node } from "@tiptap/pm/model";
import type { Component } from "svelte";
import type { ItemSlotName, ItemSlots } from "#svelte/nodes/blockUi/data/itemList/types.ts";
import type { NodeRendererOptions, NodeRenderers } from "#svelte/staticRenderer/types.ts";
import { createRender } from "@humanspeak/svelte-render";
import {
  AvatarStackAttrsSchema,
  BadgeAttrsSchema,
  CalloutAttrsSchema,
  ChartAttrsSchema,
  FactAttrsSchema,
  FileAttrsSchema,
  ImageAttrsSchema,
  ItemAttrsSchema,
  MetaItemAttrsSchema,
  MetricAttrsSchema,
  PersonAttrsSchema,
  ProgressAttrsSchema,
  ReferenceAttrsSchema,
  StatusAttrsSchema,
  StepAttrsSchema,
  TableAttrsSchema,
} from "@reintersect/tiptap/isomorphic/blockUi";
import { decodeAttrs, lenientAttrs } from "@reintersect/tiptap/isomorphic/blockUiView";
import { Array, Option, Predicate, pipe, Record, type Schema } from "effect";
import AvatarStack from "#svelte/nodes/blockUi/data/avatarStack/AvatarStack.svelte";
import Badge from "#svelte/nodes/blockUi/data/badge/Badge.svelte";
import Callout from "#svelte/nodes/blockUi/data/callout/Callout.svelte";
import Chart from "#svelte/nodes/blockUi/data/chart/Chart.svelte";
import Fact from "#svelte/nodes/blockUi/data/facts/Fact.svelte";
import Facts from "#svelte/nodes/blockUi/data/facts/Facts.svelte";
import BlockFile from "#svelte/nodes/blockUi/data/file/File.svelte";
import BlockImage from "#svelte/nodes/blockUi/data/image/Image.svelte";
import Item from "#svelte/nodes/blockUi/data/itemList/Item.svelte";
import ItemList from "#svelte/nodes/blockUi/data/itemList/ItemList.svelte";
import ItemSlot from "#svelte/nodes/blockUi/data/itemList/ItemSlot.svelte";
import { inertHtml } from "#svelte/nodes/blockUi/data/itemList/inertHtml.ts";
import MetaItem from "#svelte/nodes/blockUi/data/metaList/MetaItem.svelte";
import MetaList from "#svelte/nodes/blockUi/data/metaList/MetaList.svelte";
import Metric from "#svelte/nodes/blockUi/data/metric/Metric.svelte";
import Metrics from "#svelte/nodes/blockUi/data/metric/Metrics.svelte";
import PersonAtom from "#svelte/nodes/blockUi/data/PersonAtom.svelte";
import Progress from "#svelte/nodes/blockUi/data/progress/Progress.svelte";
import Reference from "#svelte/nodes/blockUi/data/reference/Reference.svelte";
import Status from "#svelte/nodes/blockUi/data/status/Status.svelte";
import Step from "#svelte/nodes/blockUi/data/steps/Step.svelte";
import Steps from "#svelte/nodes/blockUi/data/steps/Steps.svelte";
import Table from "#svelte/nodes/blockUi/data/table/Table.svelte";
import BlockUiNothing from "#svelte/nodes/blockUi/primitives/BlockUiNothing.svelte";
import { flowChildrenOf, flowConfigsOf } from "#svelte/nodes/blockUi/primitives/flow.ts";
import { createHtmlComponent } from "#svelte/staticRenderer/renderSegments.ts";

export type { BlockUiAssetAdapter } from "./types.ts";

interface LeafOptions<A, I> {
  readonly schema: Schema.Schema<A, I>;
  readonly component: Component<{ attrs: NoInfer<A> }>;
}

const ITEM_SLOT_TYPES = {
  leading: "uiItemLeading",
  title: "uiItemTitle",
  description: "uiItemDescription",
  trailing: "uiItemTrailing",
} as const satisfies { readonly [Slot in ItemSlotName]: string };

const nothing = () => createRender(BlockUiNothing);

const leaf =
  <A, I>({ schema, component }: LeafOptions<A, I>) =>
  ({ node }: NodeRendererOptions) =>
    Option.match(decodeAttrs(schema, node.attrs), {
      onNone: nothing,
      onSome: (attrs) => createRender(component, { attrs }),
    });

const listOf =
  (component: Component<{ items: ReadonlyArray<ComponentRenderConfig> }>) =>
  ({ children }: NodeRendererOptions) =>
    createRender(component, { items: flowConfigsOf(children) });

const childOfType = (node: Node, type: string) =>
  Array.findFirstIndex(node.children, (child) => child.type.name === type);

const itemSlots = ({ node, children }: NodeRendererOptions): ItemSlots => {
  const configs = flowConfigsOf(children);

  return Record.map(ITEM_SLOT_TYPES, (type) =>
    pipe(
      childOfType(node, type),
      Option.flatMap((index) => Array.get(configs, index)),
      Option.getOrUndefined,
    ),
  );
};

const itemTitle = (node: Node) =>
  pipe(
    childOfType(node, ITEM_SLOT_TYPES.title),
    Option.map((index) => node.child(index).textContent),
    Option.getOrElse(() => ""),
  );

const inertConfigsOf = (children: NodeRendererOptions["children"]) =>
  Array.map(children === undefined ? [] : Array.ensure(children), (config) =>
    Predicate.isString(config) ? createHtmlComponent(inertHtml(config)) : config,
  );

const itemSlot =
  (part: ItemSlotName) =>
  ({ node, children }: NodeRendererOptions) =>
    createRender(ItemSlot, {
      part,
      text: node.textContent,
      inertChildren: part === "title" ? inertConfigsOf(children) : undefined,
    }).slot(...flowConfigsOf(children));

export const blockUiDataRenderers: NodeRenderers = {
  uiBadge: leaf({ schema: BadgeAttrsSchema, component: Badge }),
  uiStatus: leaf({ schema: StatusAttrsSchema, component: Status }),
  uiPerson: leaf({ schema: PersonAttrsSchema, component: PersonAtom }),
  uiMetaList: listOf(MetaList),
  uiMetaItem: ({ node, children }) =>
    createRender(MetaItem, {
      icon: lenientAttrs(MetaItemAttrsSchema, node.attrs).icon,
      text: node.textContent,
    }).slot(...flowConfigsOf(children)),
  uiFacts: listOf(Facts),
  uiFact: ({ node, children }) =>
    Option.match(decodeAttrs(FactAttrsSchema, node.attrs), {
      onNone: nothing,
      onSome: ({ label }) => createRender(Fact, { label }).slot(...flowConfigsOf(children)),
    }),
  uiMetrics: listOf(Metrics),
  uiMetric: leaf({ schema: MetricAttrsSchema, component: Metric }),
  uiProgress: leaf({ schema: ProgressAttrsSchema, component: Progress }),
  uiAvatarStack: leaf({ schema: AvatarStackAttrsSchema, component: AvatarStack }),
  uiItemList: listOf(ItemList),
  uiItem: (options) =>
    createRender(Item, {
      href: lenientAttrs(ItemAttrsSchema, options.node.attrs).href,
      title: itemTitle(options.node),
      slots: itemSlots(options),
    }),
  uiItemLeading: itemSlot("leading"),
  uiItemTitle: itemSlot("title"),
  uiItemDescription: itemSlot("description"),
  uiItemTrailing: itemSlot("trailing"),
  uiSteps: listOf(Steps),
  uiStep: leaf({ schema: StepAttrsSchema, component: Step }),
  uiTable: leaf({ schema: TableAttrsSchema, component: Table }),
  uiCallout: (options) =>
    Option.match(decodeAttrs(CalloutAttrsSchema, options.node.attrs), {
      onNone: nothing,
      onSome: (attrs) => createRender(Callout, { attrs, ...flowChildrenOf(options) }),
    }),
  uiImage: leaf({ schema: ImageAttrsSchema, component: BlockImage }),
  uiFile: leaf({ schema: FileAttrsSchema, component: BlockFile }),
  uiReference: leaf({ schema: ReferenceAttrsSchema, component: Reference }),
  uiChart: leaf({ schema: ChartAttrsSchema, component: Chart }),
};
