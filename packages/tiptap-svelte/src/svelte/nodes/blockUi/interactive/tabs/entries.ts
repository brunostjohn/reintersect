import type { ComponentRenderConfig } from "@humanspeak/svelte-render";
import type { TabAttrs } from "@reintersect/tiptap/isomorphic/blockUi";
import { TabAttrsSchema } from "@reintersect/tiptap/isomorphic/blockUi";
import { decodeAttrs } from "@reintersect/tiptap/isomorphic/blockUiView";
import { Array, Option } from "effect";

export interface TabEntry {
  readonly key: string;
  readonly tab: TabAttrs;
  readonly panel: ComponentRenderConfig;
}

export const tabEntries = (
  tabs: ReadonlyArray<unknown>,
  panels: ReadonlyArray<ComponentRenderConfig>,
) =>
  Array.filterMap(Array.zip(tabs, panels), ([attrs, panel], index) =>
    Option.map(
      decodeAttrs(TabAttrsSchema, attrs),
      (tab): TabEntry => ({ key: `${index}`, tab, panel }),
    ),
  );
