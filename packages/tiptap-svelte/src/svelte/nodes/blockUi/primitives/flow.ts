import type { ComponentRenderConfig } from "@humanspeak/svelte-render";
import type { BlockUiNode } from "@reintersect/tiptap/isomorphic/blockUi";
import type { NodeRendererOptions } from "#svelte/staticRenderer/types.ts";
import { Array, Predicate } from "effect";
import { useAudienceSlots } from "#svelte/nodes/integrationBlock/audienceSlot/slots.ts";
import { createHtmlComponent } from "#svelte/staticRenderer/renderSegments.ts";

export interface FlowChildren {
  readonly nodes: ReadonlyArray<BlockUiNode>;
  readonly configs: ReadonlyArray<ComponentRenderConfig>;
}

export const flowConfigsOf = (children: NodeRendererOptions["children"]) =>
  Array.map(children === undefined ? [] : Array.ensure(children), (config) =>
    Predicate.isString(config) ? createHtmlComponent(config) : config,
  );

export const flowChildrenOf = ({ node, children }: NodeRendererOptions): FlowChildren => ({
  nodes: node.toJSON().content ?? [],
  configs: flowConfigsOf(children),
});

export const useSlotTypeOf = () => {
  const slots = useAudienceSlots();

  return (slot: string) => slots?.typeOf(slot);
};

export const useSlotNodeOf = () => {
  const slots = useAudienceSlots();

  return (slot: string) => slots?.nodeOf(slot);
};
