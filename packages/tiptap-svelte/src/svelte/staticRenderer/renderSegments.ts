import { type ComponentRenderConfig, createRender } from "@humanspeak/svelte-render";
import { RawHtml } from "./components";

export type SvelteRenderConfig = ComponentRenderConfig | string;

export interface RenderSegmentPlan {
  fullHtml: string;
  collapsedChildren: ComponentRenderConfig[];
  hasComponent: boolean;
}

export const createHtmlComponent = (html: string): ComponentRenderConfig =>
  createRender(RawHtml, {
    html,
  });

export const sanitizeRenderConfigs = (
  configs: SvelteRenderConfig | SvelteRenderConfig[] | undefined,
) => {
  if (!configs) {
    return [];
  }
  if (Array.isArray(configs)) {
    return configs.filter(Boolean);
  }
  return [configs].filter(Boolean);
};

// Sibling block segments are deliberately concatenated with NO whitespace: this
// HTML is rendered via {@html} inside containers carrying the ProseMirror class,
// whose injected `white-space: break-spaces` would turn separator newlines into
// visible phantom lines. Clipboard text/plain never derives from this string —
// the copy interceptor uses selection.toString(), which is layout-aware.
export const planRenderSegments = (configs: SvelteRenderConfig[]): RenderSegmentPlan => {
  const collapsedChildren: ComponentRenderConfig[] = [];
  let fullHtml = "";
  let hasComponent = false;
  let html = "";

  for (const config of configs) {
    if (typeof config === "string") {
      fullHtml += config;
      html += config;
      continue;
    }

    if (html) {
      collapsedChildren.push(createHtmlComponent(html));
      html = "";
    }

    hasComponent = true;
    collapsedChildren.push(config);
  }

  if (html) {
    collapsedChildren.push(createHtmlComponent(html));
  }

  return { fullHtml, collapsedChildren, hasComponent };
};
