import type { ComponentRenderConfig } from "@humanspeak/svelte-render";
import { createRender } from "@humanspeak/svelte-render";
import { StoryGateSchema } from "@reintersect/effect/schema";
import { decodeProvenanceAttrs, STORY_GATE_MARK } from "@reintersect/tiptap/isomorphic";
import { Either, Option, Schema } from "effect";
import { ProvenanceMark } from "#svelte/marks/provenance/index.ts";
import GateMarkNode from "#svelte/nodes/story/gate/GateMark.svelte";
import {
  createHtmlComponent,
  planRenderSegments,
  type SvelteRenderConfig,
  sanitizeRenderConfigs,
} from "./renderSegments";

interface MarkOptions {
  mark: Record<string, any>;
  children: SvelteRenderConfig | SvelteRenderConfig[] | undefined;
}

/**
 * An inner mark that serializes to HTML arrives here as a raw string, which a Svelte slot would
 * render as visible markup. Collapse children the same way the document mapping does.
 */
const slotChildren = (children: MarkOptions["children"]) => {
  const { collapsedChildren, fullHtml, hasComponent } = planRenderSegments(
    sanitizeRenderConfigs(children),
  );

  return hasComponent ? collapsedChildren : [createHtmlComponent(fullHtml)];
};

export const interactiveMarkRenderers: Record<
  string,
  (options: MarkOptions) => ComponentRenderConfig
> = {
  provenance: ({ mark, children }: MarkOptions) =>
    createRender(ProvenanceMark, {
      sources: Either.match(decodeProvenanceAttrs(mark.attrs), {
        onLeft: () => null,
        onRight: ({ sources }) => sources,
      }),
    }).slot(...slotChildren(children)),
  [STORY_GATE_MARK]: ({ mark, children }: MarkOptions) =>
    createRender(GateMarkNode, {
      gate: Option.getOrNull(Schema.decodeUnknownOption(StoryGateSchema)(mark.attrs?.gate)),
    }).slot(...slotChildren(children)),
};
