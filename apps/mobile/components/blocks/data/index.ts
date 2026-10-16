import type { NodeRendererProps } from "@reintersect/tiptap/react-native";
import type { ComponentType } from "react";
import type { BlockNodeRenderer, BlockNodeRenderers } from "@/components/blocks/core/types";
import {
  AvatarStackAttrsSchema,
  BadgeAttrsSchema,
  ChartAttrsSchema,
  FileAttrsSchema,
  MetricAttrsSchema,
  PersonAttrsSchema,
  ProgressAttrsSchema,
  ReferenceAttrsSchema,
  StatusAttrsSchema,
  TableAttrsSchema,
} from "@reintersect/tiptap/isomorphic/blockUi";
import { decodeAttrs } from "@reintersect/tiptap/isomorphic/blockUiView";
import { Array, Option, type Schema } from "effect";
import { createElement } from "react";
import { Chart } from "@/components/blocks/data/chart/Chart";
import { Table } from "@/components/blocks/data/table/Table";
import { AvatarStack } from "./avatarStack";
import { CalloutNode } from "./callout";
import { Badge, PersonChip, Status } from "./inline";
import {
  ItemDescriptionNode,
  ItemLeadingNode,
  ItemListNode,
  ItemNode,
  ItemTitleNode,
  ItemTrailingNode,
} from "./items";
import { FactNode, FactsNode, MetaItemNode, MetaListNode, StepNode, StepsNode } from "./lists";
import { BlockFile, BlockReference, ImageNode } from "./media";
import { Metric, MetricsNode } from "./metrics";
import { Progress } from "./progress";

interface LeafOptions<A, I> {
  readonly schemas: ReadonlyArray<Schema.Schema<A, I>>;
  readonly component: ComponentType<{ readonly attrs: NoInfer<A> }>;
}

const leaf =
  <A, I>({ schemas, component }: LeafOptions<A, I>): BlockNodeRenderer =>
  ({ node }: NodeRendererProps) =>
    Option.match(
      Array.findFirst(schemas, (schema) => decodeAttrs(schema, node.attrs)),
      {
        onNone: () => null,
        onSome: (attrs) => createElement(component, { attrs }),
      },
    );

export const dataNodes: BlockNodeRenderers = {
  uiBadge: leaf({ schemas: [BadgeAttrsSchema], component: Badge }),
  uiStatus: leaf({ schemas: [StatusAttrsSchema], component: Status }),
  uiPerson: leaf({ schemas: [PersonAttrsSchema], component: PersonChip }),
  uiMetaList: MetaListNode,
  uiMetaItem: MetaItemNode,
  uiFacts: FactsNode,
  uiFact: FactNode,
  uiMetrics: MetricsNode,
  uiMetric: leaf({ schemas: [MetricAttrsSchema], component: Metric }),
  uiProgress: leaf({
    schemas: [ProgressAttrsSchema, ProgressAttrsSchema.from],
    component: Progress,
  }),
  uiAvatarStack: leaf({ schemas: [AvatarStackAttrsSchema], component: AvatarStack }),
  uiItemList: ItemListNode,
  uiItem: ItemNode,
  uiItemLeading: ItemLeadingNode,
  uiItemTitle: ItemTitleNode,
  uiItemDescription: ItemDescriptionNode,
  uiItemTrailing: ItemTrailingNode,
  uiSteps: StepsNode,
  uiStep: StepNode,
  uiTable: leaf({ schemas: [TableAttrsSchema, TableAttrsSchema.from], component: Table }),
  uiCallout: CalloutNode,
  uiImage: ImageNode,
  uiFile: leaf({ schemas: [FileAttrsSchema], component: BlockFile }),
  uiReference: leaf({ schemas: [ReferenceAttrsSchema], component: BlockReference }),
  uiChart: leaf({ schemas: [ChartAttrsSchema, ChartAttrsSchema.from], component: Chart }),
};
