import type { ComponentRenderConfig } from "@humanspeak/svelte-render";
import { createRender } from "@humanspeak/svelte-render";
import { Either } from "effect";
import { decodeProvenanceAttrs } from "#isomorphic/provenance/attrs.ts";
import { ProvenanceMark } from "#svelte/marks/provenance/index.ts";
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
};
